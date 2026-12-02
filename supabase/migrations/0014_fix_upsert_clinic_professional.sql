-- Corrige upsert_clinic_professional (migration 0013): a variável local
-- "professional_id" tinha o mesmo nome da coluna usada em
-- "on conflict (professional_id, modality)", e o PL/pgSQL rejeitava a função
-- com "column reference professional_id is ambiguous". Resultado: salvar o
-- cadastro profissional pela tela Equipe sempre falhava.
-- Encontrado pelos testes de integração (server/integration).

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
  v_professional_id uuid;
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
  returning id into v_professional_id;

  insert into public.medical_specialties (name)
  values (btrim(p_specialty))
  on conflict (name) do nothing;

  -- Presencial habilitado por padrão; teleconsulta é ativada nas configurações.
  insert into public.professional_modalities (professional_id, clinic_id, modality)
  values (v_professional_id, p_clinic_id, 'in_person')
  on conflict (professional_id, modality) do nothing;

  return v_professional_id;
end;
$$;

notify pgrst, 'reload schema';
