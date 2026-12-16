import supertest from "supertest";
import { createApp } from "../src/app";

// Shared helpers for integration tests against the prepared test database.

export const app = createApp();
export const request = supertest(app);

export const ADMIN_EMAIL = "admin@niletelecom.test";
export const ADMIN_PASSWORD = "Admin@12345";
export const CUSTOMER_A_EMAIL = "cust.a@niletelecom.test";
export const CUSTOMER_B_EMAIL = "cust.b@niletelecom.test";
export const CUSTOMER_PASSWORD = "Customer@12345";

export async function loginAndGetToken(email: string, password: string): Promise<string> {
  const res = await request.post("/api/v1/auth/login").send({ Email: email, Password: password });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.accessToken as string;
}

export async function loginAdmin(): Promise<string> {
  return loginAndGetToken(ADMIN_EMAIL, ADMIN_PASSWORD);
}

export async function loginCustomerA(): Promise<string> {
  return loginAndGetToken(CUSTOMER_A_EMAIL, CUSTOMER_PASSWORD);
}

export async function loginCustomerB(): Promise<string> {
  return loginAndGetToken(CUSTOMER_B_EMAIL, CUSTOMER_PASSWORD);
}

/** Extracts just the cookie VALUE from a supertest response. */
export function cookieValue(res: { headers: Record<string, unknown> }, name: string): string {
  const raw = res.headers["set-cookie"];
  const list = Array.isArray(raw) ? (raw as string[]) : typeof raw === "string" ? [raw] : [];
  const line = list.find((c) => c.startsWith(`${name}=`));
  if (!line) throw new Error(`cookie ${name} not found`);
  return line.split(";")[0]!.split("=").slice(1).join("=");
}
