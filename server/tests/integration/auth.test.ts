import { describe, expect, it } from "vitest";
import { request, ADMIN_EMAIL, ADMIN_PASSWORD, CUSTOMER_A_EMAIL, CUSTOMER_PASSWORD, loginAdmin, loginCustomerA, cookieValue } from "../helpers";
import { prisma } from "../../src/db/client";
import { sha256Hex } from "../../src/utils/hash";

function hasCookie(res: { headers: Record<string, unknown> }, name: string): boolean {
  const raw = res.headers["set-cookie"];
  const list = Array.isArray(raw) ? (raw as string[]) : typeof raw === "string" ? [raw] : [];
  return list.some((c) => c.startsWith(`${name}=`));
}

describe("Phase 2: authentication and access control", () => {
  it("logs in the admin employee and returns an access token with hardening cookies", async () => {
    const res = await request.post("/api/v1/auth/login").send({ Email: ADMIN_EMAIL, Password: ADMIN_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeTruthy();
    expect(res.body.data.user.role).toBe("ADMIN");
    const cookies = (res.headers["set-cookie"] as string[]).join(" ");
    expect(cookies).toContain("nile_refresh=");
    expect(cookies).toContain("HttpOnly");
    expect(cookies).toContain("SameSite=Strict");
    expect(cookies).toContain("Path=/api/v1/auth");
  });

  it("logs in a customer with role CUSTOMER", async () => {
    const res = await request.post("/api/v1/auth/login").send({ Email: CUSTOMER_A_EMAIL, Password: CUSTOMER_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe("CUSTOMER");
  });

  it("rejects a wrong password with a generic 401 and does not leak which part failed", async () => {
    const res = await request.post("/api/v1/auth/login").send({ Email: ADMIN_EMAIL, Password: "wrong-password" });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
    expect(res.body.error.message).toBe("Invalid email or password");
  });

  it("rejects an unknown email with the same generic message (no enumeration)", async () => {
    const res = await request.post("/api/v1/auth/login").send({ Email: "nobody@nowhere.test", Password: "whatever123" });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe("Invalid email or password");
  });

  it("returns 422 for an invalid login body", async () => {
    const res = await request.post("/api/v1/auth/login").send({ Email: "not-an-email", Password: "" });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details).toBeTruthy();
  });

  it("serves /auth/me for both roles and rejects unauthenticated calls", async () => {
    const admin = await loginAdmin();
    const customer = await loginCustomerA();
    const meAdmin = await request.get("/api/v1/auth/me").set("Authorization", `Bearer ${admin}`);
    expect(meAdmin.status).toBe(200);
    expect(meAdmin.body.data.role).toBe("ADMIN");
    const meCustomer = await request.get("/api/v1/auth/me").set("Authorization", `Bearer ${customer}`);
    expect(meCustomer.status).toBe(200);
    expect(meCustomer.body.data.role).toBe("CUSTOMER");
    const anonymous = await request.get("/api/v1/auth/me");
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rotates the refresh token and invalidates the old one, detecting reuse by revoking the whole chain", async () => {
    const login = await request.post("/api/v1/auth/login").send({ Email: CUSTOMER_A_EMAIL, Password: CUSTOMER_PASSWORD });
    const oldRefresh = cookieValue(login, "nile_refresh");
    const csrf = cookieValue(login, "nile_csrf");

    const first = await request
      .post("/api/v1/auth/refresh")
      .set("Cookie", `nile_refresh=${oldRefresh}; nile_csrf=${csrf}`)
      .set("X-CSRF-Token", csrf);
    expect(first.status).toBe(200);
    expect(first.body.data.accessToken).toBeTruthy();

    // Reuse the consumed token: the entire chain must be revoked and audited.
    const reuse = await request
      .post("/api/v1/auth/refresh")
      .set("Cookie", `nile_refresh=${oldRefresh}; nile_csrf=${csrf}`)
      .set("X-CSRF-Token", csrf);
    expect(reuse.status).toBe(401);

    const audit = await prisma.auditLog.findFirst({ where: { Action: "AUTH_TOKEN_REUSE_DENIED" }, orderBy: { Log_ID: "desc" } });
    expect(audit).not.toBeNull();
    expect(audit?.After_Json).toContain("chainId");

    // The newest token from the rotated chain is dead too (chain revoked).
    const newRefresh = cookieValue(first, "nile_refresh");
    const third = await request
      .post("/api/v1/auth/refresh")
      .set("Cookie", `nile_refresh=${newRefresh}; nile_csrf=${csrf}`)
      .set("X-CSRF-Token", csrf);
    expect(third.status).toBe(401);
  });

  it("enforces CSRF on refresh: missing header is rejected and audited", async () => {
    const login = await request.post("/api/v1/auth/login").send({ Email: CUSTOMER_A_EMAIL, Password: CUSTOMER_PASSWORD });
    const refreshCookie = cookieValue(login, "nile_refresh");
    const res = await request.post("/api/v1/auth/refresh").set("Cookie", `nile_refresh=${refreshCookie}`);
    expect(res.status).toBe(403);
    const audit = await prisma.auditLog.findFirst({ where: { Action: "AUTH_CSRF_FAILURE" }, orderBy: { Log_ID: "desc" } });
    expect(audit).not.toBeNull();
  });

  it("revokes the session immediately on logout", async () => {
    const login = await request.post("/api/v1/auth/login").send({ Email: CUSTOMER_A_EMAIL, Password: CUSTOMER_PASSWORD });
    const refreshCookie = cookieValue(login, "nile_refresh");
    const csrf = cookieValue(login, "nile_csrf");

    const out = await request
      .post("/api/v1/auth/logout")
      .set("Cookie", `nile_refresh=${refreshCookie}; nile_csrf=${csrf}`)
      .set("X-CSRF-Token", csrf);
    expect(out.status).toBe(200);

    const after = await request
      .post("/api/v1/auth/refresh")
      .set("Cookie", `nile_refresh=${refreshCookie}; nile_csrf=${csrf}`)
      .set("X-CSRF-Token", csrf);
    expect(after.status).toBe(401);
  });

  it("caps active sessions at five and revokes the oldest one", async () => {
    const refreshes: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const res = await request.post("/api/v1/auth/login").send({ Email: ADMIN_EMAIL, Password: ADMIN_PASSWORD });
      expect(res.status).toBe(200);
      refreshes.push(cookieValue(res, "nile_refresh"));
    }
    // The oldest session was revoked by the cap: refreshing with it triggers reuse detection.
    const login = await request.post("/api/v1/auth/login").send({ Email: ADMIN_EMAIL, Password: ADMIN_PASSWORD });
    const csrf = cookieValue(login, "nile_csrf");
    const oldest = refreshes[0]!;
    const reused = await request
      .post("/api/v1/auth/refresh")
      .set("Cookie", `nile_refresh=${oldest}; nile_csrf=${csrf}`)
      .set("X-CSRF-Token", csrf);
    expect([401, 403]).toContain(reused.status);

    const capped = await prisma.auditLog.findFirst({ where: { Action: "AUTH_SESSION_CAPPED" }, orderBy: { Log_ID: "desc" } });
    expect(capped).not.toBeNull();
  });

  it("applies progressive failure delay and a temporary lock for the same account", async () => {
    const email = "lock-target@niletelecom.test";
    for (let i = 0; i < 10; i += 1) {
      const res = await request.post("/api/v1/auth/login").send({ Email: email, Password: "bad" });
      expect(res.status).toBe(401);
    }
    const locked = await request.post("/api/v1/auth/login").send({ Email: email, Password: "bad" });
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe("RATE_LIMITED");
    expect(locked.headers["retry-after"]).toBeTruthy();
    const audit = await prisma.auditLog.findFirst({ where: { Action: "AUTH_ACCOUNT_LOCKED" }, orderBy: { Log_ID: "desc" } });
    expect(audit).not.toBeNull();
  });

  it("responds with the unified error contract for unknown routes", async () => {
    const outside = await request.get("/does-not-exist");
    expect(outside.status).toBe(404);
    expect(outside.body).toEqual({ error: { code: "NOT_FOUND", message: "Resource not found" } });
    const inside = await request.get("/api/v1/does-not-exist");
    expect(inside.status).toBe(401);
    expect(inside.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("hashes refresh tokens: no raw refresh token is stored in the database", async () => {
    const login = await request.post("/api/v1/auth/login").send({ Email: ADMIN_EMAIL, Password: ADMIN_PASSWORD });
    const rawValue = cookieValue(login, "nile_refresh");
    const rows = await prisma.authSession.findMany({ select: { Refresh_Hash: true } });
    const hashes = rows.map((r) => r.Refresh_Hash);
    expect(hashes).not.toContain(rawValue);
    expect(hashes).toContain(sha256Hex(rawValue));
  });
});
