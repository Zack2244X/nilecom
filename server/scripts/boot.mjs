// Production boot: migrate deploy then seed only when the database is empty.
import { spawnSync } from "node:child_process";

spawnSync("node", ["scripts/run-prisma.mjs", "migrate", "deploy"], { stdio: "inherit" });

const { PrismaClient } = await import("@prisma/client");
const prisma = new PrismaClient();
const count = await prisma.customer.count();
await prisma.$disconnect();

if (count === 0) {
  console.log("Empty database: seeding realistic demo data...");
  spawnSync("npx", ["tsx", "prisma/seed.ts"], { stdio: "inherit" });
} else {
  console.log(`Database already contains ${count} customers: skipping seed.`);
}
