import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
import {
  createTestDatabase,
  makeCpf,
  signUpPatient,
  sqlError,
  type TestDatabase,
} from "./testDatabase";

let test: TestDatabase;

beforeAll(async () => {
  test = await createTestDatabase();
}, 120_000);

afterAll(async () => {
  await test?.close();
});

describe("migrations", () => {
  it("apply from scratch and load the demo catalog", async () => {
    const { rows } = await test.admin.query<{
      professionals: number;
      modalities: number;
      plans: number;
    }>(
      `select
         (select count(*)::int from public.professionals where is_demo and active) as professionals,
         (select count(*)::int from public.professional_modalities where active) as modalities,
         (select count(*)::int from public.clinic_insurance_plans where active) as plans`
    );
    expect(rows[0]).toEqual({ professionals: 5, modalities: 10, plans: 2 });
  });
});

describe("visitor (anon) access", () => {
  it("lists active professionals with public columns only", async () => {
    const rows = await test.as(null, async q =>
      (await q.query<{ display_name: string }>(
        "select display_name, specialty, consultation_price from public.professionals where active order by display_name"
      )).rows
    );
    expect(rows).toHaveLength(5);

    const error = await sqlError(
      test.as(null, q => q.query("select user_id from public.professionals"))
    );
    expect(error.code).toBe("42501");
  });

  it("reads the public catalog but no personal or scheduling data", async () => {
    await test.as(null, async q => {
      for (const table of [
        "clinics",
        "medical_specialties",
        "professional_modalities",
        "clinic_insurance_plans",
      ]) {
        const { rows } = await q.query(`select count(*)::int as n from public.${table}`);
        expect((rows[0] as { n: number }).n, table).toBeGreaterThan(0);
      }
    });

    await signUpPatient(test, "visible-patient@example.com");
    for (const table of ["appointments", "patient_profiles", "profiles", "payments"]) {
      const result = await test
        .as(null, q => q.query(`select count(*)::int as n from public.${table}`))
        .then(
          r => ({ count: (r.rows[0] as { n: number }).n }),
          (e: { code?: string }) => ({ code: e.code })
        );
      // Ou a tabela nem é legível (42501) ou o RLS não devolve linhas.
      expect(
        result.code === "42501" || result.count === 0,
        `${table}: ${JSON.stringify(result)}`
      ).toBe(true);
    }
  });

  it("cannot execute internal or booking functions", async () => {
    for (const call of [
      "select public.current_app_role()",
      "select public.expire_stale_holds()",
      "select * from public.find_patient_profiles_by_cpf('52998224725')",
      "select public.create_clinic('X', null, null, null, 'America/Sao_Paulo')",
    ]) {
      const error = await sqlError(test.as(null, q => q.query(call)));
      expect(error.code, call).toBe("42501");
    }
  });
});

describe("patient sign-up", () => {
  it("creates the profile, the self patient profile and the consent", async () => {
    const user = await signUpPatient(test, "maria@example.com", {
      name: "Maria Souza",
    });
    const self = await test.as(user, async q => {
      const profile = await q.query<{ role: string; name: string }>(
        "select role, name from public.profiles"
      );
      const patients = await q.query<{ is_self: boolean; full_name: string; cpf: string }>(
        "select is_self, full_name, cpf from public.patient_profiles"
      );
      const consent = await q.query<{ ok: boolean }>(
        "select public.has_current_account_consent() as ok"
      );
      return { profile: profile.rows, patients: patients.rows, consent: consent.rows[0].ok };
    });
    expect(self.profile).toEqual([{ role: "patient", name: "Maria Souza" }]);
    expect(self.patients).toEqual([
      { is_self: true, full_name: "Maria Souza", cpf: user.cpf },
    ]);
    expect(self.consent).toBe(true);
  });

  it("rejects invalid CPF, minors and incomplete names", async () => {
    const invalidCpf = await sqlError(
      signUpPatient(test, "cpf@example.com", { cpf: "11111111111" })
    );
    expect(invalidCpf.message).toContain("CPF");

    const minor = await sqlError(
      signUpPatient(test, "minor@example.com", { birthDate: "2015-01-01" })
    );
    expect(minor.message).toContain("18");

    const shortName = await sqlError(
      signUpPatient(test, "name@example.com", { name: "Maria" })
    );
    expect(shortName.message).toContain("full patient name");
  });

  it("keeps account-holder CPFs unique but lets a CPF be used as dependent", async () => {
    const cpf = makeCpf(424242);
    await signUpPatient(test, "holder@example.com", { cpf });

    const duplicate = await sqlError(
      signUpPatient(test, "holder-copy@example.com", { cpf })
    );
    expect(duplicate.code).toBe("23505");

    // Alguém cadastrar esse CPF como dependente não bloqueia mais nada.
    const parent = await signUpPatient(test, "parent@example.com");
    await test.as(parent, q =>
      q.query(
        `insert into public.patient_profiles
           (owner_user_id, is_self, full_name, cpf, birth_date, relationship, legal_guardian_confirmed)
         values ($1, false, 'Filho Teste', $2, '2016-03-01', 'filho', true)`,
        [parent.id, cpf]
      )
    );
  });
});

