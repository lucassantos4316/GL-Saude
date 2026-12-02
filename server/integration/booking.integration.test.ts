import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createStaff,
  createTestDatabase,
  signUpPatient,
  sqlError,
  type Query,
  type Session,
  type TestDatabase,
} from "./testDatabase";

// Postgres em WebAssembly: gerar a disponibilidade leva alguns segundos.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

type Slot = { starts_at: Date; ends_at: Date; local_date: string };

let test: TestDatabase;
let clinicId: string;
let otherClinicId: string;
let cardiologist: { id: string; clinic_id: string; user_id: string };
let dermatologist: { id: string; clinic_id: string; user_id: string };
let receptionist: { id: string };
let outsideReceptionist: { id: string };
const usedSlots = new Set<string>();
const slotCache = new Map<string, Slot[]>();

beforeAll(async () => {
  test = await createTestDatabase();
  const professionals = await test.admin.query<{
    id: string;
    clinic_id: string;
    user_id: string;
    crm: string;
  }>("select id, clinic_id, user_id, crm from public.professionals where is_demo");
  cardiologist = professionals.rows.find(row => row.crm === "CRM-MS 00001")!;
  dermatologist = professionals.rows.find(row => row.crm === "CRM-MS 00002")!;
  clinicId = cardiologist.clinic_id;
  const other = await test.admin.query<{ id: string }>(
    "insert into public.clinics (name) values ('Outra Clínica') returning id"
  );
  otherClinicId = other.rows[0].id;
  receptionist = await createStaff(test, "recepcao@example.com", "receptionist", clinicId);
  outsideReceptionist = await createStaff(
    test,
    "recepcao-outra@example.com",
    "receptionist",
    otherClinicId
  );
}, 120_000);

afterAll(async () => {
  await test?.close();
});

async function availability(
  session: Session,
  professionalId: string,
  modality: "in_person" | "telehealth" = "in_person"
) {
  return test.as(session, async q => {
    const { rows } = await q.query<Slot>(
      `select * from public.get_professional_availability(
         $1, (now() at time zone 'America/Sao_Paulo')::date,
         (now() at time zone 'America/Sao_Paulo')::date + 9, $2)`,
      [professionalId, modality]
    );
    return rows;
  });
}

/** Próximo horário livre ainda não usado por outro teste deste arquivo. */
async function nextSlot(
  session: Session,
  professionalId: string,
  modality: "in_person" | "telehealth" = "in_person"
) {
  // A lista fica em cache; usedSlots evita reaproveitar horários já reservados.
  const key = `${professionalId}|${modality}`;
  const slots = slotCache.get(key) ?? (await availability(session, professionalId, modality));
  slotCache.set(key, slots);
  const slot = slots.find(item => !usedSlots.has(`${professionalId}|${item.starts_at.toISOString()}`));
  if (!slot) throw new Error("No free slot available for the test");
  usedSlots.add(`${professionalId}|${slot.starts_at.toISOString()}`);
  return slot;
}

async function hold(
  q: Query,
  patientProfileId: string,
  professional: { id: string; clinic_id: string },
  slot: Slot,
  coverage: { type: "private" | "insurance"; planId?: string | null; member?: string | null } = {
    type: "private",
  }
) {
  const { rows } = await q.query<{ id: string }>(
    `select public.create_held_appointment(
       $1, $2, 'consultation', $3, $4, $5, 'in_person', $6, $7, $8) as id`,
    [
      professional.id,
      professional.clinic_id,
      slot.starts_at,
      slot.ends_at,
      patientProfileId,
      coverage.type,
      coverage.planId ?? null,
      coverage.member ?? null,
    ]
  );
  return rows[0].id;
}

async function appointmentState(id: string) {
  const { rows } = await test.admin.query<{
    status: string;
    hold_expires_at: Date | null;
    payments: { method: string; status: string; amount: string }[];
    history: string[];
  }>(
    `select a.status, a.hold_expires_at,
       coalesce((select json_agg(json_build_object('method', p.method, 'status', p.status, 'amount', p.amount) order by p.created_at)
                 from public.payments p where p.appointment_id = a.id), '[]') as payments,
       coalesce((select json_agg(h.action order by h.created_at, h.id)
                 from public.appointment_history h where h.appointment_id = a.id), '[]') as history
     from public.appointments a where a.id = $1`,
    [id]
  );
  return rows[0];
}

