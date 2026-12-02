import type { SupabaseClient } from "@supabase/supabase-js";
import type { User } from "../shared/types";
import type { Database } from "../client/src/lib/database.types";
import { toTRPCError } from "./databaseErrors";

type RequestSupabase = SupabaseClient<Database>;
type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];

export async function hasCurrentAccountConsent(supabase: RequestSupabase) {
  const { data, error } = await supabase.rpc("has_current_account_consent");
  if (error) throw toTRPCError(error);
  return data;
}

export async function recordCurrentAccountConsent(supabase: RequestSupabase) {
  const { error } = await supabase.rpc("record_current_account_consent");
  if (error) throw toTRPCError(error);
}

function toUser(profile: ProfileRow): User {
  return {
    id: profile.id,
    name: profile.name,
    email: profile.email,
    role: profile.role,
    clinicId: profile.clinic_id,
    createdAt: new Date(profile.created_at),
    updatedAt: new Date(profile.updated_at),
    lastSignedIn: new Date(profile.last_signed_in_at),
  };
}

export async function getUserProfile(
  supabase: RequestSupabase,
  userId: string
): Promise<User | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw toTRPCError(error);
  return data ? toUser(data) : null;
}

export async function updateUserProfile(
  supabase: RequestSupabase,
  userId: string,
  name: string,
  email: string | null
): Promise<User | null> {
  const { data, error } = await supabase
    .from("profiles")
    .update({ name, email })
    .eq("id", userId)
    .select("*")
    .maybeSingle();
  if (error) throw toTRPCError(error);
  return data ? toUser(data) : null;
}

/**
 * Colunas públicas de um profissional. user_id (id da conta no Auth) não é
 * exposto: visitantes não têm permissão de leitura nessa coluna.
 */
export const PUBLIC_PROFESSIONAL_COLUMNS =
  "id, clinic_id, display_name, specialty, crm, rating, consultation_price, active, created_at, photo_url, bio, is_demo" as const;

export async function listProfessionals(
  supabase: RequestSupabase,
  filters?: { specialty?: string; clinicId?: string }
) {
  let query = supabase
    .from("professionals")
    .select(PUBLIC_PROFESSIONAL_COLUMNS)
    .eq("active", true);
  if (filters?.specialty) query = query.eq("specialty", filters.specialty);
  if (filters?.clinicId) query = query.eq("clinic_id", filters.clinicId);
  const { data, error } = await query.order("specialty");
  if (error) throw toTRPCError(error);
  return data;
}

export async function listSpecialties(supabase: RequestSupabase) {
  const [catalogResult, professionalResult] = await Promise.all([
    supabase.from("medical_specialties").select("name").eq("active", true),
    supabase.from("professionals").select("specialty").eq("active", true),
  ]);
  if (catalogResult.error) throw toTRPCError(catalogResult.error);
  if (professionalResult.error) throw toTRPCError(professionalResult.error);

  return Array.from(
    new Set([
      ...(catalogResult.data ?? []).map(specialty => specialty.name.trim()),
      ...(professionalResult.data ?? []).map(professional =>
        professional.specialty.trim()
      ),
    ])
  )
    .filter(Boolean)
    .sort((left, right) => left.localeCompare(right, "pt-BR"));
}

export async function listProfessionalAvailability(
  supabase: RequestSupabase,
  professionalId: string,
  from: string,
  to: string,
  modality: "in_person" | "telehealth"
) {
  const { data, error } = await supabase.rpc("get_professional_availability", {
    p_professional_id: professionalId,
    p_from: from,
    p_to: to,
    p_modality: modality,
  });
  if (error) throw toTRPCError(error);
  return data;
}

export async function listAppointmentsForPatient(
  supabase: RequestSupabase,
  patientId: string
) {
  const { data, error } = await supabase
    .from("appointments")
    .select("*")
    .eq("patient_id", patientId)
    .order("starts_at", { ascending: true });
  if (error) throw toTRPCError(error);
  return data;
}

