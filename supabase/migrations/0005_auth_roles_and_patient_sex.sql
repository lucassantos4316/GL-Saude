alter table public.profiles
  drop constraint if exists profiles_role_check;

update public.profiles
set role = case role
  when 'operator' then 'receptionist'
  when 'admin' then 'global_admin'
  else role
end
where role in ('operator', 'admin');

alter table public.profiles
  add constraint profiles_role_check
  check (role in (
    'patient',
    'doctor',
    'health_professional',
    'receptionist',
    'clinic_admin',
    'global_admin'
  ));

alter table public.patient_profiles
  add column if not exists sex text
    check (sex is null or sex in ('female', 'male', 'intersex', 'unspecified'));

create unique index if not exists patient_profiles_cpf_global_unique
  on public.patient_profiles (cpf)
  where cpf is not null;

create or replace function public.is_valid_brazilian_phone(p_phone text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  with phone as (
    select pg_catalog.regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g') as digits
  )
  select
    length(digits) = 11
    and substr(digits, 1, 2) between '11' and '99'
    and substr(digits, 3, 1) = '9'
  from phone;
$$;

create or replace function public.validate_registered_patient_phone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.raw_user_meta_data ->> 'account_purpose' in ('self', 'minor', 'adult')
    and coalesce(array_length(
      pg_catalog.regexp_split_to_array(
        pg_catalog.btrim(coalesce(new.raw_user_meta_data ->> 'name', '')),
        '\s+'
      ),
      1
    ), 0) < 2 then
    raise exception 'A full patient name is required'
      using errcode = '22023';
  end if;

  if new.raw_user_meta_data ->> 'account_purpose' in ('self', 'minor', 'adult')
    and not public.is_valid_brazilian_phone(new.raw_user_meta_data ->> 'phone') then
    raise exception 'A valid Brazilian phone number is required'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger validate_registered_patient_phone
before insert on auth.users
for each row execute function public.validate_registered_patient_phone();

create or replace function public.current_app_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case role
    when 'health_professional' then 'doctor'
    when 'receptionist' then 'operator'
    when 'clinic_admin' then 'operator'
    when 'global_admin' then 'admin'
    else role
  end
  from public.profiles
  where id = (select auth.uid());
$$;

create or replace function public.sync_registered_patient_sex()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  registered_sex text := new.raw_user_meta_data ->> 'sex';
begin
  if registered_sex in ('female', 'male', 'intersex', 'unspecified') then
    update public.patient_profiles
    set sex = registered_sex
    where id = new.id
      and owner_user_id = new.id
      and is_self;
  end if;
  return new;
end;
$$;

create trigger sync_registered_patient_sex
after insert on auth.users
for each row execute function public.sync_registered_patient_sex();

grant update (sex) on public.patient_profiles to authenticated;
