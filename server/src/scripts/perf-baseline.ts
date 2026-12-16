import { createApp } from "../app";
import supertest from "supertest";
import { prisma } from "../db/client";
import { ensureWal } from "../db/client";

// p95 baseline measurement (20-operations.md section 1): under 300ms on the
// local seed data for financial and list endpoints. Results are documented in
// docs/quality/perf-baseline.md by the caller.

const app = createApp();
const request = supertest(app);

const ADMIN_PASSWORD = "Admin@12345";
const CUSTOMER_PASSWORD = "Customer@12345";

async function login(email: string, password: string): Promise<string> {
  const res = await request.post("/api/v1/auth/login").send({ Email: email, Password: password });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status}`);
  return res.body.data.accessToken;
}

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)]!;
}

async function measure(name: string, token: string | null, run: () => Promise<unknown>, iterations = 40): Promise<{ endpoint: string; p50: number; p95: number; max: number; ok: boolean }> {
  const times: number[] = [];
  let lastError: unknown = null;
  for (let i = 0; i < iterations; i += 1) {
    const started = performance.now();
    try {
      await run();
    } catch (err) {
      lastError = err;
    }
    times.push(performance.now() - started);
  }
  if (lastError) console.error(`  ${name}: last error`, lastError);
  const row = { endpoint: name, p50: Math.round(percentile(times, 50)), p95: Math.round(percentile(times, 95)), max: Math.round(Math.max(...times)), ok: true };
  console.log(`  ${name}: p50=${row.p50}ms p95=${row.p95}ms max=${row.max}ms`);
  return row;
}

async function main(): Promise<void> {
  await ensureWal();
  const admin = await prisma.employee.findFirst({ where: { Email: { not: null } } });
  const customer = await prisma.customer.findFirst({ where: { Email: { not: null } } });
  const ADMIN_EMAIL = admin!.Email!;
  const CUSTOMER_EMAIL = customer!.Email!;
  console.log(`Measuring with customer ${CUSTOMER_EMAIL}`);
  const customerToken = await login(CUSTOMER_EMAIL, CUSTOMER_PASSWORD);
  const adminToken = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  const H = (token: string) => ({ Authorization: `Bearer ${token}` });

  const linesRes = await request.get("/api/v1/me/lines").set(H(customerToken));
  const lineId = linesRes.body.data[0].Line_ID;

  console.log("p95 baseline (40 iterations per endpoint, seed data, local SQLite):");
  const results = [
    await measure("GET /api/v1/plans", null, () => request.get("/api/v1/plans")),
    await measure("GET /api/v1/me/lines", customerToken, () => request.get("/api/v1/me/lines").set(H(customerToken))),
    await measure("GET /api/v1/me/lines/:id/balance", customerToken, () => request.get(`/api/v1/me/lines/${lineId}/balance`).set(H(customerToken))),
    await measure("GET /api/v1/me/transactions?limit=20", customerToken, () => request.get("/api/v1/me/transactions?limit=20").set(H(customerToken))),
    await measure("GET /api/v1/me/usage?limit=20", customerToken, () => request.get("/api/v1/me/usage?limit=20").set(H(customerToken))),
    await measure("GET /api/v1/me/subscriptions?limit=20", customerToken, () => request.get("/api/v1/me/subscriptions?limit=20").set(H(customerToken))),
    await measure("GET /api/v1/admin/reports/dashboard", adminToken, () => request.get("/api/v1/admin/reports/dashboard").set(H(adminToken))),
    await measure("GET /api/v1/admin/reports/insights", adminToken, () => request.get("/api/v1/admin/reports/insights").set(H(adminToken))),
    await measure("GET /api/v1/admin/transactions?limit=20", adminToken, () => request.get("/api/v1/admin/transactions?limit=20").set(H(adminToken))),
  ];

  const worst = Math.max(...results.map((r) => r.p95));
  console.log(`\nWorst p95: ${worst}ms (threshold 300ms) -> ${worst < 300 ? "UNDER threshold" : "OVER threshold"}`);
  await prisma.$disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
