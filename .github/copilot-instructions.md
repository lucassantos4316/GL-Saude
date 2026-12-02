# GGL saude Repository Instructions

## Build, test, and verification

- Install dependencies with `pnpm install` (or `corepack pnpm install`); this repository uses pnpm and pins `pnpm@10.4.1`.
- Start the local application with `pnpm dev`. It runs the Express/tRPC server and Vite middleware together, starting on port 3000 or the next available port.
- Run a production build with `pnpm build`. This builds the React client into `dist/public` and bundles the Express server into `dist/index.js`.
- Start the production server with `pnpm start` after a build. Set `PORT` to override port 3000.
- Run TypeScript validation with `pnpm check`.
- Run the full Vitest suite with `pnpm test` (unit and database integration tests); `pnpm test:integration` runs only `server/integration`.
- Run one test file with `pnpm vitest run server/bookingRules.test.ts`; replace the path for another test file.
- Run tests matching a name with `pnpm vitest run -t "<test name>"`.
- Formatting is available with `pnpm format` (Prettier writes the entire repository).
- There is no ESLint script or dedicated lint script. CI (`.github/workflows/ci.yml`) runs check, tests and build.

## Setup and environment

- Copy `.env.example` to `.env`. `VITE_*` values are browser-visible; `SUPABASE_URL` and `SUPABASE_ANON_KEY` are server-side request settings and must not use the `VITE_*` prefix.
- Never put a Supabase `service_role` key in `.env`, browser code, or a `VITE_*` variable. `scripts/seed-demo-doctors.ts` reads it only from the shell environment.
- Apply migrations with the Supabase CLI on the linked project (`npx supabase db push --dry-run --linked`, then without `--dry-run`). Never edit a migration that is already applied; add a new numbered file instead.
- The current terms/privacy consent version is `draft-2026-10-28`. Update `shared/registration.ts` and a new SQL migration together when clinic-approved documents change.
- Without Supabase variables the login screen offers a demonstration mode (`client/src/pages/DemoMode.tsx`) with illustrative data only.

## Architecture

- This is a React 19 + TypeScript single-page application served by a single Express process. Vite provides the development client and Express serves `dist/public` in production.
- The browser entry point is `client/src/main.tsx`. It configures TanStack Query and a superjson-transforming tRPC HTTP batch client; `client/src/App.tsx` owns Wouter routes and application providers.
- `client/src/pages/Home.tsx` is the role-based application shell. Staff panels (agenda, patients, reports, booking on behalf of patients, team) live in `client/src/components/staff/`.
- tRPC is the client/server API boundary:
  - Procedures are declared in `server/routers.ts` (patients, doctors, operations) and `server/staffRouter.ts` (staff panels).
  - Shared procedure definitions and role middleware live in `server/_core/trpc.ts`.
  - `server/_core/context.ts` verifies Supabase bearer tokens and loads the matching `profiles` row.
  - `server/db.ts` and `server/staffDb.ts` contain the Supabase data-access functions; errors are converted with `server/databaseErrors.ts` into Portuguese `TRPCError`s.
- Supabase Auth and Postgres are the persistence layer. The browser client is in `client/src/lib/supabase.ts`; server requests create token-bound clients in `server/supabase.ts`, so RLS stays effective. The server never uses the `service_role` key.
- Database schema, triggers, RPC functions, and RLS policies are maintained in ordered files under `supabase/migrations/`. Keep TypeScript database types in `client/src/lib/database.types.ts` consistent with schema changes.
- Shared browser/server types and domain rules live under `shared/`. In particular, `shared/registration.ts` contains CPF and age rules and `shared/types.ts` contains the `AppRole` type.
- The application has six authorization roles: `patient`, `doctor`, `health_professional`, `receptionist`, `clinic_admin`, and `global_admin`. Route `/dashboard/:role` resolves through the `Home` page; UI routes are not an authorization boundary.

## Key conventions

- Protect operations in both layers: hide actions and navigation in the UI, and enforce authentication/role checks with `protectedProcedure` or `roleProcedure` plus Supabase RLS/database authorization. Database `current_app_role()` maps role names to policy categories (`health_professional` → doctor, clinic staff → operator, `global_admin` → admin); newer policies use `is_global_admin()`, `is_clinic_admin(clinic)`, `is_assigned_professional(professional)` and `can_manage_clinic_appointments(clinic)`.
- Assign roles and `clinic_id` only through trusted administrative paths (the Team panel / `assign_clinic_role`), never through a signup role selector.
- Add procedure inputs with Zod. Use `.transform()` for normalization, such as CPF digits and lowercase emails, and use `.superRefine()` for cross-field rules.
- Use snake_case names for database columns and RPC parameters. Do not expose raw role assumptions or database implementation details across tRPC procedures. Public professional data uses `PUBLIC_PROFESSIONAL_COLUMNS` (never `user_id`).
- Use Supabase RPC functions for transactional or authorization-sensitive behavior (holds, availability, submission/confirmation/cancellation/completion, consent, profile verification, staff booking, team management). Direct table access is for ordinary typed reads and profile updates.
- Appointment lifecycle: `held` (10-minute hold) → `pending_payment` (sent to the clinic) → `confirmed` → `completed`; stale holds become `expired`; staff or approved requests set `cancelled`. Payment status is never set by a browser mutation.
- Preserve clinic timezone handling (`America/Sao_Paulo` is the default), professional schedule slot duration/weekday/modality rules, RLS, and appointment history/audit events.
- Patient profile changes require adult/guardian validation and consent rules. Preserve the distinction between the account owner's `is_self` profile and dependent profiles; dependents are archived with `active = false`, not deleted.
- Browser auth uses `useAuth`/Supabase session state, and tRPC requests obtain the current access token in `main.tsx`. Preserve cache invalidation and logout cleanup patterns rather than maintaining a second auth source.
- When changing clinical, patient, booking, or role behavior, update migration SQL, `server/integration` tests and server authorization tests together.

## UI conventions

- The app uses Tailwind CSS 4, Radix primitives and shadcn/ui components under `client/src/components/ui/`. Use theme tokens (`bg-primary`, `text-primary`, `hover:bg-primary-strong`, `text-muted-foreground`, `border-border`…) defined in `client/src/index.css`, not hard-coded hex classes.
- Import application modules with `@/` and shared modules with `@shared/`.
- UI copy is Portuguese (Brazil) and the brand is written "GGL saude". Keep loading, success, error and empty states accessible; notifications use Sonner.
- `.github/agents/gestao-perfis-saude.agent.md` is a repository-specific agent for navigation and profile actions. Keep profile behavior, role scope, and navigation consistent with it.
- Vitest tests live under `server/`: unit tests mock `TrpcContext`; integration tests in `server/integration` run real SQL against PGlite with all migrations applied.
