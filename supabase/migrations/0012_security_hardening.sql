-- Fase 3: segurança e RLS.
--  1. Funções de gatilho e funções antigas deixam de ser chamáveis via API.
--  2. Funções auxiliares de papel unificadas (health_professional = médico).
--  3. Políticas separadas para visitantes (anon) e usuários autenticados,
--     sem subconsultas a tabelas que anon não pode ler.
--  4. Visitantes não veem professionals.user_id.
--  5. CPF único apenas entre titulares de conta (evita bloquear o cadastro de
--     alguém registrando o CPF dele como dependente).
--  6. Titular não pode desativar o próprio perfil; dependente adulto não pode
--     virar menor; e-mail do dependente adulto precisa ser diferente do da conta.
--  7. Equipe e profissional responsável leem nome do paciente via função com
--     colunas mínimas, sem acesso direto a patient_profiles.

-- 1. EXECUTE em funções de gatilho/evento e funções sem revoke ------------------
-- Gatilhos não verificam EXECUTE ao disparar; o revoke só impede a chamada via
-- /rest/v1/rpc.
revoke all on function public.create_profile_for_new_auth_user()
  from public, anon, authenticated;
revoke all on function public.sync_registered_patient_sex()
  from public, anon, authenticated;
revoke all on function public.validate_registered_patient_phone()
  from public, anon, authenticated;
revoke all on function public.set_updated_at()
  from public, anon, authenticated;

do $$
begin
  if exists (
    select 1 from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'rls_auto_enable'
  ) then
    execute 'revoke all on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end;
$$;

revoke all on function public.reschedule_held_appointment(uuid, text, timestamptz, timestamptz)
  from public, anon;
grant execute on function public.reschedule_held_appointment(uuid, text, timestamptz, timestamptz)
  to authenticated;

-- 2. Auxiliares de papel ---------------------------------------------------------

create or replace function public.is_global_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'global_admin'
  );
$$;

create or replace function public.is_clinic_admin(p_clinic_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and (
        role = 'global_admin'
        or (role = 'clinic_admin' and clinic_id = p_clinic_id)
      )
  );
$$;

-- Médico ou profissional de saúde vinculado ao cadastro profissional.
create or replace function public.is_assigned_professional(p_professional_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.professionals pr
    join public.profiles p on p.id = pr.user_id
    where pr.id = p_professional_id
      and pr.user_id = (select auth.uid())
      and p.role in ('doctor', 'health_professional')
  );
$$;

revoke all on function public.is_global_admin() from public, anon;
revoke all on function public.is_clinic_admin(uuid) from public, anon;
revoke all on function public.is_assigned_professional(uuid) from public, anon;
grant execute on function public.is_global_admin() to authenticated;
grant execute on function public.is_clinic_admin(uuid) to authenticated;
grant execute on function public.is_assigned_professional(uuid) to authenticated;

-- can_manage_clinic_appointments passa a poder ser usada em políticas.
grant execute on function public.can_manage_clinic_appointments(uuid) to authenticated;

-- 3 e 4. Profissionais: anon só lê ativos e sem user_id -------------------------

drop policy if exists "active professionals are discoverable" on public.professionals;

create policy "visitors see active professionals"
on public.professionals for select to anon
using (active);

create policy "users see active and managed professionals"
on public.professionals for select to authenticated
using (
  active
  or user_id = (select auth.uid())
  or public.can_manage_clinic_appointments(clinic_id)
  or public.is_clinic_admin(clinic_id)
);

revoke select on public.professionals from anon;
grant select (
  id, clinic_id, display_name, specialty, crm, rating, consultation_price,
  active, created_at, photo_url, bio, is_demo
) on public.professionals to anon;

-- current_app_role/current_user_clinic_id não são mais usadas em políticas anon.
revoke all on function public.current_app_role() from public, anon;
revoke all on function public.current_user_clinic_id() from public, anon;
grant execute on function public.current_app_role(), public.current_user_clinic_id()
  to authenticated;

-- Modalidades e convênios: a política antiga para anon consultava profiles,
-- tabela que anon não pode ler.
drop policy if exists "enabled professional modalities are discoverable"
  on public.professional_modalities;
create policy "visitors see enabled modalities"
on public.professional_modalities for select to anon
using (active);
create policy "users see enabled and managed modalities"
on public.professional_modalities for select to authenticated
using (active or public.is_clinic_admin(clinic_id));

drop policy if exists "enabled insurance plans are discoverable"
  on public.clinic_insurance_plans;
create policy "visitors see enabled insurance plans"
on public.clinic_insurance_plans for select to anon
using (active);
create policy "users see enabled and managed insurance plans"
on public.clinic_insurance_plans for select to authenticated
using (active or public.is_clinic_admin(clinic_id));