export async function listPatientAppointmentsWithDetails(
  supabase: RequestSupabase,
  patientId: string
) {
  const appointments = await listAppointmentsForPatient(supabase, patientId);
  if (!appointments.length) return [];

  const appointmentIds = appointments.map(appointment => appointment.id);
  const professionalIds = Array.from(
    new Set(appointments.map(appointment => appointment.professional_id))
  );
  const clinicIds = Array.from(
    new Set(appointments.map(appointment => appointment.clinic_id))
  );
  const [
    professionalsResult,
    clinicsResult,
    paymentsResult,
    requestsResult,
    historyResult,
  ] = await Promise.all([
    supabase
      .from("professionals")
      .select(PUBLIC_PROFESSIONAL_COLUMNS)
      .in("id", professionalIds),
    supabase.from("clinics").select("*").in("id", clinicIds),
    supabase.from("payments").select("*").in("appointment_id", appointmentIds),
    supabase
      .from("appointment_change_requests")
      .select("*")
      .in("appointment_id", appointmentIds),
    supabase
      .from("appointment_history")
      .select("*")
      .in("appointment_id", appointmentIds)
      .order("created_at", { ascending: false }),
  ]);

  if (professionalsResult.error) throw toTRPCError(professionalsResult.error);
  if (clinicsResult.error) throw toTRPCError(clinicsResult.error);
  if (paymentsResult.error) throw toTRPCError(paymentsResult.error);
  if (requestsResult.error) throw toTRPCError(requestsResult.error);
  if (historyResult.error) throw toTRPCError(historyResult.error);

  return appointments.map(appointment => ({
    ...appointment,
    professional:
      professionalsResult.data.find(
        professional => professional.id === appointment.professional_id
      ) ?? null,
    clinic:
      clinicsResult.data.find(clinic => clinic.id === appointment.clinic_id) ??
      null,
    payments: paymentsResult.data.filter(
      payment => payment.appointment_id === appointment.id
    ),
    changeRequests: requestsResult.data.filter(
      request => request.appointment_id === appointment.id
    ),
    history: historyResult.data.filter(
      event => event.appointment_id === appointment.id
    ),
  }));
}

export async function listClinicalDocumentsForAppointment(
  supabase: RequestSupabase,
  appointmentId: string
) {
  const { data, error } = await supabase
    .from("clinical_documents")
    .select("*")
    .eq("appointment_id", appointmentId)
    .order("created_at", { ascending: false });
  if (error) throw toTRPCError(error);
  return data;
}

export async function requestAppointmentChange(
  supabase: RequestSupabase,
  input: {
    appointmentId: string;
    kind: "cancellation" | "reschedule";
    reason: string;
    startsAt?: Date;
    endsAt?: Date;
  }
) {
  const { data, error } = await supabase.rpc("request_appointment_change", {
    p_appointment_id: input.appointmentId,
    p_kind: input.kind,
    p_reason: input.reason,
    p_starts_at: input.startsAt?.toISOString() ?? null,
    p_ends_at: input.endsAt?.toISOString() ?? null,
  });
  if (error) throw toTRPCError(error);
  return data;
}

export async function listPendingAppointmentChangeRequests(
  supabase: RequestSupabase
) {
  const { data, error } = await supabase
    .from("appointment_change_requests")
    .select("*")
    .eq("status", "pending")
    .order("created_at");
  if (error) throw toTRPCError(error);
  return data;
}

export async function resolveAppointmentChangeRequest(
  supabase: RequestSupabase,
  requestId: string,
  approve: boolean,
  resolutionNote: string | null
) {
  const { error } = await supabase.rpc("resolve_appointment_change_request", {
    p_request_id: requestId,
    p_approve: approve,
    p_resolution_note: resolutionNote,
  });
  if (error) throw toTRPCError(error);
}

export async function listPatientProfiles(
  supabase: RequestSupabase,
  ownerUserId: string
) {
  const { data, error } = await supabase
    .from("patient_profiles")
    .select("*")
    .eq("owner_user_id", ownerUserId)
    .eq("active", true)
    .order("is_self", { ascending: false })
    .order("created_at");
  if (error) throw toTRPCError(error);
  return data;
}

export async function updateSelfPatientProfile(
  supabase: RequestSupabase,
  ownerUserId: string,
  input: {
    fullName: string;
    cpf: string;
    birthDate: string;
    phone: string;
    sex: "female" | "male" | "intersex" | "unspecified" | null;
    postalCode: string;
    street: string;
    streetNumber: string;
    complement: string | null;
    district: string;
    city: string;
    state: string;
  }
) {
  const { data, error } = await supabase
    .from("patient_profiles")
    .update({
      full_name: input.fullName,
      cpf: input.cpf,
      birth_date: input.birthDate,
      phone: input.phone,
      sex: input.sex,
      postal_code: input.postalCode,
      street: input.street,
      street_number: input.streetNumber,
      complement: input.complement,
      district: input.district,
      city: input.city,
      state: input.state,
    })
    .eq("owner_user_id", ownerUserId)
    .eq("is_self", true)
    .eq("active", true)
    .select("*")
    .maybeSingle();
  if (error) throw toTRPCError(error);
  return data;
}

