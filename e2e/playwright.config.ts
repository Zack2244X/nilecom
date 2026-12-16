import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:5173",
    trace: "retain-on-failure",
    locale: "ar-EG",
    timezoneId: "Africa/Cairo",
  },
  webServer: [
    {
      command: "cd ../server && npm run dev",
      url: "http://localhost:4000/api/v1/plans",
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: "cd ../web && npm run preview -- --port 5173 --strictPort",
      url: "http://localhost:5173",
      reuseExistingServer: true,
      timeout: 60_000,
    },
  ],
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
