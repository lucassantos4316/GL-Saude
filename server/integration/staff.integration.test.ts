import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createStaff,
  createTestDatabase,
  signUpPatient,
  sqlError,
  type Session,
  type TestDatabase,
} from "./testDatabase";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

type Slot = { starts_at: Date; ends_at: Date };

let test: TestDatabase;
let clinicId: string;
let otherClinicId: string;
let pediatrician: { id: string; user_id: string };
let receptionist: { id: string };
let clinicAdmin: { id: string };
let globalAdmin: { id: string };
let outsideAdmin: { id: string };

beforeAll(async () => {
  test = await createTestDatabase();
  const professional = await test.admin.query<{ id: string; clinic_id: string; user_id: string }>(
    "select id, clinic_id, user_id from public.professionals where crm = 'CRM-MS 00004'"
  );
  pediatrician = professional.rows[0];
  clinicId = professional.rows[0].clinic_id;
  otherClinicId = (
    await test.admin.query<{ id: string }>(
      "insert into public.clinics (name) values ('Clínica Vizinha') returning id"
    )
  ).rows[0].id;
  receptionist = await createStaff(test, "recep@example.com", "receptionist", clinicId);
  clinicAdmin = await createStaff(test, "admin-clinica@example.com", "clinic_admin", clinicId);
  globalAdmin = await createStaff(test, "admin-geral@example.com", "global_admin", null);
  outsideAdmin = await createStaff(test, "admin-vizinha@example.com", "clinic_admin", otherClinicId);
}, 120_000);

afterAll(async () => {
  await test?.close();
});

async function firstSlot(session: Session) {
  return test.as(session, async q => {
    const { rows } = await q.query<Slot>(
      `select starts_at, ends_at from public.get_professional_availability(
         $1, (now() at time zone 'America/Sao_Paulo')::date,
         (now() at time zone 'America/Sao_Paulo')::date + 9, 'in_person') limit 1`,
      [pediatrician.id]
    );
    return rows[0];
  });
}

describe("booking on behalf of a patient", () => {
  it("finds patients by CPF for staff only and audits every lookup", async () => {
    const patient = await signUpPatient(test, "busca@example.com", { name: "Carla Dias" });

    for (const session of [patient, { id: pediatrician.user_id }]) {
      const denied = await sqlError(
        test.as(session, q =>
          q.query("select * from public.find_patient_profiles_by_cpf($1)", [patient.cpf])
        )
      );
      expect(denied.code).toBe("42501");
    }

    const found = await test.as(receptionist, async q =>
      (await q.query<{ full_name: string; is_self: boolean; bookable: boolean }>(
        "select full_name, is_self, bookable from public.find_patient_profiles_by_cpf($1)",
        [patient.cpf]
      )).rows
    );
    expect(found).toEqual([{ full_name: "Carla Dias", is_self: true, bookable: true }]);

    const audit = await test.admin.query<{ result_count: number; clinic_id: string }>(
      "select result_count, clinic_id from public.patient_lookup_audit where actor_id = $1",
      [receptionist.id]
    );
    expect(audit.rows).toEqual([{ result_count: 1, clinic_id: clinicId }]);

    // A recepção não lê a auditoria; a administração da clínica lê.
    const readAudit = (session: Session) =>
      test.as(session, async q =>
        (await q.query("select id from public.patient_lookup_audit")).rows.length
      );
    expect(await readAudit(receptionist)).toBe(0);
    expect(await readAudit(clinicAdmin)).toBe(1);
    expect(await readAudit(outsideAdmin)).toBe(0);
  });

  it("creates an already confirmed appointment for the clinic only", async () => {
    const patient = await signUpPatient(test, "balcao@example.com", { name: "Davi Rocha" });
    const slot = await firstSlot(receptionist);
    const create = (session: Session) =>
      test.as(session, async q =>
        (await q.query<{ id: string }>(
          `select public.create_appointment_by_staff($1, $2, $3, $4, 'in_person', 'private', null, null) as id`,
          [pediatrician.id, slot.starts_at, slot.ends_at, patient.id]
        )).rows[0].id
      );

    const outside = await sqlError(create(outsideAdmin));
    expect(outside.code).toBe("42501");
    const byPatient = await sqlError(create(patient));
    expect(byPatient.code).toBe("42501");

    const appointmentId = await create(receptionist);
    const { rows } = await test.admin.query<{
      status: string;
      patient_id: string;
      booked_by: string;
      method: string;
      payment_status: string;
      amount: number;
    }>(
      `select a.status, a.patient_id, a.booked_by, p.method, p.status as payment_status, p.amount::float8 as amount
       from public.appointments a join public.payments p on p.appointment_id = a.id
       where a.id = $1`,
      [appointmentId]
    );
    expect(rows[0]).toEqual({
      status: "confirmed",
      patient_id: patient.id,
      booked_by: receptionist.id,
      method: "on_site",
      payment_status: "pending",
      amount: 220,
    });

    // O paciente vê o agendamento feito pela recepção.
    const seen = await test.as(patient, async q =>
      (await q.query("select id from public.appointments where id = $1", [appointmentId])).rows
    );
    expect(seen).toHaveLength(1);

    // O mesmo horário não pode ser usado de novo.
    const conflict = await sqlError(create(receptionist));
    expect(conflict.code).toBe("23P01");
  });
});