export async function createPatientProfile(
  supabase: RequestSupabase,
  ownerUserId: string,
  input: {
    fullName: string;
    cpf: string | null;
    birthDate: string;
    phone: string | null;
    relationship: string;
    consentEmail: string | null;
    legalGuardianConfirmed: boolean;
  }
) {
  const { data, error } = await supabase
    .from("patient_profiles")
    .insert({
      owner_user_id: ownerUserId,
      is_self: false,
      full_name: input.fullName,
      cpf: input.cpf,
      birth_date: input.birthDate,
      phone: input.phone,
      relationship: input.relationship,
      consent_email: input.consentEmail,
      legal_guardian_confirmed: input.legalGuardianConfirmed,
    })
    .select("*")
    .single();
  if (error) throw toTRPCError(error);
  return data;
}

export async function updatePatientProfile(
  supabase: RequestSupabase,
  ownerUserId: string,
  profileId: string,
  input: {
    fullName: string;
    cpf: string | null;
    birthDate: string;
    phone: string | null;
    relationship: string;
    consentEmail: string | null;
    legalGuardianConfirmed: boolean;
  }
) {
  const { data, error } = await supabase
    .from("patient_profiles")
    .update({
      full_name: input.fullName,
      cpf: input.cpf,
      birth_date: input.birthDate,
      phone: input.phone,
      relationship: input.relationship,
      consent_email: input.consentEmail,
      legal_guardian_confirmed: input.legalGuardianConfirmed,
    })
    .eq("id", profileId)
    .eq("owner_user_id", ownerUserId)
    .eq("is_self", false)
    .eq("active", true)
    .select("*")
    .maybeSingle();
  if (error) throw toTRPCError(error);
  return data;
}

export async function archivePatientProfile(
  supabase: RequestSupabase,
  ownerUserId: string,
  profileId: string
) {
  const { data, error } = await supabase
    .from("patient_profiles")
    .update({ active: false })
    .eq("id", profileId)
    .eq("owner_user_id", ownerUserId)
    .eq("is_self", false)
    .eq("active", true)
    .select("id")
    .maybeSingle();
  if (error) throw toTRPCError(error);
  return Boolean(data);
}

export async function verifyAdultDependent(
  supabase: RequestSupabase,
  profileId: string
) {
  const { error } = await supabase.rpc("verify_adult_dependent", {
    p_patient_profile_id: profileId,
  });
  if (error) throw toTRPCError(error);
}

export async function listPendingAdultDependents(supabase: RequestSupabase) {
  const { data, error } = await supabase.rpc("list_pending_adult_dependents");
  if (error) throw toTRPCError(error);
  return data;
}

export async function createHeldAppointment(
  supabase: RequestSupabase,
  input: {
    professionalId: string;
    clinicId: string;
    kind: "consultation" | "exam";
    startsAt: Date;
    endsAt: Date;
    patientProfileId: string;
    modality: "in_person" | "telehealth";
    coverageType: "private" | "insurance";
    insurancePlanId: string | null;
    insuranceMemberNumber: string | null;
  }
) {
  const { data, error } = await supabase.rpc("create_held_appointment", {
    p_professional_id: input.professionalId,
    p_clinic_id: input.clinicId,
    p_kind: input.kind,
    p_starts_at: input.startsAt.toISOString(),
    p_ends_at: input.endsAt.toISOString(),
    p_patient_profile_id: input.patientProfileId,
    p_modality: input.modality,
    p_coverage_type: input.coverageType,
    p_insurance_plan_id: input.insurancePlanId,
    p_insurance_member_number: input.insuranceMemberNumber,
  });
  if (error) throw toTRPCError(error);
  return data;
}

