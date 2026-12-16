import { mkdirSync, readdirSync, unlinkSync, copyFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { prisma, ensureWal } from "../db/client";
import { env } from "../config/env";

// npm run db:backup: copies the current dev database to backups/db-YYYYMMDD-HHMMSS.db
// and keeps the latest 20 copies (20-operations.md section 3).

const BACKUP_KEEP = 20;

function dbFilePath(): string {
  const match = /^file:(.*?)(\?.*)?$/.exec(env.DATABASE_URL);
  if (!match) throw new Error(`Unsupported DATABASE_URL for backup: ${env.DATABASE_URL}`);
  const pathPart = match[1] as string;
  return pathPart.startsWith("/") ? pathPart : resolve(process.cwd(), pathPart);
}

async function main(): Promise<void> {
  await ensureWal();
  // Checkpoint truncates the WAL into the main file so the copy is self-contained.
  await prisma.$queryRawUnsafe("PRAGMA wal_checkpoint(TRUNCATE)");

  const dbPath = dbFilePath();
  if (!existsSync(dbPath)) throw new Error(`Database file not found at ${dbPath}`);

  const backupsDir = resolve(process.cwd(), "backups");
  mkdirSync(backupsDir, { recursive: true });
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace("T", "-")
    .slice(0, 15);
  const target = resolve(backupsDir, `db-${stamp}.db`);
  copyFileSync(dbPath, target);

  const files = readdirSync(backupsDir)
    .filter((f) => f.startsWith("db-") && f.endsWith(".db"))
    .sort()
    .reverse();
  for (const old of files.slice(BACKUP_KEEP)) {
    unlinkSync(resolve(backupsDir, old));
  }
  console.log(`Backup created: ${target} (kept ${Math.min(files.length, BACKUP_KEEP)} newest backups)`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
