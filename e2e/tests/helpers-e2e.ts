import { test } from "@playwright/test";

// Keeps every test on localhost only: external requests (font CDNs) are aborted
// so page "load" never depends on external network conditions.
test.beforeEach(async ({ context }) => {
  await context.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
});
