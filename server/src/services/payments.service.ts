import { runInTx } from "../db/tx";
import { prisma } from "../db/client";
import { AppError, conflict, ErrorCode, notFound } from "../utils/errors";
import { egpToPiastres } from "../utils/money";
import { paymentReference, rechargeSerial } from "../utils/hash";
import { env } from "../config/env";
import { writeAudit } from "./audit.service";
import { z } from "zod";
import { PAYMENT_METHODS } from "../constants/domain";

// NilePay — fully sandboxed payment provider (declared test mode).
// Card catalogue (public on the payment page):
//   4111 1111 1111 1111  -> success
//   4000 0000 0000 0002  -> insufficient funds
//   4000 0000 0000 9995  -> declined (failure)
//   4000 0000 0000 3220  -> pending (async settlement)
// Every payment: Pending with ExpiresAt = +15 min, visible countdown in the UI.
// USER_CANCELLED and EXPIRED end as Failed with no money effect; a late
// completion is rejected with 409 PAYMENT_WINDOW_EXPIRED.

export interface PaymentProvider {
  readonly name: string;
  charge(params: { reference: string; amountPiastres: number; card: string }): Promise<{ outcome: "Completed" | "Failed" | "Pending"; reason?: string }>;
  refund(params: { reference: string; amountPiastres: number }): Promise<{ outcome: "Completed" | "Failed"; reason?: string }>;
  verify(params: { reference: string }): Promise<{ outcome: "Completed" | "Failed" | "Pending" }>;
}

export const NILEPAY_TEST_CARDS = [
  { card: "4111111111111111", label: "Success" },
  { card: "4000000000000002", label: "Insufficient funds" },
  { card: "4000000000009995", label: "Failure" },
  { card: "4000000000003220", label: "Pending" },
] as const;

export const nilePayProvider: PaymentProvider = {
  name: "NilePay",
  async charge({ card }) {
    if (card === "4111111111111111") return { outcome: "Completed" };
    if (card === "4000000000000002") return { outcome: "Failed", reason: "INSUFFICIENT_FUNDS" };
    if (card === "4000000000009995") return { outcome: "Failed", reason: "DECLINED" };
    if (card === "4000000000003220") return { outcome: "Pending" };
    return { outcome: "Failed", reason: "INVALID_CARD" };
  },
  async refund() {
    return { outcome: "Completed" };
  },
  async verify({ reference }) {
    const txn = await prisma.transaction.findFirst({ where: { Payment_Reference: reference } });
    return { outcome: txn?.Transaction_Status === "Completed" ? "Completed" : "Pending" };
  },
};

export const createPaymentInput = z.object({
  Line_ID: z.number().int().positive(),
  Purpose: z.enum(["Recharge", "Plan_Purchase"]),
  Amount: z.number().positive().multipleOf(0.01).max(10000), // EGP
  Plan_ID: z.number().int().positive().optional(),
  Payment_Method: z.enum(PAYMENT_METHODS).default("Card"),
});

export const completePaymentInput = z.object({ Card: z.string().min(12).max(23) });

export async function createPayment(params: {
  input: z.infer<typeof createPaymentInput>;
  userId: number;
  tx: Parameters<Parameters<typeof runInTx>[0]>[0];
}): Promise<{ transactionId: number; reference: string; expiresAt: Date; amount: number }> {
  const { input, tx } = params;
  const line = await tx.mobileLine.findUnique({ where: { Line_ID: input.Line_ID } });
  if (!line) throw notFound("Line not found");
  if (line.Line_Status !== "Active") throw conflict(ErrorCode.Conflict, "Only active lines can start a payment");
  if (input.Purpose === "Plan_Purchase" && !input.Plan_ID) {
    throw new AppError(422, ErrorCode.Validation, "Plan_ID is required for a plan purchase");
  }
  if (input.Purpose === "Plan_Purchase" && input.Plan_ID) {
    const plan = await tx.plan.findUnique({ where: { Plan_ID: input.Plan_ID } });
    if (!plan) throw notFound("Plan not found");
    if (!plan.Is_Active) throw conflict(ErrorCode.PlanInactive, "This plan version is no longer active");
    if (plan.Plan_Price !== egpToPiastres(input.Amount)) {
      throw new AppError(422, ErrorCode.Validation, "Amount must match the frozen plan price");
    }
  }

  const reference = paymentReference();
  const expiresAt = new Date(Date.now() + env.PAYMENT_WINDOW_MINUTES * 60_000);
  const txn = await tx.transaction.create({
    data: {
      Line_ID: input.Line_ID,
      Transaction_Type: input.Purpose,
      Amount: egpToPiastres(input.Amount),
      Transaction_Datetime: new Date(),
      Payment_Method: input.Payment_Method,
      Transaction_Status: "Pending",
      Recharge_Serial: input.Purpose === "Recharge" ? rechargeSerial() : null,
      Payment_Reference: reference,
      Payment_Provider: "NilePay",
      Expires_At: expiresAt,
      Plan_ID: input.Purpose === "Plan_Purchase" ? input.Plan_ID : null,
    },
  });
  return { transactionId: txn.Transaction_ID, reference, expiresAt, amount: txn.Amount };
}

