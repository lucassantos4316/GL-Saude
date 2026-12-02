alter table public.clinics
  add column if not exists address text,
  add column if not exists phone text,
  add column if not exists logo_url text,
  add column if not exists operating_info text;

alter table public.professionals
  add column if not exists photo_url text,
  add column if not exists bio text;

alter table public.professional_schedules
  add column if not exists modality text not null default 'in_person'
    check (modality in ('in_person', 'telehealth'));

create table public.professional_modalities (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null,
  clinic_id uuid not null,
  modality text not null check (modality in ('in_person', 'telehealth')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  foreign key (professional_id, clinic_id)
    references public.professionals (id, clinic_id) on delete cascade,
  unique (professional_id, modality)
);

insert into public.professional_modalities (professional_id, clinic_id, modality)
select id, clinic_id, 'in_person'
from public.professionals
where active
on conflict (professional_id, modality) do nothing;

create table public.clinic_insurance_plans (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  professional_id uuid,
  insurer_name text not null check (length(btrim(insurer_name)) between 2 and 120),
  plan_name text not null check (length(btrim(plan_name)) between 2 and 120),
  requires_member_number boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  foreign key (professional_id, clinic_id)
    references public.professionals (id, clinic_id) on delete cascade
);

create index clinic_insurance_plans_lookup_idx
  on public.clinic_insurance_plans (clinic_id, professional_id, active, insurer_name);

alter table public.appointments
  add column if not exists modality text not null default 'in_person'
    check (modality in ('in_person', 'telehealth')),
  add column if not exists coverage_type text not null default 'private'
    check (coverage_type in ('private', 'insurance')),
  add column if not exists insurance_plan_id uuid
    references public.clinic_insurance_plans (id) on delete restrict,
  add column if not exists insurance_member_number text;

alter table public.appointments
  add constraint appointments_coverage_details_check
  check (
    (coverage_type = 'private'
      and insurance_plan_id is null
      and insurance_member_number is null)
    or (coverage_type = 'insurance' and insurance_plan_id is not null)
  );

alter table public.professional_modalities enable row level security;
alter table public.clinic_insurance_plans enable row level security;

grant select on public.professional_modalities, public.clinic_insurance_plans
  to anon, authenticated;
grant insert, update, delete
  on public.professional_modalities, public.clinic_insurance_plans
  to authenticated;
grant update (name, city, address, phone, logo_url, operating_info)
  on public.clinics to authenticated;
grant update (display_name, specialty, crm, consultation_price, photo_url, bio, active)
  on public.professionals to authenticated;

create policy "enabled professional modalities are discoverable"
on public.professional_modalities for select to anon, authenticated
using (
  active
  or exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'global_admin'
        or (p.role = 'clinic_admin' and p.clinic_id = professional_modalities.clinic_id)
      )
  )
);

create policy "clinic administrators manage professional modalities"
on public.professional_modalities for all to authenticated
using (
  exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'global_admin'
        or (p.role = 'clinic_admin' and p.clinic_id = professional_modalities.clinic_id)
      )
  )
)
with check (
  exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'global_admin'
        or (p.role = 'clinic_admin' and p.clinic_id = professional_modalities.clinic_id)
      )
  )
);

create policy "enabled insurance plans are discoverable"
on public.clinic_insurance_plans for select to anon, authenticated
using (
  active
  or exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'global_admin'
        or (p.role = 'clinic_admin' and p.clinic_id = clinic_insurance_plans.clinic_id)
      )
  )
);

create policy "clinic administrators manage insurance plans"
on public.clinic_insurance_plans for all to authenticated
using (
  exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'global_admin'
        or (p.role = 'clinic_admin' and p.clinic_id = clinic_insurance_plans.clinic_id)
      )
  )
)
with check (
  exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'global_admin'
        or (p.role = 'clinic_admin' and p.clinic_id = clinic_insurance_plans.clinic_id)
      )
  )
);

