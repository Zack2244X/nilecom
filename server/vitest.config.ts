import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/setup/global-setup.ts"],
    testTimeout: 30000,
    hookTimeout: 60000,
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
    env: {
      DATABASE_URL: "file:./test.db?connection_limit=1",
      JWT_ACCESS_SECRET: "vitest-only-access-secret-000000000001",
      NODE_ENV: "test",
      COOKIE_SECURE: "false",
      PAYMENT_WINDOW_MINUTES: "15",
    },
  },
});
