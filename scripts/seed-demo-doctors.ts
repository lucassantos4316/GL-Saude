import "dotenv/config";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const clinicName = "Centro Médico Santa Ana";
const clinicTimezone = "America/Sao_Paulo";
const doctors = [
  {
    name: "Dra. Camila Nogueira",
    email: "demo-cardio@glsaude.example.invalid",
    specialty: "Cardiologia",
    specialtyDescription:
      "Prevenção, avaliação e tratamento das condições do coração e da circulação.",
    crm: "CRM-MS 00001",
    bio: "Atua na prevenção cardiovascular e no acompanhamento individualizado da saúde do coração.",
    consultationPrice: 280,
    photoUrl: "/images/doctors/doctor-1.jpg",
  },
  {
    name: "Dr. Rafael Martins",
    email: "demo-dermato@glsaude.example.invalid",
    specialty: "Dermatologia",
    specialtyDescription:
      "Cuidado clínico da pele, dos cabelos e das unhas, com foco em prevenção e diagnóstico.",
    crm: "CRM-MS 00002",
    bio: "Dedica-se à avaliação dermatológica e à orientação preventiva para a saúde da pele.",
    consultationPrice: 250,
    photoUrl: "/images/doctors/doctor-2.jpg",
  },
  {
    name: "Dra. Beatriz Carvalho",
    email: "demo-ortopedia@glsaude.example.invalid",
    specialty: "Ortopedia e Traumatologia",
    specialtyDescription:
      "Prevenção e tratamento de lesões e condições dos ossos, articulações e músculos.",
    crm: "CRM-MS 00003",
    bio: "Trabalha com avaliação ortopédica e recuperação funcional com atenção às necessidades de cada pessoa.",
    consultationPrice: 300,
    photoUrl: "/images/doctors/doctor-3.jpg",
  },
  {
    name: "Dra. Helena Duarte",
    email: "demo-pediatria@glsaude.example.invalid",
    specialty: "Pediatria",
    specialtyDescription:
      "Acompanhamento da saúde, do crescimento e do desenvolvimento de crianças e adolescentes.",
    crm: "CRM-MS 00004",
    bio: "Acompanha o desenvolvimento infantil com orientação próxima às famílias.",
    consultationPrice: 220,
    photoUrl: null,
  },
  {
    name: "Dr. Thiago Ramos",
    email: "demo-clinica-geral@glsaude.example.invalid",
    specialty: "Clínica geral",
    specialtyDescription:
      "Atendimento inicial, prevenção e acompanhamento de condições de saúde do adulto.",
    crm: "CRM-MS 00005",
    bio: "Realiza avaliações clínicas completas, prevenção e encaminhamentos quando necessário.",
    consultationPrice: 180,
    photoUrl: null,
  },
] as const;

const scheduleTemplate = [1, 2, 3, 4, 5].flatMap(weekday => [
  {
    weekday,
    starts_at: "08:00",
    ends_at: "12:00",
    slot_duration_minutes: 30,
    modality: "in_person" as const,
  },
  {
    weekday,
    starts_at: "13:00",
    ends_at: "17:00",
    slot_duration_minutes: 30,
    modality: "in_person" as const,
  },
  {
    weekday,
    starts_at: "17:00",
    ends_at: "19:00",
    slot_duration_minutes: 30,
    modality: "telehealth" as const,
  },
]);

// Sem uma linha ativa em professional_modalities, os horários existem mas não
// aparecem para o paciente.
const demoModalities = ["in_person", "telehealth"] as const;

async function seedDemoDoctors() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente deste processo. " +
        "A chave service_role não deve ser colocada no código, no cliente ou em arquivo .env."
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: existingClinics, error: clinicLookupError } = await supabase
    .from("clinics")
    .select("id")
    .eq("name", clinicName)
    .limit(1);
  if (clinicLookupError) throw clinicLookupError;

  let clinicId = existingClinics[0]?.id;
  if (!clinicId) {
    const { data: clinic, error } = await supabase
      .from("clinics")
      .insert({ name: clinicName, timezone: clinicTimezone })
      .select("id")
      .single();
    if (error) throw error;
    clinicId = clinic.id;
  }

  for (const doctor of doctors) {
    const { error } = await supabase.from("medical_specialties").upsert(
      {
        name: doctor.specialty,
        description: doctor.specialtyDescription,
        active: true,
      },
      { onConflict: "name" }
    );
    if (error) throw error;
  }

  const { data: authUsers, error: usersError } =
    await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (usersError) throw usersError;

  for (const doctor of doctors) {
    let user = authUsers.users.find(
      candidate => candidate.email?.toLowerCase() === doctor.email
    );
    if (!user) {
      const { data, error } = await supabase.auth.admin.createUser({
        email: doctor.email,
        password: randomBytes(32).toString("base64url"),
        email_confirm: true,
        user_metadata: { name: doctor.name },
      });
      if (error) throw error;
      user = data.user;
      authUsers.users.push(user);
    }

    const { error: profileError } = await supabase.from("profiles").upsert(
      {
        id: user.id,
        name: doctor.name,
        email: doctor.email,
        role: "doctor",
        clinic_id: clinicId,
      },
      { onConflict: "id" }
    );
    if (profileError) throw profileError;

    const { data: professional, error: professionalError } = await supabase
      .from("professionals")
      .upsert(
        {
          user_id: user.id,
          clinic_id: clinicId,
          display_name: doctor.name,
          specialty: doctor.specialty,
          crm: doctor.crm,
          consultation_price: doctor.consultationPrice,
          photo_url: doctor.photoUrl,
          bio: doctor.bio,
          is_demo: true,
          active: true,
        },
        { onConflict: "user_id,clinic_id" }
      )
      .select("id")
      .single();
    if (professionalError) throw professionalError;

    const { error: modalitiesError } = await supabase
      .from("professional_modalities")
      .upsert(
        demoModalities.map(modality => ({
          professional_id: professional.id,
          clinic_id: clinicId,
          modality,
          active: true,
        })),
        { onConflict: "professional_id,modality" }
      );
    if (modalitiesError) throw modalitiesError;

    const { data: schedules, error: schedulesError } = await supabase
      .from("professional_schedules")
      .select("weekday, starts_at, ends_at, slot_duration_minutes, modality")
      .eq("professional_id", professional.id)
      .eq("clinic_id", clinicId)
      .eq("active", true);
    if (schedulesError) throw schedulesError;

    const missingSchedules = scheduleTemplate.filter(
      template =>
        !schedules.some(
          schedule =>
            schedule.weekday === template.weekday &&
            schedule.starts_at.startsWith(template.starts_at) &&
            schedule.ends_at.startsWith(template.ends_at) &&
            schedule.slot_duration_minutes === template.slot_duration_minutes &&
            schedule.modality === template.modality
        )
    );
    if (missingSchedules.length) {
      const { error } = await supabase.from("professional_schedules").insert(
        missingSchedules.map(schedule => ({
          ...schedule,
          professional_id: professional.id,
          clinic_id: clinicId,
        }))
      );
      if (error) throw error;
    }
  }

  console.log(
    `Seed concluído: ${doctors.length} médicos fictícios e ${doctors.length} especialidades em ${clinicName}.`
  );
}

seedDemoDoctors().catch(error => {
  console.error("Falha ao carregar os médicos de demonstração:", error);
  process.exitCode = 1;
});