describe("availability", () => {
  it("returns future slots only for enabled modalities", async () => {
    const patient = await signUpPatient(test, "avail@example.com");
    const inPerson = await availability(patient, cardiologist.id);
    const telehealth = await availability(patient, cardiologist.id, "telehealth");
    expect(inPerson.length).toBeGreaterThan(0);
    expect(telehealth.length).toBeGreaterThan(0);
    expect(inPerson.every(slot => slot.starts_at.getTime() > Date.now())).toBe(true);

    await test.admin.query(
      "update public.professional_modalities set active = false where professional_id = $1 and modality = 'telehealth'",
      [dermatologist.id]
    );
    const disabled = await sqlError(availability(patient, dermatologist.id, "telehealth"));
    expect(disabled.message).toContain("unavailable for this modality");
    await test.admin.query(
      "update public.professional_modalities set active = true where professional_id = $1",
      [dermatologist.id]
    );
  });

  it("is restricted to patients and staff of the professional's clinic", async () => {
    const doctor = { id: cardiologist.user_id };
    expect((await availability(receptionist, cardiologist.id)).length).toBeGreaterThan(0);
    for (const session of [doctor, outsideReceptionist]) {
      const error = await sqlError(availability(session, cardiologist.id));
      expect(error.code).toBe("42501");
    }
  });
});

