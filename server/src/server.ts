import { createApp } from "./app";
import { env } from "./config/env";
import { prisma, ensureWal } from "./db/client";

async function main(): Promise<void> {
  await ensureWal();
  const app = createApp();
  app.listen(env.PORT, () => {
    console.log(`Nile Telecom API listening on port ${env.PORT} (${env.NODE_ENV})`);
  });
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