export async function failExpiredPayments(lineId?: number): Promise<void> {
  // Lazy expiry sweep at read time (spec: expiry detected when read).
  const expired = await prisma.transaction.findMany({
    where: { Transaction_Status: "Pending", Expires_At: { lt: new Date() }, ...(lineId ? { Line_ID: lineId } : {}) },
    take: 50,
  });
  for (const txn of expired) {
    await runInTx(async (tx) => {
      await tx.transaction.update({
        where: { Transaction_ID: txn.Transaction_ID },
        data: { Transaction_Status: "Failed", Failure_Reason: "EXPIRED" },
      });
    });
  }
}

export async function getPayment(transactionId: number) {
  await failExpiredPayments();
  const txn = await prisma.transaction.findUnique({ where: { Transaction_ID: transactionId } });
  if (!txn) throw notFound("Payment not found");
  return txn;
}

export interface CompleteOutcome {
  status: "Completed" | "Failed" | "Pending";
  failureReason?: string;
  transactionId: number;
  subscriptionId?: number;
}

export async function completePayment(params: {
  transactionId: number;
  card: string;
  tx: Parameters<Parameters<typeof runInTx>[0]>[0];
}): Promise<CompleteOutcome> {
  const { transactionId, card, tx } = params;
  const txn = await tx.transaction.findUnique({ where: { Transaction_ID: transactionId } });
  if (!txn) throw notFound("Payment not found");
  const alreadyExpired = txn.Failure_Reason === "EXPIRED" || (txn.Expires_At !== null && txn.Expires_At.getTime() <= Date.now());
  if (alreadyExpired) {
    if (txn.Transaction_Status === "Pending") {
      await tx.transaction.update({
        where: { Transaction_ID: transactionId },
        data: { Transaction_Status: "Failed", Failure_Reason: "EXPIRED" },
      });
    }
    throw conflict(ErrorCode.PaymentWindowExpired, "The payment window has expired");
  }
  if (txn.Transaction_Status !== "Pending") {
    throw conflict(ErrorCode.PaymentNotPending, `Payment is not pending (current: ${txn.Transaction_Status})`);
  }

  const providerResult = await nilePayProvider.charge({ reference: txn.Payment_Reference ?? "", amountPiastres: txn.Amount, card });

  if (providerResult.outcome === "Failed") {
    await tx.transaction.update({
      where: { Transaction_ID: transactionId },
      data: { Transaction_Status: "Failed", Failure_Reason: providerResult.reason ?? "DECLINED" },
    });
    return { status: "Failed", failureReason: providerResult.reason, transactionId };
  }

  if (providerResult.outcome === "Pending") {
    return { status: "Pending", transactionId };
  }

  // Completed: settle the money effect atomically in the same transaction.
  let subscriptionId: number | undefined;
  if (txn.Transaction_Type === "Plan_Purchase") {
    // External funds enter the wallet as a companion recharge and the purchase is
    // wallet-funded, keeping the B8 ledger formula coherent (net zero balance change).
    await tx.transaction.create({
      data: {
        Line_ID: txn.Line_ID,
        Transaction_Type: "Recharge",
        Amount: txn.Amount,
        Transaction_Datetime: new Date(txn.Transaction_Datetime.getTime() - 1),
        Payment_Method: txn.Payment_Method,
        Transaction_Status: "Completed",
        Recharge_Serial: rechargeSerial(),
        Payment_Reference: txn.Payment_Reference,
        Payment_Provider: "NilePay",
      },
    });
    const planId = txn.Plan_ID ?? (await resolvePlanFromPayment(tx, txn.Amount));
    const plan = await tx.plan.findUnique({ where: { Plan_ID: planId } });
    if (!plan) throw notFound("Plan not found");
    await tx.transaction.update({
      where: { Transaction_ID: transactionId },
      data: { Transaction_Status: "Completed" },
    });
    const subscription = await tx.subscription.create({
      data: {
        Line_ID: txn.Line_ID,
        Plan_ID: plan.Plan_ID,
        Purchase_Transaction_ID: transactionId,
        Start_Date: new Date(),
        End_Date: new Date(Date.now() + plan.Validity_Days * 86_400_000),
        Subscription_Status: "Active",
      },
    });
    subscriptionId = subscription.Subscription_ID;
  } else {
    await tx.transaction.update({
      where: { Transaction_ID: transactionId },
      data: { Transaction_Status: "Completed" },
    });
  }
  return { status: "Completed", transactionId, subscriptionId };
}

