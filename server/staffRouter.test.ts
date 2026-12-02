import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./staffDb", () => ({
  findPatientProfilesByCpf: vi.fn(async () => []),
  createAppointmentByStaff: vi.fn(
    async () => "1c5e1f4a-0c25-42df-9ed0-98a5bb8cfd28"
  ),
  getAppointmentReport: vi.fn(async () => ({ scope: "clinic" })),
  listClinicTeam: vi.fn(async () => []),
  assignClinicRole: vi.fn(async () => "091d45df-c5dc-4ed8-b160-525148eb7123"),
  removeClinicMember: vi.fn(async () => undefined),
  upsertClinicProfessional: vi.fn(
    async () => "3e48090f-9854-4a2f-8984-1339d4c0ca52"
  ),
  createClinic: vi.fn(async () => "5fb28e4d-b4a2-4c28-a7c2-9aa113fa3994"),
}));

import {
  assignClinicRole,
  createClinic,
  findPatientProfilesByCpf,
  getAppointmentReport,
  listClinicTeam,
} from "./staffDb";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import type { AppRole } from "../shared/types";

const OWN_CLINIC = "7a1f8a0e-3f7e-4d41-9a55-2f2d5d1c0b11";
const OTHER_CLINIC = "b9c3c1f2-6c55-4d8f-8b5d-0d6a1e9c4a22";
const VALID_CPF = "529.982.247-25";

function caller(role: AppRole, clinicId: string | null = OWN_CLINIC) {
  const context: TrpcContext = {
    user: {
      id: "61c39c17-7401-41e7-9e2d-7bed9ade60a0",
      email: `${role}@example.com`,
      name: role,
      role,
      clinicId,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    supabase: {} as TrpcContext["supabase"],
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
  return appRouter.createCaller(context);
}

describe("staff router", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps receptionists and clinic admins on their own clinic", async () => {
    await caller("receptionist").staff.report({
      from: "2026-01-01",
      to: "2026-01-31",
      clinicId: OTHER_CLINIC,
    });
    expect(getAppointmentReport).toHaveBeenLastCalledWith(
      expect.anything(),
      OWN_CLINIC,
      "2026-01-01",
      "2026-01-31"
    );

    await caller("clinic_admin").staff.team({ clinicId: OTHER_CLINIC });
    expect(listClinicTeam).toHaveBeenLastCalledWith(expect.anything(), OWN_CLINIC);
  });

  it("lets the global admin choose the clinic and requires one", async () => {
    await caller("global_admin", null).staff.team({ clinicId: OTHER_CLINIC });
    expect(listClinicTeam).toHaveBeenLastCalledWith(
      expect.anything(),
      OTHER_CLINIC
    );
    await expect(
      caller("global_admin", null).staff.team()
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("scopes professional reports to their own appointments", async () => {
    for (const role of ["doctor", "health_professional"] as const) {
      await caller(role).staff.report({
        from: "2026-01-01",
        to: "2026-01-31",
        clinicId: OTHER_CLINIC,
      });
      expect(getAppointmentReport).toHaveBeenLastCalledWith(
        expect.anything(),
        null,
        "2026-01-01",
        "2026-01-31"
      );
    }
    await expect(
      caller("patient").staff.report({ from: "2026-01-01", to: "2026-01-31" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("restricts CPF lookup to clinic staff and validates the CPF", async () => {
    for (const role of ["patient", "doctor", "health_professional"] as const) {
      await expect(
        caller(role).staff.findPatients({ cpf: VALID_CPF })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(
      caller("receptionist").staff.findPatients({ cpf: "111.111.111-11" })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await caller("receptionist").staff.findPatients({ cpf: VALID_CPF });
    expect(findPatientProfilesByCpf).toHaveBeenCalledWith(
      expect.anything(),
      "52998224725"
    );
  });

  it("limits team management to administrators", async () => {
    const input = { email: "pessoa@example.com", role: "doctor" as const };
    for (const role of ["patient", "doctor", "receptionist"] as const) {
      await expect(caller(role).staff.assignRole(input)).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    }
    await caller("clinic_admin").staff.assignRole(input);
    expect(assignClinicRole).toHaveBeenCalledWith(expect.anything(), {
      email: "pessoa@example.com",
      role: "doctor",
      clinicId: OWN_CLINIC,
    });
  });

  it("lets only the global admin create clinics", async () => {
    const input = {
      name: "Clínica Teste",
      city: null,
      address: null,
      phone: null,
    };
    await expect(
      caller("clinic_admin").staff.createClinic(input)
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await caller("global_admin", null).staff.createClinic(input);
    expect(createClinic).toHaveBeenCalledTimes(1);
  });
});
