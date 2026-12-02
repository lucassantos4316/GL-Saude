/**
 * Banco Postgres real (PGlite, em memória) com uma camada mínima que imita o
 * Supabase, para testar RLS e funções SQL sem Docker:
 *  - papéis anon/authenticated/service_role e os privilégios padrão do
 *    Supabase no esquema public (tudo concedido; o RLS é quem restringe);
 *  - esquema auth com auth.users e auth.uid() lendo a "sessão" do teste;
 *  - pgcrypto no esquema extensions.
 * Em seguida aplica todas as migrations de supabase/migrations, em ordem.
 *
 * Não cobre o PostgREST nem o GoTrue (HTTP e e-mails); cobre o que está no banco.
 */
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const MIGRATIONS_DIR = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "supabase",
  "migrations"
);

const SUPABASE_BOOTSTRAP = `
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on sequences to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;

create table auth.users (
  instance_id uuid,
  id uuid primary key,
  aud varchar(255),
  role varchar(255),
  email varchar(255),
  encrypted_password varchar(255),
  email_confirmed_at timestamptz,
  invited_at timestamptz,
  confirmation_token varchar(255),
  confirmation_sent_at timestamptz,
  recovery_token varchar(255),
  recovery_sent_at timestamptz,
  email_change_token_new varchar(255),
  email_change varchar(255),
  email_change_sent_at timestamptz,
  last_sign_in_at timestamptz,
  raw_app_meta_data jsonb,
  raw_user_meta_data jsonb,
  is_super_admin boolean,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  phone text,
  phone_confirmed_at timestamptz,
  deleted_at timestamptz,
  is_sso_user boolean not null default false,
  is_anonymous boolean not null default false
);

-- Igual ao Supabase: o id do usuário vem das claims do JWT da requisição.
create function auth.uid() returns uuid
language sql stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant execute on function auth.uid() to anon, authenticated, service_role;
`;

export type Session = { id: string } | null;
export type Query = Pick<Transaction, "query" | "exec">;

export type TestDatabase = {
  db: PGlite;
  /** Executa como o usuário (papel authenticated) ou como visitante (null). */
  as<T>(session: Session, fn: (q: Query) => Promise<T>): Promise<T>;
  /** Executa como superusuário (equivale ao painel/SQL editor do Supabase). */
  admin: PGlite;
  close(): Promise<void>;
};

export async function createTestDatabase(): Promise<TestDatabase> {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE_BOOTSTRAP);

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter(file => file.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf-8");
    try {
      await db.exec(sql);
    } catch (error) {
      throw new Error(
        `Migration ${file} failed: ${(error as Error).message}`,
        { cause: error }
      );
    }
  }

  return {
    db,
    admin: db,
    as: (session, fn) =>
      db.transaction(async tx => {
        await tx.exec(`set local role ${session ? "authenticated" : "anon"}`);
        await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [
          session?.id ?? "",
        ]);
        return fn(tx);
      }),
    close: () => db.close(),
  };
}

/** Gera um CPF válido a partir de 9 dígitos base. */
export function makeCpf(seed: number) {
  const base = String(100000000 + (seed % 800000000)).slice(0, 9).split("").map(Number);
  const digit = (numbers: number[]) => {
    const sum = numbers.reduce(
      (total, value, index) => total + value * (numbers.length + 1 - index),
      0
    );
    const remainder = (sum * 10) % 11;
    return remainder === 10 ? 0 : remainder;
  };
  const first = digit(base);
  const second = digit([...base, first]);
  return [...base, first, second].join("");
}

let cpfSeed = 1;

export type SignupOptions = {
  name?: string;
  birthDate?: string;
  cpf?: string;
  phone?: string;
  accountPurpose?: "self" | "minor" | "adult";
  initialDependent?: Record<string, unknown>;
};

/**
 * Cadastra um usuário como o GoTrue faria (insert em auth.users com os
 * metadados do formulário de cadastro), disparando os gatilhos reais.
 */
export async function signUpPatient(
  test: TestDatabase,
  email: string,
  options: SignupOptions = {}
) {
  const id = randomUUID();
  const metadata = {
    name: options.name ?? "Paciente Teste",
    cpf: options.cpf ?? makeCpf(cpfSeed++ * 7919),
    birth_date: options.birthDate ?? "1990-05-10",
    phone: options.phone ?? "67991234567",
    sex: "unspecified",
    account_purpose: options.accountPurpose ?? "self",
    terms_accepted: "true",
    privacy_accepted: "true",
    terms_version: "draft-2026-10-28",
    privacy_version: "draft-2026-10-28",
    address: {
      postal_code: "79000000",
      street: "Rua de Teste",
      number: "100",
      district: "Centro",
      city: "Campo Grande",
      state: "MS",
    },
    ...(options.initialDependent
      ? { initial_dependent: options.initialDependent }
      : {}),
  };
  await test.admin.query(
    `insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, email_confirmed_at)
     values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2,
             '{"provider":"email"}'::jsonb, $3::jsonb, now())`,
    [id, email, JSON.stringify(metadata)]
  );
  return { id, email, cpf: metadata.cpf };
}

/** Cria uma conta e define papel/clínica diretamente (como no painel). */
export async function createStaff(
  test: TestDatabase,
  email: string,
  role: string,
  clinicId: string | null
) {
  const user = await signUpPatient(test, email, { name: `Equipe ${role}` });
  await test.admin.query(
    "update public.profiles set role = $1, clinic_id = $2 where id = $3",
    [role, clinicId, user.id]
  );
  return user;
}

/** Captura o erro SQL de uma operação (código e mensagem). */
export async function sqlError(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    const { code, message } = error as { code?: string; message: string };
    return { code, message };
  }
  throw new Error("Expected the SQL statement to fail, but it succeeded.");
}