export async function updateHeldAppointment(
  supabase: RequestSupabase,
  appointmentId: string,
  changes: {
    kind: "consultation" | "exam";
    startsAt: Date;
    endsAt: Date;
  }
) {
  const { data, error } = await supabase.rpc("reschedule_held_appointment", {
    p_appointment_id: appointmentId,
    p_kind: changes.kind,
    p_starts_at: changes.startsAt.toISOString(),
    p_ends_at: changes.endsAt.toISOString(),
  });
  if (error) throw toTRPCError(error);
  return data;
}

/**
 * Marca como "expired" as reservas temporárias vencidas. É idempotente; uma
 * falha aqui não deve impedir a listagem, então apenas registra o erro.
 */
export async function expireStaleHolds(supabase: RequestSupabase) {
  const { error } = await supabase.rpc("expire_stale_holds");
  if (error) {
    console.error("[Database] Could not expire stale holds:", error);
  }
}

export async function submitHeldAppointment(
  supabase: RequestSupabase,
  appointmentId: string
) {
  const { data, error } = await supabase.rpc("submit_held_appointment", {
    p_appointment_id: appointmentId,
  });
  if (error) throw toTRPCError(error);
  return data as { status: "pending_payment"; payment_method: string };
}

export async function confirmAppointment(
  supabase: RequestSupabase,
  appointmentId: string
) {
  const { error } = await supabase.rpc("confirm_appointment", {
    p_appointment_id: appointmentId,
  });
  if (error) throw toTRPCError(error);
}

export async function cancelAppointmentByStaff(
  supabase: RequestSupabase,
  appointmentId: string,
  reason: string
) {
  const { data, error } = await supabase.rpc("cancel_appointment_by_staff", {
    p_appointment_id: appointmentId,
    p_reason: reason,
  });
  if (error) throw toTRPCError(error);
  return data as { status: "cancelled"; refund_required: boolean };
}

export async function completeAppointment(
  supabase: RequestSupabase,
  appointmentId: string,
  paymentReceived: boolean
) {
  const { error } = await supabase.rpc("complete_appointment", {
    p_appointment_id: appointmentId,
    p_payment_received: paymentReceived,
  });
  if (error) throw toTRPCError(error);
}

type PatientSummary = {
  patient_name: string | null;
  patient_birth_date: string | null;
  patient_phone: string | null;
};

/**
 * Anexa nome (e, para a equipe, telefone) do paciente a cada agendamento.
 * A função SQL só devolve dados de agendamentos que o usuário pode gerenciar
 * ou atende; os demais ficam sem nome.
 */
async function withPatientSummaries<T extends { id: string }>(
  supabase: RequestSupabase,
  appointments: T[]
): Promise<(T & PatientSummary)[]> {
  const empty: PatientSummary = {
    patient_name: null,
    patient_birth_date: null,
    patient_phone: null,
  };
  if (!appointments.length) return [];
  const summaries = new Map<string, PatientSummary>();
  for (let index = 0; index < appointments.length; index += 500) {
    const ids = appointments.slice(index, index + 500).map(item => item.id);
    const { data, error } = await supabase.rpc(
      "get_appointment_patient_summaries",
      { p_appointment_ids: ids }
    );
    if (error) throw toTRPCError(error);
    for (const row of data ?? []) {
      summaries.set(row.appointment_id, {
        patient_name: row.patient_name,
        patient_birth_date: row.patient_birth_date,
        patient_phone: row.patient_phone,
      });
    }
  }
  return appointments.map(item => ({
    ...item,
    ...(summaries.get(item.id) ?? empty),
  }));
}

export async function listAppointmentsForProfessional(
  supabase: RequestSupabase,
  userId: string
) {
  const { data: professionals, error: professionalsError } = await supabase
    .from("professionals")
    .select("id")
    .eq("user_id", userId);
  if (professionalsError) throw toTRPCError(professionalsError);
  if (professionals.length === 0) return [];

  const { data, error } = await supabase
    .from("appointments")
    .select("*")
    .in(
      "professional_id",
      professionals.map(professional => professional.id)
    )
    .order("starts_at", { ascending: true });
  if (error) throw toTRPCError(error);
  return withPatientSummaries(supabase, data);
}

export async function listAllAppointments(
  supabase: RequestSupabase,
  clinicId?: string | null
) {
  let query = supabase.from("appointments").select("*");
  if (clinicId) query = query.eq("clinic_id", clinicId);
  const { data, error } = await query.order("starts_at", { ascending: true });
  if (error) throw toTRPCError(error);
  return withPatientSummaries(supabase, data);
}
