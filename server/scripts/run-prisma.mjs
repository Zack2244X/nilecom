// Forces the Prisma CLI onto the project .env DATABASE_URL (runbook path),
// so inherited ambient DATABASE_URL variables cannot hijack migrations.
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

// Priority: PRISMA_DATABASE_URL (explicit caller override) > .env > ambient.
if (process.env.PRISMA_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.PRISMA_DATABASE_URL;
} else {
  const envFile = existsSync(".env") ? readFileSync(".env", "utf8") : "";
  for (const line of envFile.split("\n")) {
    const match = /^\s*DATABASE_URL\s*=\s*"?([^"\n]+)"?\s*$/.exec(line);
    if (match) {
      process.env.DATABASE_URL = match[1];
      break;
    }
  }
}
const args = process.argv.slice(2);
const result = spawnSync("npx", ["prisma", ...args], { stdio: "inherit", shell: process.platform === "win32" });
process.exit(result.status ?? 1);
