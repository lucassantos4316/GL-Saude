import { TRPCError } from "@trpc/server";
import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { User } from "../../shared/types";
import type { Database } from "../../client/src/lib/database.types";
import { getUserProfile } from "../db";
import { createRequestSupabase } from "../supabase";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
  supabase: SupabaseClient<Database>;
  /**
   * Sessão válida no Supabase Auth, mas sem linha em public.profiles.
   * Rotas públicas continuam funcionando; rotas autenticadas recebem um
   * erro explícito em vez de um 500 genérico.
   */
  profileMissing?: boolean;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: User | null = null;
  let profileMissing = false;
  const { client: supabase, accessToken } = createRequestSupabase(opts.req);

  if (accessToken) {
    const { data, error } = await supabase.auth.getUser(accessToken);
    if (error && error.status !== 401 && error.status !== 403) {
      console.error("[Auth] Could not validate the access token:", error);
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Não foi possível validar sua sessão. Tente novamente.",
        cause: error,
      });
    }
    if (!error && data.user) {
      user = await getUserProfile(supabase, data.user.id);
      if (user) {
        user.lastSignedIn = data.user.last_sign_in_at
          ? new Date(data.user.last_sign_in_at)
          : user.lastSignedIn;
      } else {
        profileMissing = true;
        console.error(
          `[Auth] Supabase Auth user ${data.user.id} has no profile row.`
        );
      }
    }
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
    supabase,
    profileMissing,
  };
}
