import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { createRateLimiter, securityHeaders } from "./_core/security";

function fakeResponse() {
  const headers: Record<string, string> = {};
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    setHeader: vi.fn((name: string, value: string) => {
      headers[name] = value;
    }),
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((body: unknown) => {
      res.body = body;
      return res;
    }),
  };
  return { res, headers };
}

const request = (ip: string) =>
  ({ ip, socket: { remoteAddress: ip } }) as unknown as Request;

describe("securityHeaders", () => {
  it("sets the basic hardening headers and HSTS only in production", () => {
    const dev = fakeResponse();
    const next = vi.fn();
    securityHeaders(false)(
      request("1.1.1.1"),
      dev.res as unknown as Response,
      next as NextFunction
    );
    expect(dev.headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(dev.headers["X-Frame-Options"]).toBe("DENY");
    expect(dev.headers["Strict-Transport-Security"]).toBeUndefined();
    expect(next).toHaveBeenCalled();

    const prod = fakeResponse();
    securityHeaders(true)(
      request("1.1.1.1"),
      prod.res as unknown as Response,
      vi.fn() as NextFunction
    );
    expect(prod.headers["Strict-Transport-Security"]).toContain("max-age=");
  });
});

describe("createRateLimiter", () => {
  it("blocks an IP after the limit and resets after the window", () => {
    let clock = 0;
    const limiter = createRateLimiter({
      windowMs: 1000,
      max: 2,
      now: () => clock,
    });
    const run = (ip: string) => {
      const { res } = fakeResponse();
      const next = vi.fn();
      limiter(request(ip), res as unknown as Response, next as NextFunction);
      return { status: res.statusCode, passed: next.mock.calls.length === 1 };
    };

    expect(run("10.0.0.1").passed).toBe(true);
    expect(run("10.0.0.1").passed).toBe(true);
    const blocked = run("10.0.0.1");
    expect(blocked.passed).toBe(false);
    expect(blocked.status).toBe(429);

    // Outro IP não é afetado.
    expect(run("10.0.0.2").passed).toBe(true);

    clock = 1001;
    expect(run("10.0.0.1").passed).toBe(true);
  });
});
