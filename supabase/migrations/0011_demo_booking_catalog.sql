-- Deixa o agendamento utilizável de ponta a ponta com dados de demonstração.
--
-- Causa do problema: o script scripts/seed-demo-doctors.ts criava horários
-- (professional_schedules) mas nenhuma linha em professional_modalities. A
-- tela de agendamento e get_professional_availability exigem modalidade
-- ativa, então nenhum horário aparecia ("A clínica ainda não habilitou uma
-- modalidade de atendimento").
--
-- Tudo aqui é idempotente e afeta apenas profissionais/planos marcados como
-- demonstração, exceto o passo 1, que corrige qualquer profissional.

-- 1. Habilita a modalidade de todo horário ativo já cadastrado -----------------
insert into public.professional_modalities (professional_id, clinic_id, modality)
select distinct s.professional_id, s.clinic_id, s.modality
from public.professional_schedules s
join public.professionals p
  on p.id = s.professional_id
 and p.clinic_id = s.clinic_id
where s.active
  and p.active
on conflict (professional_id, modality) do update set active = true;

-- 2. Clínica, especialidades e médicos fictícios --------------------------------
do $$
declare
  demo_clinic_id uuid;
  demo_user_id uuid;
  demo_professional_id uuid;
  doctor record;
  slot record;
begin
  select id into demo_clinic_id
  from public.clinics
  where name = 'Centro Médico Santa Ana'
  order by created_at
  limit 1;

  if demo_clinic_id is null then
    insert into public.clinics (name, city, timezone, address, phone, operating_info)
    values (
      'Centro Médico Santa Ana',
      'Campo Grande',
      'America/Sao_Paulo',
      'Endereço de demonstração',
      '(67) 0000-0000',
      'Segunda a sexta, das 8h às 19h (dados de demonstração).'
    )
    returning id into demo_clinic_id;
  end if;

  insert into public.medical_specialties (name, description, active)
  values
    ('Pediatria',
     'Acompanhamento da saúde, do crescimento e do desenvolvimento de crianças e adolescentes.',
     true),
    ('Clínica geral',
     'Atendimento inicial, prevenção e acompanhamento de condições de saúde do adulto.',
     true)
  on conflict (name) do update
  set description = excluded.description,
      active = true;

  -- Os três primeiros já foram criados pelo script de seed; os dois últimos
  -- são novos. Todos são fictícios (e-mails em .example.invalid, sem login).
  for doctor in
    select * from (values
      ('demo-cardio@glsaude.example.invalid', 'Dra. Camila Nogueira',
       'Cardiologia', 'CRM-MS 00001', 280::numeric,
       '/images/doctors/doctor-1.jpg',
       'Atua na prevenção cardiovascular e no acompanhamento individualizado da saúde do coração.'),
      ('demo-dermato@glsaude.example.invalid', 'Dr. Rafael Martins',
       'Dermatologia', 'CRM-MS 00002', 250::numeric,
       '/images/doctors/doctor-2.jpg',
       'Dedica-se à avaliação dermatológica e à orientação preventiva para a saúde da pele.'),
      ('demo-ortopedia@glsaude.example.invalid', 'Dra. Beatriz Carvalho',
       'Ortopedia e Traumatologia', 'CRM-MS 00003', 300::numeric,
       '/images/doctors/doctor-3.jpg',
       'Trabalha com avaliação ortopédica e recuperação funcional com atenção às necessidades de cada pessoa.'),
      ('demo-pediatria@glsaude.example.invalid', 'Dra. Helena Duarte',
       'Pediatria', 'CRM-MS 00004', 220::numeric,
       null,
       'Acompanha o desenvolvimento infantil com orientação próxima às famílias.'),
      ('demo-clinica-geral@glsaude.example.invalid', 'Dr. Thiago Ramos',
       'Clínica geral', 'CRM-MS 00005', 180::numeric,
       null,
       'Realiza avaliações clínicas completas, prevenção e encaminhamentos quando necessário.')
    ) as t(email, name, specialty, crm, price, photo_url, bio)
  loop
    select id into demo_user_id
    from auth.users
    where lower(email) = doctor.email;

    if demo_user_id is null then
      demo_user_id := gen_random_uuid();
      -- Usuário técnico sem identidade de login: senha aleatória descartada.
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
        created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change
      )
      values (
        '00000000-0000-0000-0000-000000000000',
        demo_user_id,
        'authenticated',
        'authenticated',
        doctor.email,
        extensions.crypt(
          encode(extensions.gen_random_bytes(32), 'base64'),
          extensions.gen_salt('bf')
        ),
        now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('name', doctor.name, 'demo', true),
        now(),
        now(),
        '', '', '', ''
      );
    end if;

    -- O gatilho de auth.users cria o perfil como paciente; promove a médico.
    insert into public.profiles (id, name, email, role, clinic_id)
    values (demo_user_id, doctor.name, doctor.email, 'doctor', demo_clinic_id)
    on conflict (id) do update
    set name = excluded.name,
        role = 'doctor',
        clinic_id = excluded.clinic_id;

    insert into public.professionals (
      user_id, clinic_id, display_name, specialty, crm,
      consultation_price, photo_url, bio, is_demo, active
    )
    values (
      demo_user_id, demo_clinic_id, doctor.name, doctor.specialty, doctor.crm,
      doctor.price, doctor.photo_url, doctor.bio, true, true
    )
    on conflict (user_id, clinic_id) do update
    set display_name = excluded.display_name,
        specialty = excluded.specialty,
        is_demo = true,
        active = true
    returning id into demo_professional_id;

    -- Modalidades: presencial e teleconsulta.
    insert into public.professional_modalities (professional_id, clinic_id, modality)
    values
      (demo_professional_id, demo_clinic_id, 'in_person'),
      (demo_professional_id, demo_clinic_id, 'telehealth')
    on conflict (professional_id, modality) do update set active = true;

    -- Agenda: seg–sex, presencial 08–12 e 13–17, teleconsulta 17–19, 30 min.
    for slot in
      select weekday, starts_at::time as starts_at, ends_at::time as ends_at, modality
      from generate_series(1, 5) as weekday
      cross join (values
        ('08:00', '12:00', 'in_person'),
        ('13:00', '17:00', 'in_person'),
        ('17:00', '19:00', 'telehealth')
      ) as window_(starts_at, ends_at, modality)
    loop
      if not exists (
        select 1
        from public.professional_schedules s
        where s.professional_id = demo_professional_id
          and s.weekday = slot.weekday
          and s.starts_at = slot.starts_at
          and s.ends_at = slot.ends_at
          and s.modality = slot.modality
          and s.active
      ) then
        insert into public.professional_schedules (
          professional_id, clinic_id, weekday, starts_at, ends_at,
          slot_duration_minutes, effective_from, modality
        )
        values (
          demo_professional_id, demo_clinic_id, slot.weekday,
          slot.starts_at, slot.ends_at, 30, current_date, slot.modality
        );
      end if;
    end loop;
  end loop;

  -- 3. Convênios fictícios da clínica de demonstração ---------------------------
  if not exists (
    select 1 from public.clinic_insurance_plans
    where clinic_id = demo_clinic_id
      and insurer_name = 'Saúde Mais (demonstração)'
      and plan_name = 'Essencial'
  ) then
    insert into public.clinic_insurance_plans (
      clinic_id, insurer_name, plan_name, requires_member_number
    )
    values (demo_clinic_id, 'Saúde Mais (demonstração)', 'Essencial', true);
  end if;

  if not exists (
    select 1 from public.clinic_insurance_plans
    where clinic_id = demo_clinic_id
      and insurer_name = 'Vida Plena (demonstração)'
      and plan_name = 'Executivo'
  ) then
    insert into public.clinic_insurance_plans (
      clinic_id, insurer_name, plan_name, requires_member_number
    )
    values (demo_clinic_id, 'Vida Plena (demonstração)', 'Executivo', false);
  end if;
end;
$$;

notify pgrst, 'reload schema';
