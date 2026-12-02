import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({
  createHeldAppointment: vi.fn(
    async () => "1c5e1f4a-0c25-42df-9ed0-98a5bb8cfd28"
  ),
  getUserProfile: vi.fn(),
  listAllAppointments: vi.fn(async () => []),
  listClinicalDocumentsForAppointment: vi.fn(async () => []),
  listPatientAppointmentsWithDetails: vi.fn(async () => []),
  listAppointmentsForProfessional: vi.fn(async () => []),
  listPendingAppointmentChangeRequests: vi.fn(async () => []),
  listProfessionals: vi.fn(async () => []),
  listProfessionalAvailability: vi.fn(async () => []),
  requestAppointmentChange: vi.fn(async () => ({ status: "pending_review" })),
  resolveAppointmentChangeRequest: vi.fn(async () => undefined),
  updateHeldAppointment: vi.fn(
    async () => "1c5e1f4a-0c25-42df-9ed0-98a5bb8cfd28"
  ),
  updateUserProfile: vi.fn(),
  expireStaleHolds: vi.fn(async () => undefined),
  submitHeldAppointment: vi.fn(async () => ({
    status: "pending_payment",
    payment_method: "on_site",
  })),
  confirmAppointment: vi.fn(async () => undefined),
  cancelAppointmentByStaff: vi.fn(async () => ({
    status: "cancelled",
    refund_required: false,
  })),
  completeAppointment: vi.fn(async () => undefined),
}));

import {
  cancelAppointmentByStaff,
  completeAppointment,
  confirmAppointment,
  createHeldAppointment,
  expireStaleHolds,
  submitHeldAppointment,
} from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

type Role =
  | "patient"
  | "doctor"
  | "health_professional"
  | "receptionist"
  | "clinic_admin"
  | "global_admin";
const ids = {
  patient: "61c39c17-7401-41e7-9e2d-7bed9ade60a0",
  doctor: "3e48090f-9854-4a2f-8984-1339d4c0ca52",
  health_professional: "e00a7e4f-1e07-4d06-b29f-6100827346ea",
  receptionist: "091d45df-c5dc-4ed8-b160-525148eb7123",
  clinic_admin: "5fb28e4d-b4a2-4c28-a7c2-9aa113fa3994",
  global_admin: "b2178ab5-4378-4e84-9d98-46fbf5991bfd",
};