-- Agendas: profissional de saúde também gerencia a própria agenda.
drop policy if exists "clinic administrators and assigned professionals manage schedules"
  on public.professional_schedules;
create policy "clinic administrators and assigned professionals manage schedules"
on public.professional_schedules for all to authenticated
using (
  public.is_clinic_admin(clinic_id)
  or public.is_assigned_professional(professional_id)
)
with check (
  public.is_clinic_admin(clinic_id)
  or public.is_assigned_professional(professional_id)
);

drop policy if exists "clinic administrators and assigned professionals manage schedule exceptions"
  on public.professional_schedule_exceptions;
create policy "clinic administrators and assigned professionals manage schedule exceptions"
on public.professional_schedule_exceptions for all to authenticated
using (
  public.is_clinic_admin(clinic_id)
  or public.is_assigned_professional(professional_id)
)
with check (
  public.is_clinic_admin(clinic_id)
  or public.is_assigned_professional(professional_id)
);

-- 5. CPF único somente entre titulares --------------------------------------------
drop index if exists public.patient_profiles_cpf_global_unique;
create unique index if not exists patient_profiles_cpf_account_holder_unique
  on public.patient_profiles (cpf)
  where is_self and cpf is not null;

-- 6. Regras de perfis de paciente --------------------------------------------------

drop policy if exists "owners can update their patient profiles" on public.patient_profiles;
create policy "owners can update their patient profiles"
on public.patient_profiles for update to authenticated
using (owner_user_id = (select auth.uid()))
with check (
  owner_user_id = (select auth.uid())
  and (active or not is_self)
);

create or replace function public.account_email(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(email) from auth.users where id = p_user_id;
$$;

revoke all on function public.account_email(uuid) from public, anon, authenticated;

create or replace function public.set_patient_profile_authorization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.cpf is not null and not public.is_valid_cpf(new.cpf) then
    raise exception 'Patient CPF is invalid' using errcode = '22023';
  end if;

  if new.is_self then
    new.relationship := 'self';
    new.authorization_status := 'self';
    new.legal_guardian_confirmed := false;
    new.consent_email := null;
    new.verified_by := null;
    new.verified_at := null;
    new.updated_at := now();
    return new;
  end if;

  -- Um dependente cadastrado como adulto não pode passar a menor: isso
  -- dispensaria a verificação do administrador.
  if tg_op = 'UPDATE'
    and old.birth_date is not null
    and old.birth_date <= current_date - interval '18 years'
    and new.birth_date > current_date - interval '18 years' then
    raise exception 'An adult dependent cannot be changed to a minor'
      using errcode = '22023';
  end if;

  if new.consent_email is not null
    and lower(btrim(new.consent_email)) = public.account_email(new.owner_user_id) then
    raise exception 'Adult dependents require their own email for consent verification'
      using errcode = '22023';
  end if;

  if new.birth_date is not null
    and new.birth_date > current_date - interval '18 years'
    and new.legal_guardian_confirmed then
    new.authorization_status := 'guardian_attested';
    new.verified_by := null;
    new.verified_at := null;
  elsif new.birth_date <= current_date - interval '18 years'
    and new.consent_email is null then
    raise exception 'Adult dependents require their own email for consent verification'
      using errcode = '22023';
  elsif tg_op = 'INSERT'
    or new.authorization_status <> 'verified'
    or new.birth_date is distinct from old.birth_date
    or new.owner_user_id is distinct from old.owner_user_id
    or new.consent_email is distinct from old.consent_email then
    new.authorization_status := 'pending';
    new.verified_by := null;
    new.verified_at := null;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.set_patient_profile_authorization()
  from public, anon, authenticated;

-- 7. Dados mínimos do paciente para a equipe --------------------------------------

create or replace function public.get_appointment_patient_summaries(
  p_appointment_ids uuid[]
)
returns table (
  appointment_id uuid,
  patient_name text,
  patient_birth_date date,
  patient_phone text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Clinic staff authorization is required' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_appointment_ids), 0) > 500 then
    raise exception 'Too many appointments requested' using errcode = '22023';
  end if;

  return query
  select
    a.id,
    coalesce(pp.full_name, pr.name, 'Paciente'),
    pp.birth_date,
    -- Telefone apenas para a equipe da clínica (recepção/administração).
    case when public.can_manage_clinic_appointments(a.clinic_id) then pp.phone end
  from public.appointments a
  left join public.patient_profiles pp on pp.id = a.patient_profile_id
  left join public.profiles pr on pr.id = a.patient_id
  where a.id = any(p_appointment_ids)
    and (
      public.can_manage_clinic_appointments(a.clinic_id)
      or public.is_assigned_professional(a.professional_id)
    );
end;
$$;

revoke all on function public.get_appointment_patient_summaries(uuid[]) from public, anon;
grant execute on function public.get_appointment_patient_summaries(uuid[]) to authenticated;

notify pgrst, 'reload schema';
