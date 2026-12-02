import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../client/src/lib/database.types";
import { toTRPCError } from "./databaseErrors";

/** Acesso ao banco dos painéis de médico, recepção e administração. */

type RequestSupabase = SupabaseClient<Database>;

export async function findPatientProfilesByCpf(
  supabase: RequestSupabase,
  cpf: string
) {
  const { data, error } = await supabase.rpc("find_patient_profiles_by_cpf", {
    p_cpf: cpf,
  });
  if (error) throw toTRPCError(error);
  return data;
}

export async function createAppointmentByStaff(
  supabase: RequestSupabase,
  input: {
    professionalId: string;
    startsAt: Date;
    endsAt: Date;
    patientProfileId: string;
    modality: "in_person" | "telehealth";
    coverageType: "private" | "insurance";
    insurancePlanId: string | null;
    insuranceMemberNumber: string | null;
  }
) {
  const { data, error } = await supabase.rpc("create_appointment_by_staff", {
    p_professional_id: input.professionalId,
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

export type AppointmentReport = {
  scope: "clinic" | "professional";
  from: string;
  to: string;
  timezone: string;
  totals: {
    total: number;
    awaiting_confirmation: number;
    confirmed: number;
    completed: number;
    cancelled: number;
    expired: number;
    in_person: number;
    telehealth: number;
    private: number;
    insurance: number;
    unique_patients: number;
  };
  revenue: { received: number; expected: number };
  by_professional: {
    professional_id: string;
    name: string;
    specialty: string;
    total: number;
    completed: number;
    cancelled: number;
  }[];
  by_day: {
    date: string;
    total: number;
    completed: number;
    cancelled: number;
  }[];
};

export async function getAppointmentReport(
  supabase: RequestSupabase,
  clinicId: string | null,
  from: string,
  to: string
) {
  const { data, error } = await supabase.rpc("get_appointment_report", {
    p_clinic_id: clinicId,
    p_from: from,
    p_to: to,
  });
  if (error) throw toTRPCError(error);
  return data as unknown as AppointmentReport;
}

export async function listClinicTeam(
  supabase: RequestSupabase,
  clinicId: string
) {
  const { data, error } = await supabase.rpc("list_clinic_team", {
    p_clinic_id: clinicId,
  });
  if (error) throw toTRPCError(error);
  return data;
}

export async function assignClinicRole(
  supabase: RequestSupabase,
  input: { email: string; role: string; clinicId: string }
) {
  const { data, error } = await supabase.rpc("assign_clinic_role", {
    p_email: input.email,
    p_role: input.role,
    p_clinic_id: input.clinicId,
  });
  if (error) throw toTRPCError(error);
  return data;
}

export async function removeClinicMember(
  supabase: RequestSupabase,
  userId: string,
  clinicId: string
) {
  const { error } = await supabase.rpc("remove_clinic_member", {
    p_user_id: userId,
    p_clinic_id: clinicId,
  });
  if (error) throw toTRPCError(error);
}

export async function upsertClinicProfessional(
  supabase: RequestSupabase,
  input: {
    userId: string;
    clinicId: string;
    displayName: string;
    specialty: string;
    crm: string;
    consultationPrice: number;
    bio: string | null;
  }
) {
  const { data, error } = await supabase.rpc("upsert_clinic_professional", {
    p_user_id: input.userId,
    p_clinic_id: input.clinicId,
    p_display_name: input.displayName,
    p_specialty: input.specialty,
    p_crm: input.crm,
    p_consultation_price: input.consultationPrice,
    p_bio: input.bio,
  });
  if (error) throw toTRPCError(error);
  return data;
}

export async function createClinic(
  supabase: RequestSupabase,
  input: {
    name: string;
    city: string | null;
    address: string | null;
    phone: string | null;
    timezone: string;
  }
) {
  const { data, error } = await supabase.rpc("create_clinic", {
    p_name: input.name,
    p_city: input.city,
    p_address: input.address,
    p_phone: input.phone,
    p_timezone: input.timezone,
  });
  if (error) throw toTRPCError(error);
  return data;
}
