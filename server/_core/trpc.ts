import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from '@shared/const';
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { AppRole } from "../../shared/types";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
});

export const router = t.router;
export const publicProcedure = t.procedure;

export const PROFILE_MISSING_ERR_MSG =
  "Sua conta está autenticada, mas o perfil do aplicativo não foi encontrado. Entre em contato com o suporte.";

export function assertProfileExists(ctx: TrpcContext) {
  if (ctx.profileMissing) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: PROFILE_MISSING_ERR_MSG,
    });
  }
}

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;

  assertProfileExists(ctx);
  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }

  return next({
    ctx: {
      ...ctx,
      user: ctx.user,
    },
  });
});

export const protectedProcedure = t.procedure.use(requireUser);

export const roleProcedure = (...roles: AppRole[]) => t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;
    assertProfileExists(ctx);
    if (!ctx.user) {
      throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
    }
    if (!roles.includes(ctx.user.role)) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Seu perfil não tem permissão para esta operação." });
    }
    return next({ ctx: { ...ctx, user: ctx.user } });
  }),
);

export const adminProcedure = t.procedure.use(
  t.middleware(async opts => {
    const { ctx, next } = opts;

    if (!ctx.user || ctx.user.role !== "global_admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }

    return next({
      ctx: {
        ...ctx,
        user: ctx.user,
      },
    });
  }),
);