function context(role: Role): TrpcContext {
  return {
    user: {
      id: ids[role],
      email: `${role}@example.com`,
      name: role,
      role,
      clinicId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    supabase: {} as TrpcContext["supabase"],
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

describe("GGL saude role authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exposes the correct capabilities for each role", async () => {
    const patient = await appRouter
      .createCaller(context("patient"))
      .roles.current();
    const doctor = await appRouter
      .createCaller(context("doctor"))
      .roles.current();
    const healthProfessional = await appRouter
      .createCaller(context("health_professional"))
      .roles.current();
    const receptionist = await appRouter
      .createCaller(context("receptionist"))
      .roles.current();
    const clinicAdmin = await appRouter
      .createCaller(context("clinic_admin"))
      .roles.current();
    const globalAdmin = await appRouter
      .createCaller(context("global_admin"))
      .roles.current();

    expect(patient.label).toBe("Paciente");
    expect(patient.permissions).toContain("book_appointments");
    expect(doctor.label).toBe("Médico");
    expect(doctor.permissions).toContain("view_assigned_patient_records");
    expect(healthProfessional.label).toBe("Profissional de saúde");
    expect(receptionist.label).toBe("Recepcionista");
    expect(receptionist.permissions).toContain("manage_clinic_schedule");
    expect(clinicAdmin.label).toBe("Administrador da clínica");
    expect(clinicAdmin.permissions).toContain("manage_clinic_staff");
    expect(globalAdmin.label).toBe("Administrador geral");
    expect(globalAdmin.permissions).toContain("manage_all_clinics");
  });

  it("blocks role-specific dashboards from the wrong role", async () => {
    const patient = appRouter.createCaller(context("patient"));
    const doctor = appRouter.createCaller(context("doctor"));
    const receptionist = appRouter.createCaller(context("receptionist"));

    await expect(patient.doctor.dashboard()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(patient.operator.dashboard()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(doctor.patient.dashboard()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(doctor.operator.dashboard()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(receptionist.patient.dashboard()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(receptionist.doctor.dashboard()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(patient.patient.dashboard()).resolves.toMatchObject({
      role: "patient",
    });
    await expect(doctor.doctor.dashboard()).resolves.toMatchObject({
      role: "doctor",
    });
    await expect(receptionist.operator.dashboard()).resolves.toMatchObject({
      role: "receptionist",
    });
    await expect(
      appRouter.createCaller(context("health_professional")).doctor.dashboard()
    ).resolves.toMatchObject({ role: "health_professional" });
  });

  it("restricts adult dependent authorization reviews to administrators", async () => {
    const patient = appRouter.createCaller(context("patient"));
    const doctor = appRouter.createCaller(context("doctor"));
    const receptionist = appRouter.createCaller(context("receptionist"));

    await expect(
      patient.patientProfiles.pendingAdultAuthorization()
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      receptionist.patientProfiles.verifyAdult({
        profileId: "9f1ca2c8-f4f2-4c97-9db0-5472d240a6ea",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(doctor.patientProfiles.list()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("scopes appointment reads through the authenticated Supabase client", async () => {
    const patient = appRouter.createCaller(context("patient"));
    const doctor = appRouter.createCaller(context("doctor"));
    const receptionist = appRouter.createCaller(context("receptionist"));

    await expect(patient.clinic.myAppointments()).resolves.toEqual([]);
    await expect(doctor.doctor.agenda()).resolves.toEqual([]);
    await expect(receptionist.operator.clinicAgenda()).resolves.toEqual([]);
    expect(expireStaleHolds).toHaveBeenCalledTimes(3);
  });

  it("restricts booking and appointment mutation to patient role", async () => {
    const patient = appRouter.createCaller(context("patient"));
    const doctor = appRouter.createCaller(context("doctor"));
    const receptionist = appRouter.createCaller(context("receptionist"));
    const input = {
      professionalId: "3e48090f-9854-4a2f-8984-1339d4c0ca52",
      clinicId: "091d45df-c5dc-4ed8-b160-525148eb7123",
      kind: "consultation" as const,
      startsAt: new Date(Date.now() + 60 * 60 * 1000),
      endsAt: new Date(Date.now() + 90 * 60 * 1000),
      patientProfileId: "9f1ca2c8-f4f2-4c97-9db0-5472d240a6ea",
      modality: "in_person" as const,
      coverageType: "private" as const,
      insurancePlanId: null,
      insuranceMemberNumber: null,
    };

    await expect(patient.clinic.holdSlot(input)).resolves.toBeTruthy();
    expect(createHeldAppointment).toHaveBeenCalled();
    for (const caller of [doctor, receptionist]) {
      await expect(caller.clinic.holdSlot(input)).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(
        caller.clinic.requestChange({
          appointmentId: input.professionalId,
          kind: "cancellation",
          reason: "Teste de permissão",
        })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("limits appointment-change review to operators and administrators", async () => {
    const patient = appRouter.createCaller(context("patient"));
    const doctor = appRouter.createCaller(context("doctor"));
    const receptionist = appRouter.createCaller(context("receptionist"));
    const clinicAdmin = appRouter.createCaller(context("clinic_admin"));
    const globalAdmin = appRouter.createCaller(context("global_admin"));
    const request = {
      requestId: "9f1ca2c8-f4f2-4c97-9db0-5472d240a6ea",
      approve: true,
    };

    await expect(
      patient.operator.pendingAppointmentChanges()
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      doctor.operator.resolveAppointmentChange(request)
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      receptionist.operator.pendingAppointmentChanges()
    ).resolves.toEqual([]);
    await expect(
      clinicAdmin.operator.pendingAppointmentChanges()
    ).resolves.toEqual([]);
    await expect(
      globalAdmin.operator.resolveAppointmentChange(request)
    ).resolves.toBeUndefined();
  });

  it("lets only patients submit their temporary reservation", async () => {
    const input = { appointmentId: "1c5e1f4a-0c25-42df-9ed0-98a5bb8cfd28" };
    await expect(
      appRouter.createCaller(context("patient")).clinic.submitHeld(input)
    ).resolves.toMatchObject({ status: "pending_payment" });
    for (const role of ["doctor", "receptionist", "global_admin"] as const) {
      await expect(
        appRouter.createCaller(context(role)).clinic.submitHeld(input)
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(submitHeldAppointment).toHaveBeenCalledTimes(1);
  });

  it("limits confirmation and cancellation to clinic staff", async () => {
    const appointmentId = "1c5e1f4a-0c25-42df-9ed0-98a5bb8cfd28";
    for (const role of ["patient", "doctor", "health_professional"] as const) {
      const caller = appRouter.createCaller(context(role));
      await expect(
        caller.operator.confirmAppointment({ appointmentId })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        caller.operator.cancelAppointment({ appointmentId, reason: "Teste" })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    for (const role of ["receptionist", "clinic_admin", "global_admin"] as const) {
      const caller = appRouter.createCaller(context(role));
      await expect(
        caller.operator.confirmAppointment({ appointmentId })
      ).resolves.toEqual({ success: true });
      await expect(
        caller.operator.cancelAppointment({ appointmentId, reason: "Teste" })
      ).resolves.toMatchObject({ status: "cancelled" });
    }
    expect(confirmAppointment).toHaveBeenCalledTimes(3);
    expect(cancelAppointmentByStaff).toHaveBeenCalledTimes(3);
  });

  it("never lets professionals record payment when completing", async () => {
    const appointmentId = "1c5e1f4a-0c25-42df-9ed0-98a5bb8cfd28";
    await expect(
      appRouter
        .createCaller(context("doctor"))
        .doctor.completeAppointment({ appointmentId })
    ).resolves.toEqual({ success: true });
    expect(completeAppointment).toHaveBeenLastCalledWith(
      expect.anything(),
      appointmentId,
      false
    );
    await expect(
      appRouter
        .createCaller(context("receptionist"))
        .operator.completeAppointment({ appointmentId, paymentReceived: true })
    ).resolves.toEqual({ success: true });
    expect(completeAppointment).toHaveBeenLastCalledWith(
      expect.anything(),
      appointmentId,
      true
    );
    await expect(
      appRouter
        .createCaller(context("patient"))
        .doctor.completeAppointment({ appointmentId })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
