# GGL saude Repository Instructions

## Build, test, and lint

- Install dependencies with `pnpm install`; this repository uses pnpm and pins `pnpm@10.4.1`.
- Start the local application with `pnpm dev`. It runs the Express/tRPC server and Vite middleware together, starting on port 3000 or the next available port.
- Run a production build with `pnpm build`. This builds the React client into `dist/public` and bundles the Express server into `dist/index.js`.
- Start the production server with `pnpm start` after a build. Set `PORT` to override port 3000.
- Run TypeScript validation with `pnpm check`.
- Run the full Vitest suite with `pnpm test`.
- Run one test file with `pnpm vitest run server/bookingRules.test.ts`; replace the path for another test file.
- Run tests matching a name with `pnpm vitest run -t "expires a temporary slot hold"`.
- Formatting is available with `pnpm format`.
- There is no ESLint script or dedicated lint script.

Copy `.env.example` to `.env` when local Supabase or public legal/support URLs are needed. `VITE_*` values are browser-visible; `SUPABASE_URL` and `SUPABASE_ANON_KEY` are server-side request settings and must not use the `VITE_*` prefix.

## Architecture

- This is a React 19 + TypeScript single-page application served by a single Express process. Vite provides the development client and Express serves `dist/public` in production.
- The browser entry point is `client/src/main.tsx`. It configures TanStack Query and a superjson-transforming tRPC HTTP batch client; `client/src/App.tsx` owns Wouter routes and application providers.
- tRPC is the client/server API boundary:
  - Procedures are declared in `server/routers.ts`.
  - Shared procedure definitions and role middleware live in `server/_core/trpc.ts`.
  - `server/_core/context.ts` verifies Supabase bearer tokens and loads the matching `profiles` row.
  - `server/db.ts` contains the Supabase/Postgres data-access functions used by procedures.
- Supabase Auth and Postgres are the persistence layer. The browser client is in `client/src/lib/supabase.ts`; server requests create token-bound clients in `server/supabase.ts`.
- Database schema, triggers, RPC functions, and RLS policies are maintained in ordered files under `supabase/migrations/`. Keep TypeScript database types in `client/src/lib/database.types.ts` consistent with schema changes.
- Shared browser/server types and domain rules live under `shared/`. In particular, `shared/registration.ts` contains CPF and age rules and `shared/bookingRules.ts` contains booking hold/payment rules.
- The application has six authorization roles: `patient`, `doctor`, `health_professional`, `receptionist`, `clinic_admin`, and `global_admin`. Route `/dashboard/:role` resolves through the `Home` page and role-specific components under `client/src/components`; UI routes are not an authorization boundary.

## Key conventions

- Protect operations in both layers: hide actions and navigation in the UI, and enforce authentication/role checks with `protectedProcedure` or `roleProcedure` plus Supabase RLS/database authorization. Database `current_app_role()` intentionally maps the new role names to the existing policy categories (`health_professional` → doctor, clinic staff → operator, `global_admin` → admin) so the existing RPC/RLS rules remain scoped correctly.
- Add procedure inputs with Zod in `server/routers.ts`. Use `.transform()` for normalization, such as CPF digits and lowercase emails, and use `.superRefine()` for cross-field rules.
- Keep role names exactly `patient`, `doctor`, `health_professional`, `receptionist`, `clinic_admin`, and `global_admin`. The shared `User` role type is in `shared/types.ts`; role-specific permissions should not be inferred only from route parameters or client state. The migration maps former `operator` accounts to `receptionist` and former `admin` accounts to `global_admin`.
- Use snake_case names for database columns and RPC parameters. Map database rows to camelCase application values inside `server/db.ts`; do not expose raw role assumptions or database implementation details across tRPC procedures.
- Use the existing Supabase RPC functions for operations with transactional or authorization-sensitive behavior (for example holds, availability, consent, profile verification, and appointment-change resolution). Direct table access in `server/db.ts` is used for ordinary typed reads and profile updates.
- Keep appointment hold behavior consistent with the domain rules: holds expire after ten minutes, and an appointment is finalized only after confirmed payment.
- Supabase and database migrations must preserve clinic timezone handling (`America/Sao_Paulo` is the default), professional schedule slot duration/weekday rules, RLS, and appointment history/audit events.
- Patient profile changes require adult/guardian validation and consent rules. Preserve the distinction between the account owner's `is_self` profile and dependent profiles, and do not replace server/database authorization with UI-only checks.
- Browser auth uses `useAuth`/Supabase session state, and tRPC requests obtain the current access token in `main.tsx`. After auth changes, preserve cache invalidation and logout cleanup patterns rather than maintaining a second auth source.
- Wouter is used for routing and `@/` aliases point to `client/src`; `@shared/*` aliases point to `shared`. Keep page composition and route handling in the existing React structure.
- UI copy is Portuguese (Brazil). Reuse existing role labels and components from `client/src/components`, especially profile navigation, booking, appointment management, and authorization review components.
- Vitest tests live next to the server/shared code they cover, commonly under `server/*.test.ts`. Mock tRPC context objects with `TrpcContext` types and test caller behavior or pure shared rules directly.
