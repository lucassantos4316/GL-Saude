import { systemRouter } from "./_core/systemRouter";
import { staffRouter } from "./staffRouter";
import {
  assertProfileExists,
  protectedProcedure,
  publicProcedure,
  roleProcedure,
  router,
} from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  archivePatientProfile,
  cancelAppointmentByStaff,
  completeAppointment,
  confirmAppointment,
  expireStaleHolds,
  submitHeldAppointment,
  createHeldAppointment,
  createPatientProfile,
  hasCurrentAccountConsent,
  listAllAppointments,
  listClinicalDocumentsForAppointment,
  listAppointmentsForPatient,
  listPatientAppointmentsWithDetails,
  listAppointmentsForProfessional,
  listPatientProfiles,
  listProfessionalAvailability,
  listPendingAppointmentChangeRequests,
  listPendingAdultDependents,
  listProfessionals,
  listSpecialties,
  recordCurrentAccountConsent,
  requestAppointmentChange,
  resolveAppointmentChangeRequest,
  updateHeldAppointment,
  updatePatientProfile,
  updateSelfPatientProfile,
  updateUserProfile,
  verifyAdultDependent,
} from "./db";
import {
  isAdult,
  isFullName,
  isValidBrazilianPhone,
  isValidCpf,
  onlyDigits,
} from "../shared/registration";
import type { AppRole } from "../shared/types";

const roleCapabilities: Record<
  AppRole,
  { label: string; permissions: string[] }
> = {
  patient: {
    label: "Paciente",
    permissions: [
      "search_professionals",
      "book_appointments",
      "pay_appointments",
      "view_own_history",
      "cancel_own_appointments",
      "manage_own_patient_profiles",
    ],
  },
  doctor: {
    label: "Médico",
    permissions: [
      "view_own_schedule",
      "view_assigned_patient_records",
      "view_reports",
    ],
  },
  health_professional: {
    label: "Profissional de saúde",
    permissions: ["view_own_schedule", "view_assigned_patient_records"],
  },
  receptionist: {
    label: "Recepcionista",
    permissions: [
      "manage_clinic_schedule",
      "book_for_patient",
      "reschedule_appointments",
      "cancel_appointments",
    ],
  },
  clinic_admin: {
    label: "Administrador da clínica",
    permissions: [
      "manage_clinic_staff",
      "manage_clinic_schedule",
      "manage_clinic_operations",
    ],
  },
  global_admin: {
    label: "Administrador geral",
    permissions: [
      "manage_all_clinics",
      "manage_accounts",
      "review_dependent_authorizations",
    ],
  },
};

const patientProfileFields = z.object({
  fullName: z
    .string()
    .trim()
    .min(3)
    .max(255)
    .refine(isFullName, "Informe o nome completo."),
  cpf: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform(value => {
      const digits = onlyDigits(value ?? "");
      return digits || null;
    })
    .refine(
      value => value === null || isValidCpf(value),
      "Informe um CPF válido."
    ),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  phone: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform(value => {
      const digits = onlyDigits(value ?? "");
      return digits || null;
    }),
  relationship: z.string().trim().min(2).max(80),
  consentEmail: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.union([z.email(), z.literal("")]))
    .transform(value => value || null),
  legalGuardianConfirmed: z.boolean(),
});

function validatePatientProfile(
  input: z.infer<typeof patientProfileFields>,
  context: z.RefinementCtx
) {
  const birthDate = new Date(`${input.birthDate}T00:00:00`);
  if (!Number.isFinite(birthDate.getTime()) || birthDate >= new Date()) {
    context.addIssue({
      code: "custom",
      path: ["birthDate"],
      message: "Informe uma data de nascimento válida.",
    });
    return;
  }

  if (!isAdult(input.birthDate) && !input.legalGuardianConfirmed) {
    context.addIssue({
      code: "custom",
      path: ["legalGuardianConfirmed"],
      message: "Confirme que você é responsável legal pelo menor.",
    });
  }
  if (isAdult(input.birthDate) && !input.consentEmail) {
    context.addIssue({
      code: "custom",
      path: ["consentEmail"],
      message:
        "Informe o e-mail próprio do dependente adulto para autorização.",
    });
  }
}

const patientProfileInput = patientProfileFields.superRefine(
  validatePatientProfile
);
const patientProfileUpdateInput = patientProfileFields
  .extend({ profileId: z.string().uuid() })
  .superRefine(validatePatientProfile);