describe("dependents", () => {
  it("attests minors and requires a distinct email for adults", async () => {
    const owner = await signUpPatient(test, "owner@example.com");

    const status = await test.as(owner, async q => {
      const { rows } = await q.query<{ authorization_status: string }>(
        `insert into public.patient_profiles
           (owner_user_id, is_self, full_name, birth_date, relationship, legal_guardian_confirmed)
         values ($1, false, 'Ana Menor', '2018-07-01', 'filha', true)
         returning authorization_status`,
        [owner.id]
      );
      return rows[0].authorization_status;
    });
    expect(status).toBe("guardian_attested");

    const sameEmail = await sqlError(
      test.as(owner, q =>
        q.query(
          `insert into public.patient_profiles
             (owner_user_id, is_self, full_name, birth_date, relationship, consent_email)
           values ($1, false, 'Pai Adulto', '1960-01-01', 'pai', 'owner@example.com')`,
          [owner.id]
        )
      )
    );
    expect(sameEmail.message).toContain("own email");

    const adult = await test.as(owner, async q => {
      const { rows } = await q.query<{ id: string; authorization_status: string }>(
        `insert into public.patient_profiles
           (owner_user_id, is_self, full_name, birth_date, relationship, consent_email)
         values ($1, false, 'Pai Adulto', '1960-01-01', 'pai', 'pai@example.com')
         returning id, authorization_status`,
        [owner.id]
      );
      return rows[0];
    });
    expect(adult.authorization_status).toBe("pending");

    // Virar "menor" dispensaria a verificação do administrador.
    const downgrade = await sqlError(
      test.as(owner, q =>
        q.query(
          `update public.patient_profiles
             set birth_date = '2015-01-01', legal_guardian_confirmed = true
           where id = $1`,
          [adult.id]
        )
      )
    );
    expect(downgrade.message).toContain("cannot be changed to a minor");
  });

  it("does not let the holder deactivate their own profile", async () => {
    const owner = await signUpPatient(test, "self-deactivate@example.com");
    const error = await sqlError(
      test.as(owner, q =>
        q.query(
          "update public.patient_profiles set active = false where id = $1",
          [owner.id]
        )
      )
    );
    expect(error.code).toBe("42501");
  });

  it("isolates patient profiles between accounts", async () => {
    const alice = await signUpPatient(test, "alice@example.com", { name: "Alice Lima" });
    const bob = await signUpPatient(test, "bob@example.com", { name: "Bob Costa" });
    const seenByBob = await test.as(bob, async q =>
      (await q.query("select id from public.patient_profiles where owner_user_id = $1", [alice.id]))
        .rows
    );
    expect(seenByBob).toEqual([]);

    const updated = await test.as(bob, async q =>
      (await q.query(
        "update public.patient_profiles set full_name = 'Invadido Silva' where owner_user_id = $1 returning id",
        [alice.id]
      )).rows
    );
    expect(updated).toEqual([]);
  });
});
