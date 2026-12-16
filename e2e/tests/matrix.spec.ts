import { expect, test } from "@playwright/test";
import "./helpers-e2e";

// Responsive matrix (20-operations.md): 375 / 768 / 1440 x ar/en x light/dark.
// Automated checks: zero page-level horizontal scroll and zero unexpected
// console errors on the main screens.

const CUSTOMER = { email: "ahmed.mohamed.sabry1@example.com", password: "Customer@12345" };
const ADMIN = { email: "admin@niletelecom.example", password: "Admin@12345" };
const VIEWPORTS = [
  { name: "375", width: 375, height: 720 },
  { name: "768", width: 768, height: 1024 },
  { name: "1440", width: 1440, height: 900 },
];
const LANGS = ["ar", "en"] as const;
const THEMES = ["light", "dark"] as const;
const PORTAL_PATHS = ["/", "/plans", "/usage", "/transactions", "/tickets"];
const ADMIN_PATHS = ["/admin", "/admin/customers", "/admin/lines", "/admin/plans", "/admin/transactions", "/admin/tickets"];

async function login(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel(/البريد الإلكتروني|Email/).fill(email);
  await page.getByLabel(/كلمة المرور|Password/).fill(password);
  await page.getByRole("button", { name: /دخول|Sign in/ }).click();
  await expect(page).not.toHaveURL(/login/, { timeout: 10_000 });
}

async function assertNoHorizontalOverflow(page: import("@playwright/test").Page, label: string) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const pageOverflow = doc.scrollWidth - doc.clientWidth;
    let worst: Element | null = null;
    let worstAmount = 0;
    if (pageOverflow <= 2) return { pageOverflow, offenders: [] as string[] };
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      const amount = el.scrollWidth - el.clientWidth;
      if (amount > worstAmount && el.clientWidth > 0) {
        worstAmount = amount;
        worst = el;
      }
    }
    return { pageOverflow, offenders: [`${worst?.tagName}.${worst?.className?.toString().slice(0, 60)} +${worstAmount}px`] };
  });
  expect(overflow.pageOverflow, `${label}: horizontal overflow ${JSON.stringify(overflow)}`).toBeLessThanOrEqual(2);
}

for (const viewport of VIEWPORTS) {
  for (const lang of LANGS) {
    for (const theme of THEMES) {
      test(`matrix ${viewport.name}px ${lang} ${theme} portal screens`, async ({ page }) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        const errors: string[] = [];
        page.on("console", (msg) => {
          if (msg.type() === "error") errors.push(msg.text());
        });
        await page.addInitScript((mode) => {
          localStorage.setItem("nile_lang", mode.lang);
          localStorage.setItem("nile_theme", mode.theme);
        }, { lang, theme });
        await login(page, CUSTOMER.email, CUSTOMER.password);
        for (const path of PORTAL_PATHS) {
          await page.goto(path);
          await page.waitForTimeout(500);
          await assertNoHorizontalOverflow(page, `${path} ${viewport.name} ${lang} ${theme}`);
        }
        const realErrors = errors.filter((e) => !e.includes("favicon") && !e.includes("Failed to load resource"));
        expect(realErrors, `${viewport.name} ${lang} ${theme}`).toEqual([]);
      });

      test(`matrix ${viewport.name}px ${lang} ${theme} admin screens`, async ({ page }) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        const errors: string[] = [];
        page.on("console", (msg) => {
          if (msg.type() === "error") errors.push(msg.text());
        });
        await page.addInitScript((mode) => {
          localStorage.setItem("nile_lang", mode.lang);
          localStorage.setItem("nile_theme", mode.theme);
        }, { lang, theme });
        await login(page, ADMIN.email, ADMIN.password);
        for (const path of ADMIN_PATHS) {
          await page.goto(path);
          await page.waitForTimeout(500);
          await assertNoHorizontalOverflow(page, `${path} ${viewport.name} ${lang} ${theme}`);
        }
        const realErrors = errors.filter((e) => !e.includes("favicon") && !e.includes("Failed to load resource"));
        expect(realErrors, `${viewport.name} ${lang} ${theme}`).toEqual([]);
      });
    }
  }
}
