import type { NextFunction, Request, Response } from "express";

/**
 * Cabeçalhos de segurança básicos (equivalente mínimo ao helmet, sem
 * dependência nova). CSP fica de fora por ora: o Vite em desenvolvimento e as
 * fontes do Google exigiriam uma política ajustada com cuidado.
 */
export function securityHeaders(isProduction: boolean) {
  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=(), payment=()"
    );
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    if (isProduction) {
      res.setHeader(
        "Strict-Transport-Security",
        "max-age=31536000; includeSubDomains"
      );
    }
    next();
  };
}

type RateLimitOptions = {
  windowMs: number;
  max: number;
  now?: () => number;
};

/**
 * Limite de requisições por IP em janela fixa, em memória. Serve para uma
 * única instância do servidor; com várias instâncias, use um armazenamento
 * compartilhado (ex.: Redis) ou o limite do proxy/CDN.
 */
export function createRateLimiter({
  windowMs,
  max,
  now = Date.now,
}: RateLimitOptions) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  let lastSweep = now();

  return (req: Request, res: Response, next: NextFunction) => {
    const current = now();
    if (current - lastSweep > windowMs) {
      hits.forEach((entry, key) => {
        if (entry.resetAt <= current) hits.delete(key);
      });
      lastSweep = current;
    }

    const key = req.ip ?? req.socket.remoteAddress ?? "unknown";
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= current) {
      entry = { count: 0, resetAt: current + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;

    const remaining = Math.max(0, max - entry.count);
    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(remaining));
    res.setHeader(
      "RateLimit-Reset",
      String(Math.ceil((entry.resetAt - current) / 1000))
    );

    if (entry.count > max) {
      res.setHeader(
        "Retry-After",
        String(Math.ceil((entry.resetAt - current) / 1000))
      );
      res.status(429).json({
        error: "Muitas requisições. Aguarde um instante e tente novamente.",
      });
      return;
    }
    next();
  };
}
