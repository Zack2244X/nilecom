import rateLimit from "express-rate-limit";
import { env } from "../config/env";

// Rate limit on login paths (Security Hardening): before the progressive delay
// and temporary lock, per IP. 429 responses carry Retry-After automatically.

export const loginLimiter = rateLimit({
  windowMs: env.LOGIN_WINDOW_MINUTES * 60_000,
  limit: env.LOGIN_MAX_ATTEMPTS * 3,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many login attempts, try again later" } },
});

// General API limiter: generous, protects against abuse (env-tunable for
// test environments; the login path keeps its own stricter policy).
export const apiLimiter = rateLimit({
  windowMs: env.API_RATE_LIMIT_WINDOW_MINUTES * 60_000,
  limit: env.API_RATE_LIMIT_MAX,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many requests, slow down" } },
});
