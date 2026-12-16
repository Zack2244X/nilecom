import { NextFunction, Request, Response } from "express";
import { AppError, ErrorCode } from "../utils/errors";
import { env } from "../config/env";
import { prisma } from "../db/client";
import { sha256Hex } from "../utils/hash";

// CSRF protection for the cookie-authenticated endpoints (refresh and logout):
// double-submit token + Origin check. The CSRF token is a random value stored in
// a readable cookie and echoed in the X-CSRF-Token header.

export const CSRF_COOKIE = "nile_csrf";
export const CSRF_HEADER = "x-csrf-token";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function verifyOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // same-origin / non-browser clients send no Origin
  try {
    const parsed = new URL(origin);
    const webOrigin = new URL(env.WEB_ORIGIN);
    if (parsed.origin === webOrigin.origin) return true;
    // The API's own host is allowed (same-origin browser calls and previews).
    const host = req.headers.host;
    if (host && `${parsed.protocol}//${host}` === origin) return true;
    return false;
  } catch {
    return false;
  }
}

export function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
  if (!verifyOrigin(req)) {
    prisma.auditLog
      .create({
        data: {
          Actor_Type: "SYSTEM",
          Action: "AUTH_CSRF_FAILURE",
          Entity_Type: "Request",
          Entity_ID: req.originalUrl,
          IP: req.ip,
          User_Agent: req.headers["user-agent"],
          After_Json: JSON.stringify({ reason: "ORIGIN_MISMATCH", origin: req.headers.origin ?? null }),
        },
      })
      .then(() => next(new AppError(403, ErrorCode.Forbidden, "Origin not allowed")))
      .catch(() => next(new AppError(403, ErrorCode.Forbidden, "Origin not allowed")));
    return;
  }
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }
  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.headers[CSRF_HEADER];
  if (typeof cookieToken === "string" && typeof headerToken === "string" && cookieToken.length > 0 && cookieToken === headerToken) {
    next();
    return;
  }
  prisma.auditLog
    .create({
      data: {
        Actor_Type: "SYSTEM",
        Action: "AUTH_CSRF_FAILURE",
        Entity_Type: "Request",
        Entity_ID: req.originalUrl,
        IP: req.ip,
        User_Agent: req.headers["user-agent"],
        After_Json: JSON.stringify({ reason: "TOKEN_MISMATCH" }),
      },
    })
    .then(() => next(new AppError(403, ErrorCode.Forbidden, "CSRF token missing or invalid")))
    .catch(() => next(new AppError(403, ErrorCode.Forbidden, "CSRF token missing or invalid")));
}

export function issueCsrfToken(): string {
  return sha256Hex(`${Date.now()}-${Math.random()}`).slice(0, 32);
}
