-- Fase 4: painéis de médico, recepção e administração.
--  1. Disponibilidade também para a equipe da clínica do profissional.
--  2. Busca de paciente por CPF (equipe), com trilha de auditoria.
--  3. Agendamento pela equipe em nome do paciente (já confirmado).
--  4. Relatórios da clínica (equipe) ou do próprio profissional (médico).
--  5. Gestão de equipe, cadastro profissional e criação de clínicas.

-- 1. Disponibilidade -------------------------------------------------------------

create or replace function public.get_professional_availability(
  p_professional_id uuid,
  p_from date,
  p_to date,
  p_modality text
)
returns table (
  starts_at timestamptz,
  ends_at timestamptz,
  local_date date,
  timezone text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  clinic_timezone text;
  professional_clinic_id uuid;
begin
  select p.clinic_id into professional_clinic_id
  from public.professionals p
  where p.id = p_professional_id;

  if auth.uid() is null
    or (
      public.current_app_role() is distinct from 'patient'
      and not public.can_manage_clinic_appointments(professional_clinic_id)
    ) then
    raise exception 'Only authenticated patients can view professional availability'
      using errcode = '42501';
  end if;

  if p_modality not in ('in_person', 'telehealth') then
    raise exception 'Unsupported appointment modality' using errcode = '22023';
  end if;

  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 30 then
    raise exception 'Availability range must be between 1 and 31 days'
      using errcode = '22023';
  end if;

  select c.timezone into clinic_timezone
  from public.professionals p
  join public.clinics c on c.id = p.clinic_id
  join public.professional_modalities pm
    on pm.professional_id = p.id
   and pm.clinic_id = p.clinic_id
   and pm.modality = p_modality
   and pm.active
  where p.id = p_professional_id
    and p.active;

  if clinic_timezone is null then
    raise exception 'Professional is unavailable for this modality'
      using errcode = '22023';
  end if;

  if p_from < (now() at time zone clinic_timezone)::date then
    raise exception 'Availability cannot be requested for past dates'
      using errcode = '22023';
  end if;

  return query
  with dates as (
    select generated_date::date as appointment_date
    from pg_catalog.generate_series(p_from, p_to, interval '1 day') generated_date
  ),
  slots as (
    select distinct
      slot.local_start,
      slot.local_start + s.slot_duration_minutes * interval '1 minute' as local_end,
      c.timezone as clinic_timezone
    from public.professionals p
    join public.clinics c on c.id = p.clinic_id
    join public.professional_modalities pm
      on pm.professional_id = p.id
     and pm.clinic_id = p.clinic_id
     and pm.modality = p_modality
     and pm.active
    join public.professional_schedules s
      on s.professional_id = p.id
     and s.clinic_id = p.clinic_id
     and s.modality = p_modality
     and s.active
    join dates d
      on extract(dow from d.appointment_date)::smallint = s.weekday
     and d.appointment_date >= s.effective_from
     and (s.effective_until is null or d.appointment_date <= s.effective_until)
    cross join lateral pg_catalog.generate_series(
      d.appointment_date + s.starts_at,
      d.appointment_date + s.ends_at - s.slot_duration_minutes * interval '1 minute',
      s.slot_duration_minutes * interval '1 minute'
    ) as slot(local_start)
    where p.id = p_professional_id
      and p.active
  )
  select
    (s.local_start at time zone s.clinic_timezone),
    (s.local_end at time zone s.clinic_timezone),
    s.local_start::date,
    s.clinic_timezone
  from slots s
  where (s.local_start at time zone s.clinic_timezone) > now()
    and not exists (
      select 1
      from public.appointments a
      where a.professional_id = p_professional_id
        and a.starts_at < (s.local_end at time zone s.clinic_timezone)
        and a.ends_at > (s.local_start at time zone s.clinic_timezone)
        and (
          a.status in ('pending_payment', 'confirmed')
          or (a.status = 'held' and a.hold_expires_at > now())
        )
    )
    and not exists (
      select 1
      from public.professional_schedule_exceptions e
      where e.professional_id = p_professional_id
        and e.starts_at < (s.local_end at time zone s.clinic_timezone)
        and e.ends_at > (s.local_start at time zone s.clinic_timezone)
    )
  order by 1;
end;
$$;

-- 2. Busca de paciente por CPF ------------------------------------------------------

create table if not exists public.patient_lookup_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.profiles (id) on delete restrict,
  clinic_id uuid references public.clinics (id) on delete set null,
  result_count integer not null,
  created_at timestamptz not null default now()
);