async function resolvePlanFromPayment(tx: Parameters<Parameters<typeof runInTx>[0]>[0], amount: number): Promise<number> {
  // The pending payment stores the amount; find the active plan with this price.
  const plan = await tx.plan.findFirst({ where: { Is_Active: true, Plan_Price: amount }, orderBy: { Plan_ID: "asc" } });
  if (!plan) throw notFound("No active plan matches this payment");
  return plan.Plan_ID;
}

export async function cancelPayment(params: {
  transactionId: number;
  tx: Parameters<Parameters<typeof runInTx>[0]>[0];
}): Promise<{ status: "Failed"; failureReason: "USER_CANCELLED" }> {
  const { transactionId, tx } = params;
  const txn = await tx.transaction.findUnique({ where: { Transaction_ID: transactionId } });
  if (!txn) throw notFound("Payment not found");
  if (txn.Transaction_Status !== "Pending") {
    throw conflict(ErrorCode.PaymentNotPending, `Payment is not pending (current: ${txn.Transaction_Status})`);
  }
  await tx.transaction.update({
    where: { Transaction_ID: transactionId },
    data: { Transaction_Status: "Failed", Failure_Reason: "USER_CANCELLED" },
  });
  return { status: "Failed", failureReason: "USER_CANCELLED" };
}

export async function settlePendingPayment(transactionId: number): Promise<CompleteOutcome> {
  // The sandbox "pending" card settles on the next explicit verify call.
  return runInTx(async (tx) => {
    const txn = await tx.transaction.findUnique({ where: { Transaction_ID: transactionId } });
    if (!txn) throw notFound("Payment not found");
    if (txn.Expires_At && txn.Expires_At.getTime() <= Date.now()) {
      await tx.transaction.update({
        where: { Transaction_ID: transactionId },
        data: { Transaction_Status: "Failed", Failure_Reason: "EXPIRED" },
      });
      throw conflict(ErrorCode.PaymentWindowExpired, "The payment window has expired");
    }
    let subscriptionId: number | undefined;
    if (txn.Transaction_Type === "Plan_Purchase") {
      await tx.transaction.create({
        data: {
          Line_ID: txn.Line_ID,
          Transaction_Type: "Recharge",
          Amount: txn.Amount,
          Transaction_Datetime: new Date(txn.Transaction_Datetime.getTime() - 1),
          Payment_Method: txn.Payment_Method,
          Transaction_Status: "Completed",
          Recharge_Serial: rechargeSerial(),
          Payment_Reference: txn.Payment_Reference,
          Payment_Provider: "NilePay",
        },
      });
      const planId = txn.Plan_ID ?? (await resolvePlanFromPayment(tx, txn.Amount));
      const plan = await tx.plan.findUnique({ where: { Plan_ID: planId } });
      if (!plan) throw notFound("Plan not found");
      await tx.transaction.update({ where: { Transaction_ID: transactionId }, data: { Transaction_Status: "Completed" } });
      const subscription = await tx.subscription.create({
        data: {
          Line_ID: txn.Line_ID,
          Plan_ID: plan.Plan_ID,
          Purchase_Transaction_ID: transactionId,
          Start_Date: new Date(),
          End_Date: new Date(Date.now() + plan.Validity_Days * 86_400_000),
          Subscription_Status: "Active",
        },
      });
      subscriptionId = subscription.Subscription_ID;
    } else {
      await tx.transaction.update({ where: { Transaction_ID: transactionId }, data: { Transaction_Status: "Completed" } });
    }
    return { status: "Completed", transactionId, subscriptionId };
  });
}

export async function adminReverseTransaction(transactionId: number, actor: { id: number; label: string }): Promise<{ status: string }> {
  return runInTx(async (tx) => {
    const txn = await tx.transaction.findUnique({ where: { Transaction_ID: transactionId } });
    if (!txn) throw notFound("Transaction not found");
    if (txn.Transaction_Status !== "Completed") {
      throw conflict(ErrorCode.Conflict, "Only completed transactions can be reversed");
    }
    await tx.transaction.update({
      where: { Transaction_ID: transactionId },
      data: { Transaction_Status: "Reversed" },
    });
    await writeAudit(tx, {
      actorType: "EMPLOYEE",
      actorId: actor.id,
      actorLabel: actor.label,
      action: "TRANSACTION_REVERSED",
      entityType: "TRANSACTIONS",
      entityId: String(transactionId),
      before: { status: txn.Transaction_Status, amount: txn.Amount },
      after: { status: "Reversed" },
    });
    return { status: "Reversed" };
  });
}
