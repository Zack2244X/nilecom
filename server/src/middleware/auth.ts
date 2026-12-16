import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { AppError, ErrorCode } from "../utils/errors";
import type { UserKind, UserRole } from "../constants/domain";

export interface AuthUser {
  userId: number;
  kind: UserKind;
  role: UserRole;
  name: string;
  sessionId: number;
}

declare module "express-serve-static-core" {
  interface Request {
    auth?: AuthUser;
  }
}

function extractToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  return header.slice("Bearer ".length).trim() || null;
}

// Access token lives in memory on the web client and is sent as a Bearer header.
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    next(new AppError(401, ErrorCode.Unauthenticated, "Authentication required"));
    return;
  }
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as unknown as {
      sub: number;
      kind: UserKind;
      role: UserRole;
      name: string;
      sid: number;
    };
    req.auth = { userId: payload.sub, kind: payload.kind, role: payload.role, name: payload.name, sessionId: payload.sid };
    next();
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      next(new AppError(401, ErrorCode.TokenExpired, "Access token expired"));
      return;
    }
    next(new AppError(401, ErrorCode.Unauthenticated, "Invalid access token"));
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, ErrorCode.Unauthenticated, "Authentication required"));
      return;
    }
    if (!roles.includes(req.auth.role)) {
      next(new AppError(403, ErrorCode.Forbidden, "Insufficient role"));
      return;
    }
    next();
  };
}