create policy "clinic administrators update clinic details"
on public.clinics for update to authenticated
using (
  exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'global_admin'
        or (p.role = 'clinic_admin' and p.clinic_id = clinics.id)
      )
  )
)
with check (
  exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'global_admin'
        or (p.role = 'clinic_admin' and p.clinic_id = clinics.id)
      )
  )
);

create policy "clinic administrators update professional listings"
on public.professionals for update to authenticated
using (
  exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'global_admin'
        or (p.role = 'clinic_admin' and p.clinic_id = professionals.clinic_id)
      )
  )
)
with check (
  exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'global_admin'
        or (p.role = 'clinic_admin' and p.clinic_id = professionals.clinic_id)
      )
  )
);

drop policy if exists "staff can manage schedules for their clinic"
  on public.professional_schedules;
create policy "clinic administrators and assigned professionals manage schedules"
on public.professional_schedules for all to authenticated
using (
  exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'global_admin'
        or (p.role = 'clinic_admin' and p.clinic_id = professional_schedules.clinic_id)
        or (
          p.role = 'doctor'
          and exists (
            select 1
            from public.professionals pr
            where pr.id = professional_schedules.professional_id
              and pr.clinic_id = professional_schedules.clinic_id
              and pr.user_id = p.id
          )
        )
      )
  )
)
with check (
  exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'global_admin'
        or (p.role = 'clinic_admin' and p.clinic_id = professional_schedules.clinic_id)
        or (
          p.role = 'doctor'
          and exists (
            select 1
            from public.professionals pr
            where pr.id = professional_schedules.professional_id
              and pr.clinic_id = professional_schedules.clinic_id
              and pr.user_id = p.id
          )
        )
      )
  )
);

drop policy if exists "staff can manage schedule exceptions for their clinic"
  on public.professional_schedule_exceptions;
create policy "clinic administrators and assigned professionals manage schedule exceptions"
on public.professional_schedule_exceptions for all to authenticated
using (
  exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'global_admin'
        or (p.role = 'clinic_admin' and p.clinic_id = professional_schedule_exceptions.clinic_id)
        or (
          p.role = 'doctor'
          and exists (
            select 1
            from public.professionals pr
            where pr.id = professional_schedule_exceptions.professional_id
              and pr.clinic_id = professional_schedule_exceptions.clinic_id
              and pr.user_id = p.id
          )
        )
      )
  )
)
with check (
  exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and (
        p.role = 'global_admin'
        or (p.role = 'clinic_admin' and p.clinic_id = professional_schedule_exceptions.clinic_id)
        or (
          p.role = 'doctor'
          and exists (
            select 1
            from public.professionals pr
            where pr.id = professional_schedule_exceptions.professional_id
              and pr.clinic_id = professional_schedule_exceptions.clinic_id
              and pr.user_id = p.id
          )
        )
      )
  )
);

create or replace function public.professional_slot_is_configured_for_modality(
  p_professional_id uuid,
  p_clinic_id uuid,
  p_modality text,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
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
    where p.id = p_professional_id
      and p.clinic_id = p_clinic_id
      and p.active
      and (p_starts_at at time zone c.timezone)::date
        between s.effective_from and coalesce(s.effective_until, 'infinity'::date)
      and extract(dow from (p_starts_at at time zone c.timezone)::date)::smallint = s.weekday
      and (p_starts_at at time zone c.timezone)::time >= s.starts_at
      and (p_ends_at at time zone c.timezone)::time <= s.ends_at
      and p_ends_at - p_starts_at = s.slot_duration_minutes * interval '1 minute'
      and mod(
        extract(epoch from (
          (p_starts_at at time zone c.timezone)::time - s.starts_at
        )),
        s.slot_duration_minutes * 60
      ) = 0
      and not exists (
        select 1
        from public.professional_schedule_exceptions e
        where e.professional_id = p.id
          and e.starts_at < p_ends_at
          and e.ends_at > p_starts_at
      )
  );
$$;

revoke all on function public.professional_slot_is_configured_for_modality(
  uuid, uuid, text, timestamptz, timestamptz
) from public, anon, authenticated;

