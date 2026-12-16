import { describe, expect, it } from "vitest";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { prisma, ensureWal } from "../../src/db/client";
import { runInTx, TX_TIMEOUT_MS, TX_MAX_WAIT_MS } from "../../src/db/tx";
import { env } from "../../src/config/env";

describe("Phase 0: environment and database configuration", () => {
  it("node -v major version matches .nvmrc", () => {
    const nvmrc = readFileSync(resolve(__dirname, "../../../.nvmrc"), "utf8").trim();
    const nodeMajor = process.versions.node.split(".")[0];
    expect(nodeMajor).toBe(nvmrc);
  });

  it("DATABASE_URL carries the runbook single-writer setting", () => {
    expect(env.DATABASE_URL).toContain("connection_limit=1");
    expect(env.DATABASE_URL).toContain("test.db");
  });

  it("WAL journal mode is enabled on the database file", async () => {
    await ensureWal();
    const mode = (await prisma.$queryRawUnsafe("PRAGMA journal_mode")) as Array<{ journal_mode: string }>;
    expect(mode[0]?.journal_mode?.toLowerCase()).toBe("wal");
  });

  it("transaction helper uses the unified runbook timeouts", () => {
    expect(TX_TIMEOUT_MS).toBe(10_000);
    expect(TX_MAX_WAIT_MS).toBe(5_000);
  });

  it("runInTx executes and returns data", async () => {
    const result = await runInTx(async (tx) => {
      const branches = await tx.BRANCHES.count();
      return branches;
    });
    expect(result).toBeGreaterThan(0);
  });

  it("foreign key enforcement fails an insert violating a reference", async () => {
    await expect(
      prisma.$executeRawUnsafe(
        "INSERT INTO USAGE_RECORDS (Line_ID, Service_Type_ID, Usage_Event_Ref, Usage_Datetime, Consumed_Units) VALUES (999999, 999999, 'FK-CONFIG-TEST', '2026-01-01T00:00:00.000Z', 100)"
      )
    ).rejects.toThrow();
  });

  it("CHECK constraints reject invalid enum values at the database level", async () => {
    await expect(
      prisma.$executeRawUnsafe(
        "INSERT INTO CUSTOMERS (National_ID, Full_Name, Date_Of_Birth, City, Governorate, Customer_Status, Registration_Date) VALUES ('CK-CONFIG-TEST', 'X', '1990-01-01T00:00:00.000Z', 'C', 'G', 'Bogus', '2026-01-01T00:00:00.000Z')"
      )
    ).rejects.toThrow();
  });

  it("all 21 tables exist", async () => {
    const tables = (await prisma.$queryRawUnsafe(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_prisma%'"
    )) as Array<{ name: string }>;
    expect(tables.length).toBe(21);
    const required = [
      "CUSTOMERS",
      "CUSTOMER_CONTACT_NUMBERS",
      "BRANCHES",
      "EMPLOYEES",
      "MOBILE_LINES",
      "PHONE_NUMBERS",
      "SIM_CARDS",
      "NUMBER_ASSIGNMENTS",
      "SIM_ASSIGNMENTS",
      "SERVICE_TYPES",
      "PLANS",
      "PLAN_ALLOWANCES",
      "TRANSACTIONS",
      "SUBSCRIPTIONS",
      "USAGE_RECORDS",
      "USAGE_CHARGES",
      "SUPPORT_TICKETS",
      "TICKET_UPDATES",
      "Audit_Logs",
      "Idempotency_Keys",
      "Auth_Sessions",
    ];
    const names = tables.map((t) => t.name);
    for (const table of required) expect(names).toContain(table);
  });

  it("node version command output matches the running runtime", () => {
    const out = execSync("node -v", { encoding: "utf8" }).trim();
    expect(out).toBe(`v${process.versions.node}`);
  });
});