describe("appointment lifecycle", () => {
  it("holds, submits, confirms and completes an appointment", async () => {
    const patient = await signUpPatient(test, "ciclo@example.com");
    const slot = await nextSlot(patient, cardiologist.id);

    const appointmentId = await test.as(patient, q => hold(q, patient.id, cardiologist, slot));
    let state = await appointmentState(appointmentId);
    expect(state.status).toBe("held");
    expect(state.hold_expires_at).not.toBeNull();

    // O horário reservado some da disponibilidade de outro paciente.
    const other = await signUpPatient(test, "ciclo-outro@example.com");
    const free = await availability(other, cardiologist.id);
    expect(free.some(item => item.starts_at.getTime() === slot.starts_at.getTime())).toBe(false);
    const conflict = await sqlError(test.as(other, q => hold(q, other.id, cardiologist, slot)));
    expect(conflict.code).toBe("23P01");

    const submitted = await test.as(patient, async q =>
      (await q.query<{ result: { status: string; payment_method: string } }>(
        "select public.submit_held_appointment($1) as result",
        [appointmentId]
      )).rows[0].result
    );
    expect(submitted).toEqual({ status: "pending_payment", payment_method: "on_site" });
    state = await appointmentState(appointmentId);
    expect(state.status).toBe("pending_payment");
    expect(state.hold_expires_at).toBeNull();
    expect(state.payments).toEqual([{ method: "on_site", status: "pending", amount: 280 }]);

    // Recepção de outra clínica e o próprio paciente não confirmam.
    for (const session of [outsideReceptionist, patient]) {
      const denied = await sqlError(
        test.as(session, q => q.query("select public.confirm_appointment($1)", [appointmentId]))
      );
      expect(denied.code).toBe("42501");
    }
    await test.as(receptionist, q =>
      q.query("select public.confirm_appointment($1)", [appointmentId])
    );
    expect((await appointmentState(appointmentId)).status).toBe("confirmed");

    // Não conclui antes do início.
    const early = await sqlError(
      test.as(receptionist, q =>
        q.query("select public.complete_appointment($1, true)", [appointmentId])
      )
    );
    expect(early.message).toContain("before they start");

    // Simula que o horário já passou e conclui registrando o pagamento.
    await test.admin.query(
      "update public.appointments set starts_at = now() - interval '1 hour', ends_at = now() - interval '30 minutes' where id = $1",
      [appointmentId]
    );
    const doctorPayment = await sqlError(
      test.as({ id: cardiologist.user_id }, q =>
        q.query("select public.complete_appointment($1, true)", [appointmentId])
      )
    );
    expect(doctorPayment.message).toContain("Only clinic staff can record payments");
    await test.as(receptionist, q =>
      q.query("select public.complete_appointment($1, true)", [appointmentId])
    );

    state = await appointmentState(appointmentId);
    expect(state.status).toBe("completed");
    expect(state.payments).toEqual([{ method: "on_site", status: "confirmed", amount: 280 }]);
    expect(state.history).toEqual(
      expect.arrayContaining(["created", "submitted", "confirmed", "completed"])
    );
  });

  it("validates insurance coverage and confirms it with the appointment", async () => {
    const patient = await signUpPatient(test, "convenio@example.com");
    const plans = await test.admin.query<{ id: string; requires_member_number: boolean }>(
      "select id, requires_member_number from public.clinic_insurance_plans where clinic_id = $1",
      [clinicId]
    );
    const requiresNumber = plans.rows.find(plan => plan.requires_member_number)!;
    const slot = await nextSlot(patient, cardiologist.id);

    const missingNumber = await sqlError(
      test.as(patient, q =>
        hold(q, patient.id, cardiologist, slot, { type: "insurance", planId: requiresNumber.id })
      )
    );
    expect(missingNumber.message).toContain("member number");

    const appointmentId = await test.as(patient, q =>
      hold(q, patient.id, cardiologist, slot, {
        type: "insurance",
        planId: requiresNumber.id,
        member: "123456",
      })
    );
    await test.as(patient, q =>
      q.query("select public.submit_held_appointment($1)", [appointmentId])
    );
    await test.as(receptionist, q =>
      q.query("select public.confirm_appointment($1)", [appointmentId])
    );
    expect((await appointmentState(appointmentId)).payments).toEqual([
      { method: "insurance", status: "confirmed", amount: 0 },
    ]);
  });

  it("expires stale holds and frees the slot", async () => {
    const patient = await signUpPatient(test, "expira@example.com");
    const slot = await nextSlot(patient, dermatologist.id);
    const appointmentId = await test.as(patient, q => hold(q, patient.id, dermatologist, slot));

    await test.admin.query(
      "update public.appointments set hold_expires_at = now() - interval '1 minute' where id = $1",
      [appointmentId]
    );
    const submitLate = await sqlError(
      test.as(patient, q => q.query("select public.submit_held_appointment($1)", [appointmentId]))
    );
    expect(submitLate.message).toContain("expired");

    const expired = await test.as(patient, async q =>
      (await q.query<{ n: number }>("select public.expire_stale_holds() as n")).rows[0].n
    );
    expect(expired).toBeGreaterThanOrEqual(1);
    const state = await appointmentState(appointmentId);
    expect(state.status).toBe("expired");
    expect(state.history).toContain("expired");

    const free = await availability(patient, dermatologist.id);
    expect(free.some(item => item.starts_at.getTime() === slot.starts_at.getTime())).toBe(true);
  });

  it("cancels: held directly, submitted through the clinic, and by staff", async () => {
    const patient = await signUpPatient(test, "cancela@example.com");

    // Reserva temporária: o paciente cancela na hora.
    const heldId = await test.as(patient, async q =>
      hold(q, patient.id, dermatologist, await nextSlot(patient, dermatologist.id))
    );
    const direct = await test.as(patient, async q =>
      (await q.query<{ r: { status: string } }>(
        "select public.request_appointment_change($1, 'cancellation', 'Não poderei ir') as r",
        [heldId]
      )).rows[0].r
    );
    expect(direct.status).toBe("cancelled");

    // Enviada à clínica: vira solicitação; a aprovação cancela e encerra o pagamento.
    const submittedId = await test.as(patient, async q =>
      hold(q, patient.id, dermatologist, await nextSlot(patient, dermatologist.id))
    );
    await test.as(patient, q =>
      q.query("select public.submit_held_appointment($1)", [submittedId])
    );
    const request = await test.as(patient, async q =>
      (await q.query<{ r: { status: string; request_id: string } }>(
        "select public.request_appointment_change($1, 'cancellation', 'Mudança de planos') as r",
        [submittedId]
      )).rows[0].r
    );
    expect(request.status).toBe("pending_review");
    await test.as(receptionist, q =>
      q.query("select public.resolve_appointment_change_request($1, true, 'Ok')", [
        request.request_id,
      ])
    );
    let state = await appointmentState(submittedId);
    expect(state.status).toBe("cancelled");
    expect(state.payments).toEqual([{ method: "on_site", status: "cancelled", amount: 250 }]);

    // Cancelamento pela clínica exige motivo e só para a própria clínica.
    const staffId = await test.as(patient, async q =>
      hold(q, patient.id, dermatologist, await nextSlot(patient, dermatologist.id))
    );
    await test.as(patient, q => q.query("select public.submit_held_appointment($1)", [staffId]));
    const outside = await sqlError(
      test.as(outsideReceptionist, q =>
        q.query("select public.cancel_appointment_by_staff($1, 'Agenda cheia')", [staffId])
      )
    );
    expect(outside.code).toBe("42501");
    const result = await test.as(receptionist, async q =>
      (await q.query<{ r: { status: string; refund_required: boolean } }>(
        "select public.cancel_appointment_by_staff($1, 'Profissional indisponível') as r",
        [staffId]
      )).rows[0].r
    );
    expect(result).toEqual({ status: "cancelled", refund_required: false });
    state = await appointmentState(staffId);
    expect(state.payments[0].status).toBe("cancelled");
  });

  it("reschedules a hold only within the same modality", async () => {
    const patient = await signUpPatient(test, "remarca@example.com");
    const appointmentId = await test.as(patient, async q =>
      hold(q, patient.id, cardiologist, await nextSlot(patient, cardiologist.id))
    );

    const telehealthSlot = await nextSlot(patient, cardiologist.id, "telehealth");
    const wrongModality = await sqlError(
      test.as(patient, q =>
        q.query("select public.reschedule_held_appointment($1, 'consultation', $2, $3)", [
          appointmentId,
          telehealthSlot.starts_at,
          telehealthSlot.ends_at,
        ])
      )
    );
    expect(wrongModality.message).toContain("outside the professional schedule");

    const inPersonSlot = await nextSlot(patient, cardiologist.id);
    await test.as(patient, q =>
      q.query("select public.reschedule_held_appointment($1, 'consultation', $2, $3)", [
        appointmentId,
        inPersonSlot.starts_at,
        inPersonSlot.ends_at,
      ])
    );
    const { rows } = await test.admin.query<{ starts_at: Date }>(
      "select starts_at from public.appointments where id = $1",
      [appointmentId]
    );
    expect(rows[0].starts_at.getTime()).toBe(inPersonSlot.starts_at.getTime());
  });
});

