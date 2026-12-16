import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { resolve } from "node:path";

const testUrl = "file:./test.db?connection_limit=1";

// Prepares the independent test database (runbook: never touches dev.db).
export default function globalSetup(): void {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL = testUrl;
  process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET ?? "vitest-only-access-secret-000000000001";

  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    rmSync(resolve(__dirname, `../../prisma/test.db${suffix}`), { force: true });
  }

  execSync("node scripts/run-prisma.mjs migrate deploy", { stdio: "inherit", env: { ...process.env, PRISMA_DATABASE_URL: testUrl }, cwd: resolve(__dirname, "../..") });
  execSync("npx tsx prisma/seed-test.ts", { stdio: "inherit", env: process.env, cwd: resolve(__dirname, "../..") });
}