create index if not exists patient_lookup_audit_actor_idx
  on public.patient_lookup_audit (actor_id, created_at desc);

alter table public.patient_lookup_audit enable row level security;
revoke all on public.patient_lookup_audit from anon, authenticated;
grant select on public.patient_lookup_audit to authenticated;

create policy "administrators read patient lookup audit"
on public.patient_lookup_audit for select to authenticated
using (
  public.is_global_admin()
  or (clinic_id is not null and public.is_clinic_admin(clinic_id))
);

-- Devolve apenas o necessário para agendar: id, nome, nascimento, vínculo.
create or replace function public.find_patient_profiles_by_cpf(p_cpf text)
returns table (
  patient_profile_id uuid,
  full_name text,
  birth_date date,
  is_self boolean,
  bookable boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  digits text := pg_catalog.regexp_replace(coalesce(p_cpf, ''), '[^0-9]', '', 'g');
  staff_clinic_id uuid;
  found_count integer;
begin
  if auth.uid() is null
    or coalesce(public.current_app_role(), '') not in ('operator', 'admin') then
    raise exception 'Clinic staff authorization is required'
      using errcode = '42501';
  end if;

  if not public.is_valid_cpf(digits) then
    raise exception 'Patient CPF is invalid' using errcode = '22023';
  end if;

  staff_clinic_id := public.current_user_clinic_id();

  select count(*) into found_count
  from public.patient_profiles pp
  where pp.cpf = digits and pp.active;

  insert into public.patient_lookup_audit (actor_id, clinic_id, result_count)
  values (auth.uid(), staff_clinic_id, found_count);

  return query
  select
    pp.id,
    pp.full_name,
    pp.birth_date,
    pp.is_self,
    (
      (pp.is_self and pp.birth_date is not null
        and pp.birth_date <= current_date - interval '18 years')
      or (not pp.is_self
        and pp.authorization_status in ('guardian_attested', 'verified'))
    )
  from public.patient_profiles pp
  where pp.cpf = digits
    and pp.active
  order by pp.is_self desc, pp.full_name
  limit 5;
end;
$$;

revoke all on function public.find_patient_profiles_by_cpf(text) from public, anon;
grant execute on function public.find_patient_profiles_by_cpf(text) to authenticated;

-- 3. Agendamento pela equipe -------------------------------------------------------

create or replace function public.create_appointment_by_staff(
  p_professional_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_patient_profile_id uuid,
  p_modality text,
  p_coverage_type text,
  p_insurance_plan_id uuid,
  p_insurance_member_number text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  professional_row public.professionals%rowtype;
  patient_owner uuid;
  requires_member_number boolean;
  new_appointment_id uuid;
  payment_method text;
begin
  select * into professional_row
  from public.professionals
  where id = p_professional_id;

  if not found
    or not public.can_manage_clinic_appointments(professional_row.clinic_id) then
    raise exception 'Clinic staff authorization is required'
      using errcode = '42501';
  end if;

  if p_ends_at <= p_starts_at or p_starts_at <= now() then
    raise exception 'Invalid appointment time' using errcode = '22023';
  end if;

  select pp.owner_user_id into patient_owner
  from public.patient_profiles pp
  where pp.id = p_patient_profile_id
    and pp.active
    and (
      (pp.is_self and pp.birth_date is not null
        and pp.birth_date <= current_date - interval '18 years')
      or (not pp.is_self
        and pp.authorization_status in ('guardian_attested', 'verified'))
    );

  if patient_owner is null then
    raise exception 'Patient profile is not available for this account'
      using errcode = '42501';
  end if;

  if not public.professional_slot_is_configured_for_modality(
    p_professional_id, professional_row.clinic_id, p_modality, p_starts_at, p_ends_at
  ) then
    raise exception 'The selected time is outside the professional schedule'
      using errcode = '22023';
  end if;

  if p_coverage_type = 'private' then
    if p_insurance_plan_id is not null or p_insurance_member_number is not null then
      raise exception 'Private bookings cannot include insurance details'
        using errcode = '22023';
    end if;
  elsif p_coverage_type = 'insurance' then
    select plan.requires_member_number into requires_member_number
    from public.clinic_insurance_plans plan
    where plan.id = p_insurance_plan_id
      and plan.clinic_id = professional_row.clinic_id
      and plan.active
      and (plan.professional_id is null or plan.professional_id = p_professional_id);

    if not found then
      raise exception 'This insurance plan is not enabled for the selected professional'
        using errcode = '22023';
    end if;
    if requires_member_number
      and nullif(btrim(p_insurance_member_number), '') is null then
      raise exception 'Insurance member number is required'
        using errcode = '22023';
    end if;
  else
    raise exception 'Invalid appointment coverage type' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_professional_id::text, 0)
  );

  if exists (
    select 1
    from public.appointments a
    where a.professional_id = p_professional_id
      and a.starts_at < p_ends_at
      and a.ends_at > p_starts_at
      and (
        a.status in ('pending_payment', 'confirmed')
        or (a.status = 'held' and a.hold_expires_at > now())
      )
  ) then
    raise exception 'The selected time is no longer available'
      using errcode = '23P01';
  end if;

  perform set_config('gl_saude.change_reason', 'Agendado pela equipe da clínica', true);

  insert into public.appointments (
    patient_id, patient_profile_id, booked_by, professional_id, clinic_id,
    kind, status, starts_at, ends_at, hold_expires_at, modality, coverage_type,
    insurance_plan_id, insurance_member_number
  )
  values (
    patient_owner, p_patient_profile_id, auth.uid(), p_professional_id,
    professional_row.clinic_id, 'consultation', 'confirmed', p_starts_at,
    p_ends_at, null, p_modality, p_coverage_type, p_insurance_plan_id,
    nullif(btrim(p_insurance_member_number), '')
  )
  returning id into new_appointment_id;

  perform set_config('gl_saude.change_reason', '', true);

  payment_method := case when p_coverage_type = 'insurance' then 'insurance' else 'on_site' end;
  insert into public.payments (appointment_id, method, status, amount, confirmed_at)
  values (
    new_appointment_id,
    payment_method,
    case when payment_method = 'insurance' then 'confirmed' else 'pending' end,
    case when payment_method = 'insurance' then 0 else professional_row.consultation_price end,
    case when payment_method = 'insurance' then now() end
  );

  return new_appointment_id;