const selfPatientProfileInput = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(3)
      .max(255)
      .refine(isFullName, "Informe o nome completo."),
    cpf: z
      .string()
      .trim()
      .transform(onlyDigits)
      .refine(isValidCpf, "Informe um CPF válido."),
    birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    phone: z
      .string()
      .transform(onlyDigits)
      .refine(
        isValidBrazilianPhone,
        "Informe um telefone celular válido com DDD."
      ),
    sex: z.enum(["female", "male", "intersex", "unspecified"]).nullable(),
    postalCode: z
      .string()
      .transform(onlyDigits)
      .refine(value => value.length === 8, "Informe um CEP válido."),
    street: z.string().trim().min(1).max(255),
    streetNumber: z.string().trim().min(1).max(40),
    complement: z
      .string()
      .trim()
      .max(120)
      .transform(value => value || null),
    district: z.string().trim().min(1).max(120),
    city: z.string().trim().min(1).max(120),
    state: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/),
  })
  .superRefine((input, context) => {
    const birthDate = new Date(`${input.birthDate}T00:00:00`);
    if (
      !Number.isFinite(birthDate.getTime()) ||
      birthDate >= new Date() ||
      !isAdult(input.birthDate)
    ) {
      context.addIssue({
        code: "custom",
        path: ["birthDate"],
        message: "O titular da conta deve ser maior de 18 anos.",
      });
    }
  });

function assertAdultConsentEmail(
  consentEmail: string | null,
  accountEmail: string | null
) {
  if (
    consentEmail &&
    accountEmail &&
    consentEmail === accountEmail.toLowerCase()
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "Use o e-mail próprio do paciente adulto, diferente do e-mail do responsável.",
    });
  }
}

