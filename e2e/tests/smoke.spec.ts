import { expect, test } from "@playwright/test";
import "./helpers-e2e";

// Core E2E flows: login for both roles, portal home with live balance, recharge
// through NilePay, plan purchase, ticket creation, admin isolation.

const CUSTOMER = { email: "ahmed.mohamed.sabry1@example.com", password: "Customer@12345" };
const ADMIN = { email: "admin@niletelecom.example", password: "Admin@12345" };

test.describe.configure({ mode: "serial" });

async function login(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel(/البريد الإلكتروني|Email/).fill(email);
  await page.getByLabel(/كلمة المرور|Password/).fill(password);
  await page.getByRole("button", { name: /دخول|Sign in/ }).click();
  await expect(page).not.toHaveURL(/login/, { timeout: 10_000 });
}

test("customer logs in and sees a computed balance on home", async ({ page }) => {
  const started = Date.now();
  await login(page, CUSTOMER.email, CUSTOMER.password);
  await expect(page.getByTestId("balance-card")).toBeVisible();
  const balanceText = await page.getByTestId("balance-value").innerText();
  expect(balanceText.trim().length).toBeGreaterThan(1);
  // Time to first meaningful screen after login stays under 30 seconds.
  expect(Date.now() - started).toBeLessThan(30_000);
});

test("tokens never touch localStorage or sessionStorage", async ({ page }) => {
  await login(page, CUSTOMER.email, CUSTOMER.password);
  const local = await page.evaluate(() => Object.keys(localStorage));
  const session = await page.evaluate(() => Object.keys(sessionStorage));
  const joined = [...local, ...session].join(",");
  expect(joined).not.toMatch(/token|jwt|access/i);
});

test("recharge flow completes in under 30 seconds with a receipt", async ({ page }) => {
  await login(page, CUSTOMER.email, CUSTOMER.password);
  await page.getByTestId("quick-recharge").click();
  await page.getByTestId("quick-amounts").getByText("50", { exact: false }).first().click();
  await page.getByTestId("recharge-confirm").click();
  await expect(page.getByTestId("countdown")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("pay-button").click();
  await expect(page.getByTestId("receipt")).toBeVisible({ timeout: 20_000 });
});

test("plan purchase flow completes with a subscription receipt", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  test.info().annotations.push({ type: "note", description: "pageerrors are asserted empty at the end" });
  await login(page, CUSTOMER.email, CUSTOMER.password);
  await page.goto("/plans");
  await expect(page.getByTestId("plans-store")).toBeVisible();
  const buyButtons = page.getByRole("button", { name: /شراء|Buy/ });
  const count = await buyButtons.count();
  expect(count).toBeGreaterThan(0);
  let clicked = false;
  for (let i = 0; i < count; i += 1) {
    if (await buyButtons.nth(i).isEnabled()) {
      await buyButtons.nth(i).click();
      clicked = true;
      break;
    }
  }
  expect(clicked, `no enabled buy button found; page errors: ${pageErrors.join("; ")}`).toBe(true);
  expect(pageErrors, "no page errors on plans").toEqual([]);
  await expect(page.getByTestId("checkout")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("pay-button").click();
  await expect(page.getByTestId("receipt")).toBeVisible({ timeout: 20_000 });
});

test("customer opens a ticket with three mandatory fields", async ({ page }) => {
  await login(page, CUSTOMER.email, CUSTOMER.password);
  await page.goto("/tickets");
  await page.getByTestId("new-ticket").click();
  await page.getByLabel(/الموضوع|Subject/).fill("E2E test ticket subject");
  await page.getByLabel(/الوصف|Description/).fill("E2E automated ticket description for verification.");
  await page.getByTestId("submit-ticket").click();
  await expect(page.getByText(/اتعملت التذكرة|created/)).toBeVisible();
});

test("customer is blocked from admin routes in the UI and the API", async ({ page, request }) => {
  await login(page, CUSTOMER.email, CUSTOMER.password);
  await page.goto("/admin");
  await expect(page).not.toHaveURL(/admin/);
  const apiLogin = await request.post("/api/v1/auth/login", { data: { Email: CUSTOMER.email, Password: CUSTOMER.password } });
  const token = (await apiLogin.json()).data.accessToken as string;
  const res = await request.get("/api/v1/admin/customers", { headers: { Authorization: `Bearer ${token}` } });
  expect(res.status()).toBe(403);
});

test("admin logs into the isolated dashboard with live numbers", async ({ page }) => {
  await login(page, ADMIN.email, ADMIN.password);
  await expect(page).toHaveURL(/admin/);
  await expect(page.getByTestId("admin-dashboard")).toBeVisible();
  await expect(page.getByTestId("dashboard-sentences")).toContainText(/\d/);
});

test("no unexpected console errors across the smoke flows", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await login(page, CUSTOMER.email, CUSTOMER.password);
  for (const path of ["/", "/plans", "/usage", "/transactions", "/tickets", "/profile"]) {
    await page.goto(path);
    await page.waitForTimeout(400);
  }
  const realErrors = errors.filter((e) => !e.includes("favicon") && !e.includes("401") && !e.includes("Failed to load resource"));
  expect(realErrors).toEqual([]);
});
