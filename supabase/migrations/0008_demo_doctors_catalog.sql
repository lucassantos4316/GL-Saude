alter table public.medical_specialties
  add column if not exists description text not null default '';

alter table public.professionals
  add column if not exists is_demo boolean not null default false;

insert into public.medical_specialties (name, description, active)
values
  (
    'Cardiologia',
    'Prevenção, avaliação e tratamento das condições do coração e da circulação.',
    true
  ),
  (
    'Dermatologia',
    'Cuidado clínico da pele, dos cabelos e das unhas, com foco em prevenção e diagnóstico.',
    true
  ),
  (
    'Ortopedia e Traumatologia',
    'Prevenção e tratamento de lesões e condições dos ossos, articulações e músculos.',
    true
  )
on conflict (name) do update
set description = excluded.description,
    active = true;
