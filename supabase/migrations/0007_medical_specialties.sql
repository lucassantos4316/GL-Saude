create table public.medical_specialties (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
    check (length(btrim(name)) between 2 and 100),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.medical_specialties enable row level security;

grant select on public.medical_specialties to anon, authenticated;

create policy "active medical specialties are discoverable"
on public.medical_specialties for select to anon, authenticated
using (active);

insert into public.medical_specialties (name)
values
  ('Cardiologia'),
  ('Pediatria'),
  ('Clínica geral')
on conflict (name) do update
set active = true;
