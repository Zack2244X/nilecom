import { env } from "../config/env";
import { sha256Hex, randomToken, uuid } from "../utils/hash";
import { verifyPassword } from "../utils/password";
import { AppError, ErrorCode } from "../utils/errors";
import { prisma } from "../db/client";
import { runInTx } from "../db/tx";
import { writeAudit } from "./audit.service";
import jwt from "jsonwebtoken";
import type { UserKind, UserRole } from "../constants/domain";

// Authentication with the full Security Hardening lifecycle:
// Access 15 min in memory, Refresh 7 days in a scoped HttpOnly cookie with
// rotation + reuse detection, session cap 5, instant logout revocation,
// progressive failure delay and temporary lock.

export interface LoginResult {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  user: { id: number; name: string; role: UserRole; kind: UserKind };
}

export interface SessionContext {
  ip?: string;
  userAgent?: string;
}

interface Identity {
  id: number;
  kind: UserKind;
  role: UserRole;
  name: string;
  passwordHash: string;
  active: boolean;
}

// ---- Progressive delay and temporary lock (documented policy) ----
interface FailureState {
  fails: number;
  lockedUntil: number;
}
const failureMap = new Map<string, FailureState>();
const LOCK_THRESHOLD = 10; // consecutive failures within the window

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export function failureKey(email: string, ip: string | undefined): string {
  return `${email.toLowerCase()}|${ip ?? "unknown"}`;
}

export function resetFailures(email: string, ip: string | undefined): void {
  failureMap.delete(failureKey(email, ip));
}

export function getFailureState(email: string, ip: string | undefined): FailureState {
  const key = failureKey(email, ip);
  let state = failureMap.get(key);
  if (!state) {
    state = { fails: 0, lockedUntil: 0 };
    failureMap.set(key, state);
  }
  return state;
}

export async function enforceFailurePolicy(email: string, ip: string | undefined): Promise<void> {
  const state = getFailureState(email, ip);
  const nowMs = Date.now();
  if (state.lockedUntil > nowMs) {
    throw new AppError(
      429,
      ErrorCode.RateLimited,
      "Account temporarily locked, try again later",
      undefined,
      (state.lockedUntil - nowMs) / 1000
    );
  }
  if (state.fails >= 5) {
    // Progressive delay: 250ms, 500ms, 1s, 2s ... capped at 8s.
    const delay = Math.min(250 * 2 ** (state.fails - 5), 8000);
    await sleep(delay);
  }
}

export async function recordLoginFailure(email: string, ip: string | undefined, userAgent: string | undefined): Promise<void> {
  const state = getFailureState(email, ip);
  state.fails += 1;
  if (state.fails >= LOCK_THRESHOLD) {
    state.lockedUntil = Date.now() + env.LOCK_MINUTES * 60_000;
    await writeAudit(prisma, {
      actorType: "SYSTEM",
      action: "AUTH_ACCOUNT_LOCKED",
      entityType: "AuthAttempt",
      entityId: email.toLowerCase(),
      after: { fails: state.fails, lockMinutes: env.LOCK_MINUTES },
      ip,
      userAgent,
    });
  }
}

async function findIdentity(email: string): Promise<Identity | null> {
  const customer = await prisma.customer.findUnique({ where: { Email: email.toLowerCase() } });
  if (customer?.Password_Hash) {
    return {
      id: customer.Customer_ID,
      kind: "CUSTOMER",
      role: "CUSTOMER",
      name: customer.Full_Name,
      passwordHash: customer.Password_Hash,
      active: customer.Customer_Status !== "Closed",
    };
  }
  const employee = await prisma.employee.findUnique({ where: { Email: email.toLowerCase() } });
  if (employee?.Password_Hash) {
    return {
      id: employee.Employee_ID,
      kind: "EMPLOYEE",
      role: "ADMIN",
      name: employee.Full_Name,
      passwordHash: employee.Password_Hash,
      active: employee.Employee_Status === "Active",
    };
  }
  return null;
}

function signAccessToken(identity: Identity, sessionId: number): string {
  return jwt.sign({ sub: identity.id, kind: identity.kind, role: identity.role, name: identity.name, sid: sessionId }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL_SECONDS,
  });
}

export async function login(email: string, password: string, ctx: SessionContext): Promise<LoginResult> {
  await enforceFailurePolicy(email, ctx.ip);
  const identity = await findIdentity(email);
  const genericError = new AppError(401, ErrorCode.Unauthenticated, "Invalid email or password");
  if (!identity || !identity.active) {
    await recordLoginFailure(email, ctx.ip, ctx.userAgent);
    throw genericError;
  }
  const ok = await verifyPassword(identity.passwordHash, password);
  if (!ok) {
    await recordLoginFailure(email, ctx.ip, ctx.userAgent);
    throw genericError;
  }
  resetFailures(email, ctx.ip);

  const { refreshToken, sessionId } = await runInTx(async (tx) => {
    await enforceSessionCap(tx, identity.id);
    const refresh = randomToken(48);
    const session = await tx.authSession.create({
      data: {
        User_ID: identity.id,
        User_Kind: identity.kind,
        Chain_ID: uuid(),
        Refresh_Hash: sha256Hex(refresh),
        User_Agent: ctx.userAgent,
        IP: ctx.ip,
        Expires_At: new Date(Date.now() + env.REFRESH_TTL_DAYS * 86_400_000),
        Last_Used_At: new Date(),
      },
    });
    await writeAudit(tx, {
      actorType: identity.kind,
      actorId: identity.id,
      actorLabel: identity.name,
      action: "AUTH_LOGIN",
      entityType: identity.kind === "CUSTOMER" ? "CUSTOMERS" : "EMPLOYEES",
      entityId: String(identity.id),
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    });
    return { refreshToken: refresh, sessionId: session.Session_ID };
  });

  return {
    accessToken: signAccessToken(identity, sessionId),
    expiresIn: env.JWT_ACCESS_TTL_SECONDS,
    refreshToken,
    user: { id: identity.id, name: identity.name, role: identity.role, kind: identity.kind },
  };
}

