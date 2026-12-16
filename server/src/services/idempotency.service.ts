import { runInTx } from "../db/tx";
import { prisma } from "../db/client";
import { AppError, ErrorCode } from "../utils/errors";
import { sha256Hex } from "../utils/hash";
import { Prisma } from "@prisma/client";

// Idempotency engine (10-technical.md section 6, full specification):
// - Key is unique per (key, user, endpoint).
// - Same key with a different content hash -> 409 IDEMPOTENCY_KEY_MISMATCH.
// - Same key while pending -> 409 REQUEST_IN_PROGRESS (fresh within 60s window).
// - After completion the stored response is replayed verbatim, no second money effect.
// - Failed operations mark the key Failed; the next attempt is a new request.
// - Crash safety: the key row is written INSIDE the same money transaction, so a
//   rollback removes the marker together with the money (no orphan pending).

const PENDING_FRESH_MS = 60_000;

export interface IdempotencyResult<T> {
  result: T;
  responseCode: number;
  responseBody: unknown;
  replayed: boolean;
}

class InProgressError extends Error {}
class ReplaySignal {
  constructor(readonly code: number, readonly body: unknown) {}
}

export async function runIdempotentMoneyOp<T>(params: {
  userId: number;
  endpoint: string;
  key: string;
  content: unknown;
  operation: (tx: Prisma.TransactionClient) => Promise<{ code: number; body: unknown; result: T }>;
}): Promise<IdempotencyResult<T>> {
  const hash = sha256Hex(JSON.stringify(params.content ?? null));
  const existing = await prisma.idempotencyKey.findUnique({
    where: { Idempotency_Key_User_ID_Endpoint: { Idempotency_Key: params.key, User_ID: params.userId, Endpoint: params.endpoint } },
  });

  if (existing) {
    if (existing.Content_Hash !== hash) {
      throw new AppError(409, ErrorCode.IdempotencyKeyMismatch, "Idempotency key already used with a different payload");
    }
    if (existing.Status === "Completed" && existing.Response_Code !== null) {
      return {
        result: undefined as T,
        responseCode: existing.Response_Code,
        responseBody: JSON.parse(existing.Response_Body ?? "{}"),
        replayed: true,
      };
    }
    if (existing.Status === "Pending" && Date.now() - existing.Created_At.getTime() < PENDING_FRESH_MS) {
      throw new AppError(409, ErrorCode.RequestInProgress, "An identical request is still in progress");
    }
    // Failed or stale pending: the next attempt is a new request.
    await prisma.idempotencyKey.delete({ where: { Key_ID: existing.Key_ID } });
  }

  try {
    return await runInTx(async (tx) => {
      try {
        await tx.idempotencyKey.create({
          data: {
            Idempotency_Key: params.key,
            User_ID: params.userId,
            Endpoint: params.endpoint,
            Content_Hash: hash,
            Status: "Pending",
          },
        });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
          throw new InProgressError();
        }
        throw err;
      }
      const outcome = await params.operation(tx);
      await tx.idempotencyKey.updateMany({
        where: { Idempotency_Key: params.key, User_ID: params.userId, Endpoint: params.endpoint },
        data: {
          Status: "Completed",
          Response_Code: outcome.code,
          Response_Body: JSON.stringify(outcome.body),
          Completed_At: new Date(),
        },
      });
      return { result: outcome.result, responseCode: outcome.code, responseBody: outcome.body, replayed: false };
    });
  } catch (err) {
    if (err instanceof InProgressError) {
      throw new AppError(409, ErrorCode.RequestInProgress, "An identical request is still in progress");
    }
    if (err instanceof AppError) {
      // Expected business failure: record Failed so a retry starts clean.
      await prisma.idempotencyKey
        .updateMany({
          where: { Idempotency_Key: params.key, User_ID: params.userId, Endpoint: params.endpoint, Status: "Pending" },
          data: { Status: "Failed", Completed_At: new Date() },
        })
        .catch(() => undefined);
    }
    throw err;
  }
}

// Used by the controller to answer a replayed request.
import type { Response } from "express";

export function replayResponse<T>(res: Response, outcome: IdempotencyResult<T>): void {
  res.setHeader("Idempotent-Replay", "true");
  res.status(outcome.responseCode).json(outcome.responseBody);
}
