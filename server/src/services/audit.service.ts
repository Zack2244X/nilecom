import { Prisma } from "@prisma/client";
import { prisma } from "../db/client";

// Audit Log (Security Hardening): every administrative and financial action and
// every security misuse event. No sensitive values (passwords, tokens) are stored.

export interface AuditEvent {
  actorType: "CUSTOMER" | "EMPLOYEE" | "SYSTEM";
  actorId?: number;
  actorLabel?: string;
  action: string;
  entityType: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  ip?: string;
  userAgent?: string;
}

const SENSITIVE_KEYS = ["password", "Password", "Password_Hash", "token", "refreshToken", "accessToken", "secret"];

function scrub(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  try {
    return JSON.stringify(value, (key, v) => (SENSITIVE_KEYS.includes(key) ? "[REDACTED]" : v));
  } catch {
    return String(value);
  }
}

export async function writeAudit(client: Prisma.TransactionClient | typeof prisma, event: AuditEvent): Promise<void> {
  await client.auditLog.create({
    data: {
      Actor_Type: event.actorType,
      Actor_ID: event.actorId,
      Actor_Label: event.actorLabel,
      Action: event.action,
      Entity_Type: event.entityType,
      Entity_ID: event.entityId,
      Before_Json: scrub(event.before),
      After_Json: scrub(event.after),
      IP: event.ip,
      User_Agent: event.userAgent,
    },
  });
}
