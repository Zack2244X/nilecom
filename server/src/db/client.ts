import { PrismaClient } from "@prisma/client";
import { env } from "../config/env";

// Single PrismaClient per process, bound to the runbook connection string
// (connection_limit=1, SQLite single writer).
export const prisma = new PrismaClient({
  datasources: { db: { url: env.DATABASE_URL } },
  log: env.NODE_ENV === "test" ? [] : ["warn", "error"],
});

let walEnabled = false;

// WAL is persistent on the database file; enabling it once per environment is
// enough and idempotent. The migration file also carries the pragma.
export async function ensureWal(): Promise<void> {
  if (walEnabled) return;
  await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL");
  walEnabled = true;
}