describe("appointment visibility (RLS)", () => {
  it("shows each role only what it may see", async () => {
    const alice = await signUpPatient(test, "vis-alice@example.com", { name: "Alice Lima" });
    const bob = await signUpPatient(test, "vis-bob@example.com", { name: "Bob Costa" });
    const appointmentId = await test.as(alice, async q =>
      hold(q, alice.id, cardiologist, await nextSlot(alice, cardiologist.id))
    );
    await test.as(alice, q => q.query("select public.submit_held_appointment($1)", [appointmentId]));

    const visible = async (session: Session) =>
      test.as(session, async q =>
        (await q.query("select id from public.appointments where id = $1", [appointmentId])).rows
          .length
      );
    expect(await visible(alice)).toBe(1);
    expect(await visible(bob)).toBe(0);
    expect(await visible({ id: cardiologist.user_id })).toBe(1);
    expect(await visible({ id: dermatologist.user_id })).toBe(0);
    expect(await visible(receptionist)).toBe(1);
    expect(await visible(outsideReceptionist)).toBe(0);
    expect(await visible(null)).toBe(0);

    const summary = async (session: Session) =>
      test.as(session, async q =>
        (await q.query<{ patient_name: string; patient_phone: string | null }>(
          "select patient_name, patient_phone from public.get_appointment_patient_summaries($1)",
          [[appointmentId]]
        )).rows
      );
    expect(await summary(receptionist)).toEqual([
      { patient_name: "Alice Lima", patient_phone: "67991234567" },
    ]);
    expect(await summary({ id: cardiologist.user_id })).toEqual([
      { patient_name: "Alice Lima", patient_phone: null },
    ]);
    expect(await summary(bob)).toEqual([]);
    expect(await summary(outsideReceptionist)).toEqual([]);
  });
});
