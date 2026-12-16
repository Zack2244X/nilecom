import { Prisma } from "@prisma/client";
import { prisma } from "./client";

// Runbook values (20-operations.md): one transaction helper for the whole app.
export const TX_TIMEOUT_MS = 10_000;
export const TX_MAX_WAIT_MS = 5_000;

const BUSY_MAX_RETRIES = 3;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function isBusyError(err: unknown): boolean {
  const text = err instanceof Error ? `${err.message} ${err.name}` : String(err);
  return /database is locked|SQLITE_BUSY|SQLITE_BUSY_SNAPSHOT|P2024/i.test(text);
}

// Interactive transaction wrapper with unified runbook timeouts and bounded
// retry-with-backoff on SQLITE_BUSY (SQLite is a single writer).
export async function runInTx<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await prisma.$transaction(fn, { timeout: TX_TIMEOUT_MS, maxWait: TX_MAX_WAIT_MS });
    } catch (err) {
      if (isBusyError(err) && attempt < BUSY_MAX_RETRIES) {
        attempt += 1;
        await sleep(100 * 2 ** attempt);
        continue;
      }
      throw err;
    }
  }
}