create or replace function public.professional_slot_is_configured(
  p_professional_id uuid,
  p_clinic_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.professionals p
    join public.clinics c on c.id = p.clinic_id
    join public.professional_schedules s
      on s.professional_id = p.id
     and s.clinic_id = p.clinic_id
     and s.active
    join public.professional_modalities pm
      on pm.professional_id = p.id
     and pm.clinic_id = p.clinic_id
     and pm.modality = s.modality
     and pm.active
    where p.id = p_professional_id
      and p.clinic_id = p_clinic_id
      and p.active
      and (p_starts_at at time zone c.timezone)::date
        between s.effective_from and coalesce(s.effective_until, 'infinity'::date)
      and extract(dow from (p_starts_at at time zone c.timezone)::date)::smallint = s.weekday
      and (p_starts_at at time zone c.timezone)::time >= s.starts_at
      and (p_ends_at at time zone c.timezone)::time <= s.ends_at
      and p_ends_at - p_starts_at = s.slot_duration_minutes * interval '1 minute'
      and mod(
        extract(epoch from (
          (p_starts_at at time zone c.timezone)::time - s.starts_at
        )),
        s.slot_duration_minutes * 60
      ) = 0
      and not exists (
        select 1
        from public.professional_schedule_exceptions e
        where e.professional_id = p.id
          and e.starts_at < p_ends_at
          and e.ends_at > p_starts_at
      )
  );
$$;

drop function if exists public.get_professional_availability(uuid, date, date);

create function public.get_professional_availability(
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
begin
  if auth.uid() is null or public.current_app_role() is distinct from 'patient' then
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

revoke all on function public.get_professional_availability(uuid, date, date, text)
  from public, anon;
grant execute on function public.get_professional_availability(uuid, date, date, text)
  to authenticated;

drop function if exists public.create_held_appointment(
  uuid, uuid, text, timestamptz, timestamptz, uuid
);

create function public.create_held_appointment(
  p_professional_id uuid,
  p_clinic_id uuid,
  p_kind text,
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
  new_appointment_id uuid;
  requires_member_number boolean;
begin
  if auth.uid() is null or public.current_app_role() is distinct from 'patient' then
    raise exception 'Only authenticated patients can book appointments'
      using errcode = '42501';
  end if;

  if p_kind is distinct from 'consultation' then
    raise exception 'Only consultation bookings are currently available'
      using errcode = '22023';
  end if;

  if p_ends_at <= p_starts_at or p_starts_at <= now() then
    raise exception 'Invalid appointment time' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.patient_profiles pp
    where pp.id = p_patient_profile_id
      and pp.owner_user_id = auth.uid()
      and pp.active
      and (
        (
          pp.is_self
          and pp.birth_date is not null
          and pp.birth_date <= current_date - interval '18 years'
        )
        or (
          not pp.is_self
          and pp.authorization_status in ('guardian_attested', 'verified')
        )
      )
  ) then
    raise exception 'Patient profile is not available for this account'
      using errcode = '42501';
  end if;

  if not public.professional_slot_is_configured_for_modality(
    p_professional_id, p_clinic_id, p_modality, p_starts_at, p_ends_at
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
      and plan.clinic_id = p_clinic_id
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

  insert into public.appointments (
    patient_id, patient_profile_id, booked_by, professional_id, clinic_id,
    kind, starts_at, ends_at, hold_expires_at, modality, coverage_type,
    insurance_plan_id, insurance_member_number
  )
  values (
    auth.uid(), p_patient_profile_id, auth.uid(), p_professional_id, p_clinic_id,
    p_kind, p_starts_at, p_ends_at, now() + interval '10 minutes', p_modality,
    p_coverage_type, p_insurance_plan_id,
    nullif(btrim(p_insurance_member_number), '')
  )
  returning id into new_appointment_id;

  return new_appointment_id;
end;
$$;

grant execute on function public.create_held_appointment(
  uuid, uuid, text, timestamptz, timestamptz, uuid, text, text, uuid, text
) to authenticated;
revoke all on function public.create_held_appointment(
  uuid, uuid, text, timestamptz, timestamptz, uuid, text, text, uuid, text
) from public, anon;

notify pgrst, 'reload schema';
