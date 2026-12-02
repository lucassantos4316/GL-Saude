import type { Database } from "./database.types";

export type Tables<Name extends keyof Database["public"]["Tables"]> =
  Database["public"]["Tables"][Name]["Row"];

/** Profissional como exposto publicamente (sem user_id, o id da conta no Auth). */
export type PublicProfessional = Omit<Tables<"professionals">, "user_id">;