end;
$$;

revoke all on function public.create_appointment_by_staff(
  uuid, timestamptz, timestamptz, uuid, text, text, uuid, text
) from public, anon;
grant execute on function public.create_appointment_by_staff(
  uuid, timestamptz, timestamptz, uuid, text, text, uuid, text
) to authenticated;

-- 4. Relatórios ------------------------------------------------------------------

-- Equipe: relatório da clínica. Médico/profissional: apenas os próprios
-- atendimentos (p_clinic_id é ignorado).
create or replace function public.get_appointment_report(
  p_clinic_id uuid,
  p_from date,
  p_to date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  is_staff boolean;
  is_professional boolean;
  report_timezone text;
  result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Clinic staff authorization is required' using errcode = '42501';
  end if;

  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 366 then
    raise exception 'Report range must be between 1 and 367 days'
      using errcode = '22023';
  end if;

  is_staff := p_clinic_id is not null
    and public.can_manage_clinic_appointments(p_clinic_id);
  is_professional := not is_staff and public.current_app_role() = 'doctor';

  if not is_staff and not is_professional then
    raise exception 'Clinic staff authorization is required' using errcode = '42501';
  end if;

  select coalesce(
    (select c.timezone from public.clinics c where c.id = p_clinic_id),
    'America/Sao_Paulo'
  ) into report_timezone;

  with scoped as (
    select a.*
    from public.appointments a
    where (a.starts_at at time zone report_timezone)::date between p_from and p_to
      and a.status <> 'held'
      and (
        (is_staff and a.clinic_id = p_clinic_id)
        or (
          is_professional
          and exists (
            select 1 from public.professionals pr
            where pr.id = a.professional_id and pr.user_id = auth.uid()
          )
        )
      )
  ),
  totals as (
    select jsonb_build_object(
      'total', count(*) filter (where status <> 'expired'),
      'awaiting_confirmation', count(*) filter (where status = 'pending_payment'),
      'confirmed', count(*) filter (where status = 'confirmed'),
      'completed', count(*) filter (where status = 'completed'),
      'cancelled', count(*) filter (where status = 'cancelled'),
      'expired', count(*) filter (where status = 'expired'),
      'in_person', count(*) filter (where modality = 'in_person' and status <> 'expired'),
      'telehealth', count(*) filter (where modality = 'telehealth' and status <> 'expired'),
      'private', count(*) filter (where coverage_type = 'private' and status <> 'expired'),
      'insurance', count(*) filter (where coverage_type = 'insurance' and status <> 'expired'),
      'unique_patients', count(distinct patient_profile_id) filter (where status <> 'expired')
    ) as value
    from scoped
  ),
  revenue as (
    select jsonb_build_object(
      'received', coalesce(sum(p.amount) filter (
        where p.status = 'confirmed' and p.method <> 'insurance'), 0),
      'expected', coalesce(sum(p.amount) filter (
        where p.status = 'pending' and p.method <> 'insurance'), 0)
    ) as value
    from scoped s
    join public.payments p on p.appointment_id = s.id
  ),
  by_professional as (
    select coalesce(jsonb_agg(row_value order by total desc), '[]'::jsonb) as value
    from (
      select
        count(*) filter (where s.status <> 'expired') as total,
        jsonb_build_object(
          'professional_id', pr.id,
          'name', pr.display_name,
          'specialty', pr.specialty,
          'total', count(*) filter (where s.status <> 'expired'),
          'completed', count(*) filter (where s.status = 'completed'),
          'cancelled', count(*) filter (where s.status = 'cancelled')
        ) as row_value
      from scoped s
      join public.professionals pr on pr.id = s.professional_id
      group by pr.id, pr.display_name, pr.specialty
    ) grouped
  ),
  by_day as (
    select coalesce(jsonb_agg(row_value order by day), '[]'::jsonb) as value
    from (
      select
        (s.starts_at at time zone report_timezone)::date as day,
        jsonb_build_object(
          'date', (s.starts_at at time zone report_timezone)::date,
          'total', count(*) filter (where s.status <> 'expired'),
          'completed', count(*) filter (where s.status = 'completed'),
          'cancelled', count(*) filter (where s.status = 'cancelled')
        ) as row_value
      from scoped s
      group by 1
    ) grouped
  )
  select jsonb_build_object(
    'scope', case when is_staff then 'clinic' else 'professional' end,
    'from', p_from,
    'to', p_to,
    'timezone', report_timezone,
    'totals', (select value from totals),
    'revenue', (select value from revenue),
    'by_professional', (select value from by_professional),
    'by_day', (select value from by_day)
  ) into result;

  return result;
end;
$$;

revoke all on function public.get_appointment_report(uuid, date, date) from public, anon;
grant execute on function public.get_appointment_report(uuid, date, date) to authenticated;

-- 5. Equipe, profissionais e clínicas --------------------------------------------

create or replace function public.list_clinic_team(p_clinic_id uuid)
returns table (
  user_id uuid,
  name text,
  email text,
  role text,
  professional_id uuid,
  professional_display_name text,
  professional_specialty text,
  professional_active boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_clinic_admin(p_clinic_id) then
    raise exception 'Clinic administrator authorization is required'
      using errcode = '42501';
  end if;

  return query
  select
    p.id, p.name, p.email, p.role,
    pr.id, pr.display_name, pr.specialty, pr.active
  from public.profiles p
  left join public.professionals pr
    on pr.user_id = p.id and pr.clinic_id = p_clinic_id
  where p.clinic_id = p_clinic_id
    and p.role in ('doctor', 'health_professional', 'receptionist', 'clinic_admin')
  order by p.role, p.name;
end;
$$;

revoke all on function public.list_clinic_team(uuid) from public, anon;
grant execute on function public.list_clinic_team(uuid) to authenticated;

-- Vincula uma conta já existente (cadastrada pelo próprio usuário) à clínica.
create or replace function public.assign_clinic_role(
  p_email text,
  p_role text,
  p_clinic_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_id uuid;
  target_profile public.profiles%rowtype;
begin
  if not public.is_clinic_admin(p_clinic_id) then
    raise exception 'Clinic administrator authorization is required'
      using errcode = '42501';
  end if;

  if p_role not in ('doctor', 'health_professional', 'receptionist', 'clinic_admin') then
    raise exception 'Unsupported team role' using errcode = '22023';
  end if;

  if p_role = 'clinic_admin' and not public.is_global_admin() then
    raise exception 'Only global administrators can appoint clinic administrators'
      using errcode = '42501';
  end if;

  select u.id into target_id
  from auth.users u
  where lower(u.email) = lower(btrim(p_email))
    and u.deleted_at is null;

  if target_id is null then
    raise exception 'No account was found for this email'
      using errcode = '22023';
  end if;

  if target_id = auth.uid() then
    raise exception 'You cannot change your own role'
      using errcode = '22023';
  end if;

  select * into target_profile from public.profiles where id = target_id for update;

  if target_profile.role = 'global_admin' then
    raise exception 'Global administrators cannot be changed here'
      using errcode = '42501';
  end if;

  if target_profile.role <> 'patient'
    and target_profile.clinic_id is distinct from p_clinic_id
    and not public.is_global_admin() then
    raise exception 'This account already belongs to another clinic team'
      using errcode = '22023';
  end if;

  update public.profiles
  set role = p_role,
      clinic_id = p_clinic_id
  where id = target_id;

  return target_id;
end;
$$;

revoke all on function public.assign_clinic_role(text, text, uuid) from public, anon;
grant execute on function public.assign_clinic_role(text, text, uuid) to authenticated;

create or replace function public.remove_clinic_member(
  p_user_id uuid,
  p_clinic_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_profile public.profiles%rowtype;
begin
  if not public.is_clinic_admin(p_clinic_id) then
    raise exception 'Clinic administrator authorization is required'
      using errcode = '42501';
  end if;

  if p_user_id = auth.uid() then
    raise exception 'You cannot change your own role'
      using errcode = '22023';
  end if;

  select * into target_profile
  from public.profiles
  where id = p_user_id and clinic_id = p_clinic_id
  for update;

  if not found or target_profile.role = 'global_admin' then
    raise exception 'Team member not found for this clinic'
      using errcode = '22023';
  end if;

  if target_profile.role = 'clinic_admin' and not public.is_global_admin() then
    raise exception 'Only global administrators can appoint clinic administrators'
      using errcode = '42501';
  end if;

  update public.professionals
  set active = false
  where user_id = p_user_id and clinic_id = p_clinic_id;

  update public.profiles
  set role = 'patient', clinic_id = null
  where id = p_user_id;
end;
$$;

revoke all on function public.remove_clinic_member(uuid, uuid) from public, anon;
grant execute on function public.remove_clinic_member(uuid, uuid) to authenticated;

-- Cria ou atualiza o cadastro profissional de um membro médico da clínica.
create or replace function public.upsert_clinic_professional(
  p_user_id uuid,
  p_clinic_id uuid,
  p_display_name text,
  p_specialty text,
  p_crm text,
  p_consultation_price numeric,
  p_bio text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  professional_id uuid;
begin
  if not public.is_clinic_admin(p_clinic_id) then
    raise exception 'Clinic administrator authorization is required'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = p_user_id
      and clinic_id = p_clinic_id
      and role in ('doctor', 'health_professional')
  ) then
    raise exception 'Team member must be a doctor or health professional of this clinic'
      using errcode = '22023';
  end if;

  if length(btrim(coalesce(p_display_name, ''))) < 3
    or length(btrim(coalesce(p_specialty, ''))) < 2
    or length(btrim(coalesce(p_crm, ''))) < 3
    or p_consultation_price is null or p_consultation_price < 0 then
    raise exception 'Provide name, specialty, registration and price'
      using errcode = '22023';
  end if;

  insert into public.professionals (
    user_id, clinic_id, display_name, specialty, crm,
    consultation_price, bio, active
  )
  values (
    p_user_id, p_clinic_id, btrim(p_display_name), btrim(p_specialty),
    btrim(p_crm), p_consultation_price, nullif(btrim(coalesce(p_bio, '')), ''), true
  )
  on conflict (user_id, clinic_id) do update
  set display_name = excluded.display_name,
      specialty = excluded.specialty,
      crm = excluded.crm,
      consultation_price = excluded.consultation_price,
      bio = excluded.bio,
      active = true
  returning id into professional_id;

  insert into public.medical_specialties (name)
  values (btrim(p_specialty))
  on conflict (name) do nothing;

  -- Presencial habilitado por padrão; teleconsulta é ativada nas configurações.
  insert into public.professional_modalities (professional_id, clinic_id, modality)
  values (professional_id, p_clinic_id, 'in_person')
  on conflict (professional_id, modality) do nothing;

  return professional_id;
end;
$$;

revoke all on function public.upsert_clinic_professional(uuid, uuid, text, text, text, numeric, text)
  from public, anon;
grant execute on function public.upsert_clinic_professional(uuid, uuid, text, text, text, numeric, text)
  to authenticated;

create or replace function public.create_clinic(
  p_name text,
  p_city text,
  p_address text,
  p_phone text,
  p_timezone text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_clinic_id uuid;
begin
  if not public.is_global_admin() then
    raise exception 'Only global administrators can create clinics'
      using errcode = '42501';
  end if;

  if length(btrim(coalesce(p_name, ''))) < 3 then
    raise exception 'Provide the clinic name' using errcode = '22023';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_timezone_names
    where name = coalesce(p_timezone, 'America/Sao_Paulo')
  ) then
    raise exception 'Unsupported timezone' using errcode = '22023';
  end if;

  insert into public.clinics (name, city, address, phone, timezone)
  values (
    btrim(p_name),
    nullif(btrim(coalesce(p_city, '')), ''),
    nullif(btrim(coalesce(p_address, '')), ''),
    nullif(btrim(coalesce(p_phone, '')), ''),
    coalesce(p_timezone, 'America/Sao_Paulo')
  )
  returning id into new_clinic_id;

  return new_clinic_id;
end;
$$;

revoke all on function public.create_clinic(text, text, text, text, text) from public, anon;
grant execute on function public.create_clinic(text, text, text, text, text) to authenticated;

notify pgrst, 'reload schema';