describe("reports", () => {
  it("returns clinic totals to staff and own totals to the professional", async () => {
    const range = "(now() at time zone 'America/Sao_Paulo')::date - 1, (now() at time zone 'America/Sao_Paulo')::date + 30";
    const report = (session: Session, clinic: string | null) =>
      test.as(session, async q =>
        (await q.query<{ r: { scope: string; totals: { total: number; confirmed: number } } }>(
          `select public.get_appointment_report($1, ${range}) as r`,
          [clinic]
        )).rows[0].r
      );

    const clinicReport = await report(receptionist, clinicId);
    expect(clinicReport.scope).toBe("clinic");
    expect(clinicReport.totals.confirmed).toBeGreaterThanOrEqual(1);

    const own = await report({ id: pediatrician.user_id }, null);
    expect(own.scope).toBe("professional");
    expect(own.totals.total).toBe(clinicReport.totals.total);

    const outside = await sqlError(report(outsideAdmin, clinicId));
    expect(outside.code).toBe("42501");
    const patient = await signUpPatient(test, "relatorio@example.com");
    const byPatient = await sqlError(report(patient, clinicId));
    expect(byPatient.code).toBe("42501");
  });
});

describe("team management", () => {
  it("lets the clinic admin add, list and remove team members", async () => {
    const future = await signUpPatient(test, "nova.medica@example.com", { name: "Nova Médica" });

    const assign = (session: Session, email: string, role: string, clinic = clinicId) =>
      test.as(session, q =>
        q.query("select public.assign_clinic_role($1, $2, $3)", [email, role, clinic])
      );

    expect((await sqlError(assign(receptionist, future.email, "doctor"))).code).toBe("42501");
    expect((await sqlError(assign(outsideAdmin, future.email, "doctor"))).code).toBe("42501");
    expect(
      (await sqlError(assign(clinicAdmin, future.email, "clinic_admin"))).message
    ).toContain("Only global administrators");
    expect(
      (await sqlError(assign(clinicAdmin, "admin-clinica@example.com", "doctor"))).message
    ).toContain("own role");
    expect(
      (await sqlError(assign(clinicAdmin, "ninguem@example.com", "doctor"))).message
    ).toContain("No account");
    expect(
      (await sqlError(assign(clinicAdmin, "admin-geral@example.com", "doctor"))).code
    ).toBe("42501");

    await assign(clinicAdmin, future.email, "doctor");
    const professionalId = await test.as(clinicAdmin, async q =>
      (await q.query<{ id: string }>(
        "select public.upsert_clinic_professional($1, $2, 'Dra. Nova', 'Neurologia', 'CRM-MS 99999', 310, null) as id",
        [future.id, clinicId]
      )).rows[0].id
    );

    const team = await test.as(clinicAdmin, async q =>
      (await q.query<{ email: string; role: string; professional_specialty: string | null }>(
        "select email, role, professional_specialty from public.list_clinic_team($1) order by email",
        [clinicId]
      )).rows
    );
    expect(team).toEqual(
      expect.arrayContaining([
        { email: "nova.medica@example.com", role: "doctor", professional_specialty: "Neurologia" },
        { email: "recep@example.com", role: "receptionist", professional_specialty: null },
      ])
    );

    // Novo profissional aparece para visitantes com modalidade presencial.
    const listed = await test.as(null, async q =>
      (await q.query(
        `select p.id from public.professionals p
         join public.professional_modalities m on m.professional_id = p.id and m.active
         where p.id = $1`,
        [professionalId]
      )).rows
    );
    expect(listed).toHaveLength(1);
    const specialty = await test.admin.query(
      "select 1 from public.medical_specialties where name = 'Neurologia'"
    );
    expect(specialty.rows).toHaveLength(1);

    await test.as(clinicAdmin, q =>
      q.query("select public.remove_clinic_member($1, $2)", [future.id, clinicId])
    );
    const after = await test.admin.query<{ role: string; clinic_id: string | null; active: boolean }>(
      `select pr.role, pr.clinic_id, p.active
       from public.profiles pr join public.professionals p on p.user_id = pr.id
       where pr.id = $1`,
      [future.id]
    );
    expect(after.rows[0]).toEqual({ role: "patient", clinic_id: null, active: false });
  });

  it("lets only the global admin create clinics and appoint clinic admins", async () => {
    const create = (session: Session) =>
      test.as(session, async q =>
        (await q.query<{ id: string }>(
          "select public.create_clinic('Clínica Nova', 'Dourados', null, null, 'America/Sao_Paulo') as id"
        )).rows[0].id
      );
    expect((await sqlError(create(clinicAdmin))).code).toBe("42501");
    const newClinic = await create(globalAdmin);

    const invalidTimezone = await sqlError(
      test.as(globalAdmin, q =>
        q.query("select public.create_clinic('Clínica X', null, null, null, 'Mars/Base')")
      )
    );
    expect(invalidTimezone.message).toContain("timezone");

    const manager = await signUpPatient(test, "gestora@example.com");
    await test.as(globalAdmin, q =>
      q.query("select public.assign_clinic_role($1, 'clinic_admin', $2)", [
        manager.email,
        newClinic,
      ])
    );
    const { rows } = await test.admin.query<{ role: string; clinic_id: string }>(
      "select role, clinic_id from public.profiles where id = $1",
      [manager.id]
    );
    expect(rows[0]).toEqual({ role: "clinic_admin", clinic_id: newClinic });
  });
});

describe("schedule management policies", () => {
  it("allow clinic admins and the assigned professional, not reception or others", async () => {
    const insert = (session: Session) =>
      test.as(session, async q =>
        (await q.query<{ id: string }>(
          `insert into public.professional_schedules
             (professional_id, clinic_id, weekday, starts_at, ends_at, slot_duration_minutes, modality)
           values ($1, $2, 6, '09:00', '10:00', 30, 'in_person') returning id`,
          [pediatrician.id, clinicId]
        )).rows
      );

    expect((await insert(clinicAdmin)).length).toBe(1);
    expect((await insert({ id: pediatrician.user_id })).length).toBe(1);

    // health_professional também gerencia a própria agenda (fase 3).
    await test.admin.query("update public.profiles set role = 'health_professional' where id = $1", [
      pediatrician.user_id,
    ]);
    expect((await insert({ id: pediatrician.user_id })).length).toBe(1);
    await test.admin.query("update public.profiles set role = 'doctor' where id = $1", [
      pediatrician.user_id,
    ]);

    for (const session of [receptionist, outsideAdmin]) {
      const error = await sqlError(insert(session));
      expect(error.code).toBe("42501");
    }
  });
});
