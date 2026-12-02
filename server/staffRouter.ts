import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { roleProcedure, router } from "./_core/trpc";
import type { User } from "../shared/types";
import { isValidCpf, onlyDigits } from "../shared/registration";
import {
  assignClinicRole,
  createAppointmentByStaff,
  createClinic,
  findPatientProfilesByCpf,
  getAppointmentReport,
  listClinicTeam,
  removeClinicMember,
  upsertClinicProfessional,
} from "./staffDb";

const STAFF_ROLES = ["receptionist", "clinic_admin", "global_admin"] as const;
const ADMIN_ROLES = ["clinic_admin", "global_admin"] as const;

/**
 * Clínica sobre a qual a equipe atua. Recepção e administração da clínica
 * ficam presas à clínica do próprio perfil; o administrador geral escolhe.
 * As funções SQL validam novamente o acesso.
 */
export function resolveStaffClinic(user: User, requested?: string | null) {
  const clinicId =
    user.role === "global_admin" ? (requested ?? null) : user.clinicId;
  if (!clinicId) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        user.role === "global_admin"
          ? "Selecione uma clínica."
          : "Seu perfil ainda não está vinculado a uma clínica.",
    });
  }
  return clinicId;
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optionalClinic = z.object({ clinicId: z.string().uuid().optional() });

export const staffRouter = router({
  report: roleProcedure(...STAFF_ROLES, "doctor", "health_professional")
    .input(
      optionalClinic.extend({ from: isoDate, to: isoDate })
    )
    .query(({ ctx, input }) => {
      const isProfessional =
        ctx.user.role === "doctor" || ctx.user.role === "health_professional";
      const clinicId = isProfessional
        ? null
        : resolveStaffClinic(ctx.user, input.clinicId);
      return getAppointmentReport(ctx.supabase, clinicId, input.from, input.to);
    }),

  findPatients: roleProcedure(...STAFF_ROLES)
    .input(
      z.object({
        cpf: z
          .string()
          .transform(onlyDigits)
          .refine(isValidCpf, "Informe um CPF válido."),
      })
    )
    .mutation(({ ctx, input }) =>
      // mutation: cada busca é registrada em patient_lookup_audit.
      findPatientProfilesByCpf(ctx.supabase, input.cpf)
    ),

  createAppointment: roleProcedure(...STAFF_ROLES)
    .input(
      z.object({
        professionalId: z.string().uuid(),
        startsAt: z.coerce.date(),
        endsAt: z.coerce.date(),
        patientProfileId: z.string().uuid(),
        modality: z.enum(["in_person", "telehealth"]),
        coverageType: z.enum(["private", "insurance"]),
        insurancePlanId: z.string().uuid().nullable(),
        insuranceMemberNumber: z.string().trim().max(80).nullable(),
      })
    )
    .mutation(({ ctx, input }) => createAppointmentByStaff(ctx.supabase, input)),

  team: roleProcedure(...ADMIN_ROLES)
    .input(optionalClinic.optional())
    .query(({ ctx, input }) =>
      listClinicTeam(ctx.supabase, resolveStaffClinic(ctx.user, input?.clinicId))
    ),

  assignRole: roleProcedure(...ADMIN_ROLES)
    .input(
      optionalClinic.extend({
        email: z.string().trim().toLowerCase().pipe(z.email()),
        role: z.enum([
          "doctor",
          "health_professional",
          "receptionist",
          "clinic_admin",
        ]),
      })
    )
    .mutation(({ ctx, input }) =>
      assignClinicRole(ctx.supabase, {
        email: input.email,
        role: input.role,
        clinicId: resolveStaffClinic(ctx.user, input.clinicId),
      })
    ),

  removeMember: roleProcedure(...ADMIN_ROLES)
    .input(optionalClinic.extend({ userId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await removeClinicMember(
        ctx.supabase,
        input.userId,
        resolveStaffClinic(ctx.user, input.clinicId)
      );
      return { success: true };
    }),

  upsertProfessional: roleProcedure(...ADMIN_ROLES)
    .input(
      optionalClinic.extend({
        userId: z.string().uuid(),
        displayName: z.string().trim().min(3).max(160),
        specialty: z.string().trim().min(2).max(100),
        crm: z.string().trim().min(3).max(40),
        consultationPrice: z.number().min(0).max(100000),
        bio: z
          .string()
          .trim()
          .max(1000)
          .nullable()
          .transform(value => value || null),
      })
    )
    .mutation(({ ctx, input }) =>
      upsertClinicProfessional(ctx.supabase, {
        ...input,
        clinicId: resolveStaffClinic(ctx.user, input.clinicId),
      })
    ),

  createClinic: roleProcedure("global_admin")
    .input(
      z.object({
        name: z.string().trim().min(3).max(160),
        city: z.string().trim().max(120).nullable(),
        address: z.string().trim().max(255).nullable(),
        phone: z.string().trim().max(40).nullable(),
        timezone: z.string().trim().min(3).max(64).default("America/Sao_Paulo"),
      })
    )
    .mutation(({ ctx, input }) =>
      createClinic(ctx.supabase, {
        ...input,
        city: input.city || null,
        address: input.address || null,
        phone: input.phone || null,
      })
    ),
});