// Cap of 5 active sessions: the oldest one is revoked with an audit event.
async function enforceSessionCap(tx: Parameters<Parameters<typeof runInTx>[0]>[0], userId: number): Promise<void> {
  const active = await tx.authSession.findMany({
    where: { User_ID: userId, Revoked_At: null, Expires_At: { gt: new Date() } },
    orderBy: { Created_At: "asc" },
  });
  if (active.length < env.MAX_ACTIVE_SESSIONS) return;
  const toRevoke = active.slice(0, active.length - env.MAX_ACTIVE_SESSIONS + 1);
  for (const session of toRevoke) {
    await tx.authSession.update({ where: { Session_ID: session.Session_ID }, data: { Revoked_At: new Date() } });
  }
  await writeAudit(tx, {
    actorType: "SYSTEM",
    action: "AUTH_SESSION_CAPPED",
    entityType: "Auth_Sessions",
    entityId: String(userId),
    before: { revokedSessionIds: toRevoke.map((s) => s.Session_ID) },
    after: { cap: env.MAX_ACTIVE_SESSIONS },
  });
}

export interface RefreshResult {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  user: { id: number; name: string; role: UserRole; kind: UserKind };
}

export async function refresh(oldRefreshToken: string, ctx: SessionContext): Promise<RefreshResult> {
  const hash = sha256Hex(oldRefreshToken);
  const session = await prisma.authSession.findUnique({ where: { Refresh_Hash: hash } });

  if (!session || session.Expires_At.getTime() <= Date.now()) {
    if (session) {
      await runInTx(async (tx) => {
        await tx.authSession.update({ where: { Session_ID: session.Session_ID }, data: { Revoked_At: new Date() } });
      });
    }
    throw new AppError(401, ErrorCode.Unauthenticated, "Invalid or expired session");
  }

  if (session.Revoked_At !== null) {
    // Reuse of a consumed refresh token: revoke the entire chain and audit it.
    await runInTx(async (tx) => {
      await tx.authSession.updateMany({
        where: { Chain_ID: session.Chain_ID, Revoked_At: null },
        data: { Revoked_At: new Date() },
      });
      await writeAudit(tx, {
        actorType: "SYSTEM",
        action: "AUTH_TOKEN_REUSE_DENIED",
        entityType: "Auth_Sessions",
        entityId: String(session.Session_ID),
        after: { chainId: session.Chain_ID, userId: session.User_ID },
        ip: ctx.ip,
        userAgent: ctx.userAgent,
      });
    });
    throw new AppError(401, ErrorCode.Unauthenticated, "Session chain revoked due to token reuse");
  }

  let identityName = "";
  if (session.User_Kind === "CUSTOMER") {
    const customer = await prisma.customer.findUnique({ where: { Customer_ID: session.User_ID } });
    if (!customer || customer.Customer_Status === "Closed") {
      throw new AppError(401, ErrorCode.Unauthenticated, "Invalid or expired session");
    }
    identityName = customer.Full_Name;
  } else {
    const employee = await prisma.employee.findUnique({ where: { Employee_ID: session.User_ID } });
    if (!employee) {
      throw new AppError(401, ErrorCode.Unauthenticated, "Invalid or expired session");
    }
    identityName = employee.Full_Name;
  }
  const resolved: Identity = {
    id: session.User_ID,
    kind: session.User_Kind as UserKind,
    role: session.User_Kind === "EMPLOYEE" ? "ADMIN" : "CUSTOMER",
    name: identityName,
    passwordHash: "",
    active: true,
  };

  const newRefresh = randomToken(48);
  const { accessToken, sessionId } = await runInTx(async (tx) => {
    const replacement = await tx.authSession.create({
      data: {
        User_ID: session.User_ID,
        User_Kind: session.User_Kind,
        Chain_ID: session.Chain_ID,
        Refresh_Hash: sha256Hex(newRefresh),
        User_Agent: ctx.userAgent,
        IP: ctx.ip,
        Expires_At: new Date(Math.min(session.Expires_At.getTime(), Date.now() + env.REFRESH_TTL_DAYS * 86_400_000)),
        Last_Used_At: new Date(),
      },
    });
    await tx.authSession.update({
      where: { Session_ID: session.Session_ID },
      data: { Revoked_At: new Date(), Replaced_By: replacement.Session_ID },
    });
    return { accessToken: signAccessToken(resolved, replacement.Session_ID), sessionId: replacement.Session_ID };
  });

  return {
    accessToken,
    expiresIn: env.JWT_ACCESS_TTL_SECONDS,
    refreshToken: newRefresh,
    user: { id: resolved.id, name: resolved.name, role: resolved.role, kind: resolved.kind },
  };
}

export async function logout(refreshToken: string, ctx: SessionContext, userId?: number, kind?: UserKind): Promise<void> {
  const hash = sha256Hex(refreshToken);
  const session = await prisma.authSession.findUnique({ where: { Refresh_Hash: hash } });
  if (!session || session.Revoked_At !== null) return;
  await runInTx(async (tx) => {
    await tx.authSession.update({ where: { Session_ID: session.Session_ID }, data: { Revoked_At: new Date() } });
    await writeAudit(tx, {
      actorType: kind ?? "SYSTEM",
      actorId: userId,
      action: "AUTH_LOGOUT",
      entityType: "Auth_Sessions",
      entityId: String(session.Session_ID),
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    });
  });
}
