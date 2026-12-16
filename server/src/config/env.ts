import { z } from "zod";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

// Minimal .env loader. Priority:
// - NODE_ENV always comes from the inherited environment (test runners set it).
// - DATABASE_URL: in test mode the test database wins; otherwise the project
//   .env value wins over any inherited override (keeps the runbook path).
// - Every other key: the .env file is project-authoritative, inherited env fills gaps.
const envFile = resolve(process.cwd(), ".env");
const fileEnv: Record<string, string> = {};
if (existsSync(envFile)) {
  const raw = readFileSync(envFile, "utf8");
  for (const line of raw.split("\n")) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    const key = match[1] as string;
    let value = match[2] as string;
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    fileEnv[key] = value;
  }
}

const isTest = (process.env.NODE_ENV ?? "") === "test";

// Prisma CLI resolves relative SQLite paths against the schema directory, while
// a runtime datasource override resolves them against the process CWD. To make
// both land on the same runbook file, relative file paths are normalized here
// to absolute paths anchored at server/prisma.
function normalizeDatabaseUrl(url: string | undefined): string | undefined {
  if (!url) return url;
  const match = /^file:(\.{1,2}\/)+(.+)$/.exec(url);
  if (!match) return url;
  const fileName = match[2] as string;
  const query = fileName.indexOf("?");
  const base = query >= 0 ? fileName.slice(0, query) : fileName;
  const suffix = query >= 0 ? fileName.slice(query) : "";
  const prismaDir = resolve(process.cwd(), "prisma");
  return `file:${resolve(prismaDir, base)}${suffix}`;
}

const values: Record<string, string | undefined> = { ...process.env };
for (const [key, value] of Object.entries(fileEnv)) {
  if (key === "NODE_ENV") continue;
  if (key === "DATABASE_URL") continue;
  if (key === "PORT") continue; // inherited environment wins (deployment/preview)
  values[key] = value;
}
values.PORT = process.env.PORT ?? fileEnv.PORT;
values.DATABASE_URL = normalizeDatabaseUrl(
  isTest ? fileEnv.TEST_DATABASE_URL ?? process.env.DATABASE_URL : fileEnv.DATABASE_URL ?? process.env.DATABASE_URL
);
values.NODE_ENV = process.env.NODE_ENV ?? fileEnv.NODE_ENV;

// The Prisma engine reads process.env.DATABASE_URL directly (datasource
// overrides are unreliable across engine versions): publish the resolved
// runbook URL back into the environment before anything instantiates a client.
process.env.DATABASE_URL = values.DATABASE_URL;

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  TEST_DATABASE_URL: z.string().default("file:./prisma/test.db?connection_limit=1"),
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  WEB_ORIGIN: z.string().min(1).default("http://localhost:5173"),
  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(7),
  MAX_ACTIVE_SESSIONS: z.coerce.number().int().positive().default(5),
  COOKIE_SECURE: z.enum(["true", "false"]).transform((v) => v === "true").default("false"),
  LOGIN_WINDOW_MINUTES: z.coerce.number().int().positive().default(10),
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().positive().default(10),
  LOCK_MINUTES: z.coerce.number().int().positive().default(5),
  NILEPAY_MODE: z.literal("sandbox").default("sandbox"),
  PAYMENT_WINDOW_MINUTES: z.coerce.number().int().positive().default(15),
  API_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  API_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().positive().default(1),
});

const parsed = envSchema.safeParse(values);
if (!parsed.success) {
  const missing = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
  throw new Error(`Invalid environment configuration (${missing}). Copy .env.example to .env first.`);
}

export const env = parsed.data;
