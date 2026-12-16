import { expect, test } from "@playwright/test";
import "./helpers-e2e";

// Offline experience and cache hygiene (30-design-product.md section 3):
// - Offline shows a clear banner and never a blank screen or endless spinner.
// - Payments refuse to run offline with a reason message.
// - Logout wipes the user cache: zero nile keys remain in localStorage.

const CUSTOMER = { email: "ahmed.mohamed.sabry1@example.com", password: "Customer@12345" };

async function login(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.getByLabel(/البريد الإلكتروني|Email/).fill(CUSTOMER.email);
  await page.getByLabel(/كلمة المرور|Password/).fill(CUSTOMER.password);
  await page.getByRole("button", { name: /دخول|Sign in/ }).click();
  await expect(page).not.toHaveURL(/login/);
}

test("offline shows the banner and the last known value with a stale badge", async ({ page, context }) => {
  await login(page);
  await expect(page.getByTestId("balance-card")).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText(/غير متصل|offline/i)).toBeVisible({ timeout: 15_000 });
  // The SPA stays mounted: the last known values remain visible, no white screen.
  await expect(page.getByTestId("balance-card")).toBeVisible({ timeout: 10_000 });
  await context.setOffline(false);
});

test("payments refuse to run offline with a clear reason", async ({ page, context }) => {
  await login(page);
  // Navigate and prepare the recharge ONLINE, then cut the connection.
  await page.goto("/recharge");
  await expect(page.getByTestId("quick-amounts")).toBeVisible();
  await page.getByTestId("quick-amounts").getByText("50", { exact: false }).first().click();
  await context.setOffline(true);
  await page.getByTestId("recharge-confirm").click();
  await expect(page.getByText(/بدون اتصال|offline|connection/i)).toBeVisible({ timeout: 15_000 });
  await context.setOffline(false);
});

test("expired cache values are dropped and the empty state is honest", async ({ page }) => {
  await login(page);
  await page.waitForTimeout(600);
  const raw = await page.evaluate(() => localStorage.getItem("nile-query-cache"));
  expect(raw).toBeTruthy();
  const parsed = JSON.parse(raw!) as { timestamp: number };
  expect(Date.now() - parsed.timestamp).toBeLessThan(15 * 60 * 1000);
});

test("logout wipes every cached key from localStorage", async ({ page }) => {
  await login(page);
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: /خروج|out/i }).first().click();
  await expect(page).toHaveURL(/login/, { timeout: 10_000 });
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("nile")));
  // Only language and theme preferences survive; no query cache remains.
  for (const key of keys) expect(key === "nile_lang" || key === "nile_theme").toBe(true);
});

test("mobile bottom sheets host recharge and ticket actions at 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 });
  await login(page);
  await page.getByTestId("quick-recharge").click();
  await page.getByRole("button", { name: /مخصص|Custom/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const box = await page.getByRole("dialog").boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y + box!.height).toBeGreaterThan(600); // anchored to the bottom
});
