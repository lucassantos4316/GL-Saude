import { TRPCError } from "@trpc/server";
import { describe, expect, it, vi } from "vitest";
import { toTRPCError } from "./databaseErrors";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

describe("toTRPCError", () => {
  it("translates known SQL exceptions and keeps the matching code", () => {
    const error = toTRPCError({
      code: "23P01",
      message: "The selected time is no longer available",
    });
    expect(error).toBeInstanceOf(TRPCError);
    expect(error.code).toBe("CONFLICT");
    expect(error.message).toBe(
      "O horário selecionado não está mais disponível."
    );
  });

  it("falls back to a generic message per error code", () => {
    const error = toTRPCError({
      code: "42501",
      message: "permission denied for table appointments",
    });
    expect(error.code).toBe("FORBIDDEN");
    expect(error.message).not.toContain("appointments");
  });

  it("hides unexpected database details from the client", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = toTRPCError({
      code: "XX000",
      message: 'relation "secret_table" does not exist',
    });
    expect(error.code).toBe("INTERNAL_SERVER_ERROR");
    expect(error.message).not.toContain("secret_table");
    spy.mockRestore();
  });

  it("passes TRPCError instances through unchanged", () => {
    const original = new TRPCError({ code: "NOT_FOUND", message: "x" });
    expect(toTRPCError(original)).toBe(original);
  });
});

describe("authenticated session without a profile row", () => {
  const context = {
    req: {} as TrpcContext["req"],
    res: {} as TrpcContext["res"],
    user: null,
    supabase: {} as TrpcContext["supabase"],
    profileMissing: true,
  } satisfies TrpcContext;

  it("reports a precondition error instead of an anonymous session", async () => {
    const caller = appRouter.createCaller(context);
    await expect(caller.auth.me()).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
    await expect(caller.profile.me()).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
    await expect(caller.patientProfiles.list()).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("keeps public procedures working", async () => {
    const caller = appRouter.createCaller(context);
    await expect(
      caller.system.health({ timestamp: Date.now() })
    ).resolves.toEqual({ ok: true });
  });
});