export const appRouter = router({
  system: systemRouter,
  staff: staffRouter,
  auth: router({
    me: publicProcedure.query(({ ctx }) => {
      // Faz o cliente exibir a tela "Não foi possível carregar seu perfil"
      // em vez de tratar a sessão como anônima.
      assertProfileExists(ctx);
      return ctx.user;
    }),
  }),
  accountConsent: router({
    current: protectedProcedure.query(({ ctx }) =>
      hasCurrentAccountConsent(ctx.supabase)
    ),
    accept: protectedProcedure.mutation(async ({ ctx }) => {
      await recordCurrentAccountConsent(ctx.supabase);
      return { success: true };
    }),
  }),

  profile: router({
    me: protectedProcedure.query(({ ctx }) => ({
      id: ctx.user.id,
      name: ctx.user.name,
      email: ctx.user.email,
      role: ctx.user.role,
      createdAt: ctx.user.createdAt,
    })),
    update: protectedProcedure
      .input(
        z.object({
          name: z.string().trim().min(1).max(255),
          email: z
            .string()
            .trim()
            .max(320)
            .pipe(z.union([z.email(), z.literal("")])),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const updated = await updateUserProfile(
          ctx.supabase,
          ctx.user.id,
          input.name,
          input.email || null
        );
        if (!updated) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Não foi possível localizar o perfil para atualizar.",
          });
        }
        return updated;
      }),
  }),

  patientProfiles: router({
    list: roleProcedure("patient").query(({ ctx }) =>
      listPatientProfiles(ctx.supabase, ctx.user.id)
    ),
    updateSelf: roleProcedure("patient")
      .input(selfPatientProfileInput)
      .mutation(async ({ ctx, input }) => {
        const updated = await updateSelfPatientProfile(
          ctx.supabase,
          ctx.user.id,
          input
        );
        if (!updated) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Não foi possível localizar o perfil do titular da conta.",
          });
        }
        return updated;
      }),
    create: roleProcedure("patient")
      .input(patientProfileInput)
      .mutation(async ({ ctx, input }) => {
        assertAdultConsentEmail(input.consentEmail, ctx.user.email);
        return createPatientProfile(ctx.supabase, ctx.user.id, input);
      }),
    update: roleProcedure("patient")
      .input(patientProfileUpdateInput)
      .mutation(async ({ ctx, input }) => {
        assertAdultConsentEmail(input.consentEmail, ctx.user.email);
        const { profileId, ...changes } = input;
        const updated = await updatePatientProfile(
          ctx.supabase,
          ctx.user.id,
          profileId,
          changes
        );
        if (!updated) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message:
              "O perfil do dependente não foi encontrado ou não pode ser alterado.",
          });
        }
        return updated;
      }),
    archive: roleProcedure("patient")
      .input(z.object({ profileId: z.string().uuid() }))
      .mutation(async ({ ctx, input }) => {
        const archived = await archivePatientProfile(
          ctx.supabase,
          ctx.user.id,
          input.profileId
        );
        if (!archived) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message:
              "O perfil do dependente não foi encontrado ou já foi removido.",
          });
        }
        return { success: true };
      }),
    verifyAdult: roleProcedure("global_admin")
      .input(z.object({ profileId: z.string().uuid() }))
      .mutation(async ({ ctx, input }) => {
        await verifyAdultDependent(ctx.supabase, input.profileId);
        return { success: true };
      }),
    pendingAdultAuthorization: roleProcedure("global_admin").query(({ ctx }) =>
      listPendingAdultDependents(ctx.supabase)
    ),
  }),

  roles: router({
    current: protectedProcedure.query(({ ctx }) => ({
      role: ctx.user.role,
      ...roleCapabilities[ctx.user.role],
    })),
  }),

  doctor: router({
    dashboard: roleProcedure("doctor", "health_professional").query(
      ({ ctx }) => ({
        role: ctx.user.role,
        title: "Painel do Médico",
        capabilities: [
          "agenda diária e semanal",
          "dados dos pacientes atendidos",
        ],
      })
    ),
    agenda: roleProcedure("doctor", "health_professional").query(
      async ({ ctx }) => {
        await expireStaleHolds(ctx.supabase);
        return listAppointmentsForProfessional(ctx.supabase, ctx.user.id);
      }
    ),
    completeAppointment: roleProcedure("doctor", "health_professional")
      .input(z.object({ appointmentId: z.string().uuid() }))
      .mutation(async ({ ctx, input }) => {
        await completeAppointment(ctx.supabase, input.appointmentId, false);
        return { success: true };
      }),
  }),

  operator: router({
    dashboard: roleProcedure(
      "receptionist",
      "clinic_admin",
      "global_admin"
    ).query(({ ctx }) => ({
      role: ctx.user.role,
      title: "Painel do Operador",
      capabilities: [
        "agendar em nome do paciente",
        "cancelar",
        "reagendar",
        "visualizar agenda da clínica",
      ],
    })),
    clinicAgenda: roleProcedure("receptionist", "clinic_admin", "global_admin")
      .input(z.object({ clinicId: z.string().uuid().optional() }).optional())
      .query(async ({ ctx, input }) => {
        await expireStaleHolds(ctx.supabase);
        return listAllAppointments(
          ctx.supabase,
          ctx.user.role === "global_admin" ? input?.clinicId : ctx.user.clinicId
        );
      }),
    confirmAppointment: roleProcedure(
      "receptionist",
      "clinic_admin",
      "global_admin"
    )
      .input(z.object({ appointmentId: z.string().uuid() }))
      .mutation(async ({ ctx, input }) => {
        await confirmAppointment(ctx.supabase, input.appointmentId);
        return { success: true };
      }),
    cancelAppointment: roleProcedure(
      "receptionist",
      "clinic_admin",
      "global_admin"
    )
      .input(
        z.object({
          appointmentId: z.string().uuid(),
          reason: z.string().trim().min(2).max(500),
        })
      )
      .mutation(({ ctx, input }) =>
        cancelAppointmentByStaff(
          ctx.supabase,
          input.appointmentId,
          input.reason
        )
      ),
    completeAppointment: roleProcedure(
      "receptionist",
      "clinic_admin",
      "global_admin"
    )
      .input(
        z.object({
          appointmentId: z.string().uuid(),
          paymentReceived: z.boolean().default(false),
        })
      )
      .mutation(async ({ ctx, input }) => {
        await completeAppointment(
          ctx.supabase,
          input.appointmentId,
          input.paymentReceived
        );
        return { success: true };
      }),
    pendingAppointmentChanges: roleProcedure(
      "receptionist",
      "clinic_admin",
      "global_admin"
    ).query(({ ctx }) => listPendingAppointmentChangeRequests(ctx.supabase)),
    resolveAppointmentChange: roleProcedure(
      "receptionist",
      "clinic_admin",
      "global_admin"
    )
      .input(
        z.object({
          requestId: z.string().uuid(),
          approve: z.boolean(),
          resolutionNote: z.string().trim().max(500).optional(),
        })
      )
      .mutation(({ ctx, input }) =>
        resolveAppointmentChangeRequest(
          ctx.supabase,
          input.requestId,
          input.approve,
          input.resolutionNote ?? null
        )
      ),
  }),

  patient: router({
    dashboard: roleProcedure("patient").query(({ ctx }) => ({
      role: ctx.user.role,
      title: "Painel do Paciente",
      capabilities: [
        "buscar profissionais",
        "agendar consulta ou exame",
        "pagar",
        "consultar histórico",
        "cancelar",
        "reagendar",
      ],
    })),
  }),

  clinic: router({
    specialties: publicProcedure.query(({ ctx }) =>
      listSpecialties(ctx.supabase)
    ),
    professionals: publicProcedure
      .input(
        z
          .object({
            specialty: z.string().optional(),
            clinicId: z.string().uuid().optional(),
          })
          .optional()
      )
      .query(({ ctx, input }) => listProfessionals(ctx.supabase, input)),
    availability: roleProcedure(
      "patient",
      "receptionist",
      "clinic_admin",
      "global_admin"
    )
      .input(
        z.object({
          professionalId: z.string().uuid(),
          from: z.string().date(),
          to: z.string().date(),
          modality: z.enum(["in_person", "telehealth"]),
        })
      )
      .query(({ ctx, input }) =>
        listProfessionalAvailability(
          ctx.supabase,
          input.professionalId,
          input.from,
          input.to,
          input.modality
        )
      ),
    myAppointments: roleProcedure("patient").query(async ({ ctx }) => {
      await expireStaleHolds(ctx.supabase);
      return listPatientAppointmentsWithDetails(ctx.supabase, ctx.user.id);
    }),
    submitHeld: roleProcedure("patient")
      .input(z.object({ appointmentId: z.string().uuid() }))
      .mutation(({ ctx, input }) =>
        submitHeldAppointment(ctx.supabase, input.appointmentId)
      ),
    appointmentDocuments: roleProcedure("patient")
      .input(z.object({ appointmentId: z.string().uuid() }))
      .query(({ ctx, input }) =>
        listClinicalDocumentsForAppointment(ctx.supabase, input.appointmentId)
      ),
    requestChange: roleProcedure("patient")
      .input(
        z.discriminatedUnion("kind", [
          z.object({
            appointmentId: z.string().uuid(),
            kind: z.literal("cancellation"),
            reason: z.string().trim().min(2).max(500),
          }),
          z.object({
            appointmentId: z.string().uuid(),
            kind: z.literal("reschedule"),
            reason: z.string().trim().min(2).max(500),
            startsAt: z.coerce.date(),
            endsAt: z.coerce.date(),
          }),
        ])
      )
      .mutation(({ ctx, input }) =>
        requestAppointmentChange(ctx.supabase, input)
      ),
    holdSlot: roleProcedure("patient")
      .input(
        z.object({
          professionalId: z.string().uuid(),
          clinicId: z.string().uuid(),
          kind: z.enum(["consultation", "exam"]),
          startsAt: z.coerce.date(),
          endsAt: z.coerce.date(),
          patientProfileId: z.string().uuid(),
          modality: z.enum(["in_person", "telehealth"]),
          coverageType: z.enum(["private", "insurance"]),
          insurancePlanId: z.string().uuid().nullable(),
          insuranceMemberNumber: z.string().trim().max(80).nullable(),
        })
      )
      .mutation(({ ctx, input }) => createHeldAppointment(ctx.supabase, input)),
    updateHeldSlot: roleProcedure("patient")
      .input(
        z.object({
          appointmentId: z.string().uuid(),
          kind: z.enum(["consultation", "exam"]),
          startsAt: z.coerce.date(),
          endsAt: z.coerce.date(),
        })
      )
      .mutation(({ ctx, input }) =>
        updateHeldAppointment(ctx.supabase, input.appointmentId, input)
      ),
    // Cancelamento de reservas: use clinic.requestChange({ kind: "cancellation" }).
    // Excluir o agendamento não é possível porque appointment_history o referencia
    // com ON DELETE RESTRICT.
  }),
});

export type AppRouter = typeof appRouter;
