import { Request, Response, Router } from "express";
import { z } from "zod";
import { validate, getValidatedParams, idParamSchema } from "../middleware/validate";
import { requireAuth, requireRole } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { runInTx } from "../db/tx";
import { AppError, ErrorCode } from "../utils/errors";
import { NETWORK_TYPES } from "../constants/domain";

import { listPlans, getPlan } from "../services/plans.service";
import { listLinesForCustomer, getLineForCustomer } from "../services/lines.service";
import { lineBalance, assertLineOwnership } from "../services/wallet.service";
import { purchasePlan } from "../services/subscriptions.service";
import { recordUsage } from "../services/usage.service";
import { createPayment, completePayment, cancelPayment, getPayment, createPaymentInput, completePaymentInput, settlePendingPayment, NILEPAY_TEST_CARDS } from "../services/payments.service";
import { runIdempotentMoneyOp, replayResponse } from "../services/idempotency.service";
import { createTicket, listTicketsForCustomer, getTicketForCustomer, createTicketInput } from "../services/tickets.service";
import { listTransactionsForCustomer, listSubscriptionsForCustomer, listUsageForCustomer, usageMonthlySummary } from "../services/queries.service";

const idempotencyHeader = z.object({ "idempotency-key": z.string().uuid().or(z.string().min(8).max(64)) });

function requireIdempotencyKey(req: Request): string {
  const parsed = idempotencyHeader.safeParse(req.headers);
  if (!parsed.success) {
    throw new AppError(422, ErrorCode.Validation, "Idempotency-Key header is required for financial operations", parsed.error.issues);
  }
  return parsed.data["idempotency-key"];
}

export const portalRouter = Router();
portalRouter.use(requireAuth);

// ---------------------------------------------------------------- public catalog
export const publicRouter = Router();

publicRouter.get(
  "/plans",
  asyncHandler(async (_req, res) => {
    const plans = await listPlans(true);
    res.json({ success: true, data: plans });
  })
);

publicRouter.get(
  "/plans/:id",
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = getValidatedParams<{ id: number }>(req);
    res.json({ success: true, data: await getPlan(id) });
  })
);

// ---------------------------------------------------------------- lines & wallet
portalRouter.get(
  "/me/lines",
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await listLinesForCustomer(req.auth!.userId) });
  })
);

portalRouter.get(
  "/me/lines/:id",
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = getValidatedParams<{ id: number }>(req);
    res.json({ success: true, data: await getLineForCustomer(id, req.auth!.userId) });
  })
);

portalRouter.get(
  "/me/lines/:id/balance",
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = getValidatedParams<{ id: number }>(req);
    await assertLineOwnership(id, { userId: req.auth!.userId, role: req.auth!.role });
    res.json({ success: true, data: await lineBalance(id) });
  })
);

// ---------------------------------------------------------------- subscriptions
portalRouter.get(
  "/me/subscriptions",
  asyncHandler(async (req, res) => {
    const result = await listSubscriptionsForCustomer(req.auth!.userId, req.query as Record<string, unknown>);
    res.json({ success: true, data: result.data, meta: result.meta });
  })
);

const purchaseBody = z.object({ Line_ID: z.number().int().positive(), Plan_ID: z.number().int().positive() });

portalRouter.post(
  "/subscriptions/purchase",
  requireRole("CUSTOMER"),
  validate({ body: purchaseBody }),
  asyncHandler(async (req, res) => {
    const key = requireIdempotencyKey(req);
    const { Line_ID, Plan_ID } = req.body as { Line_ID: number; Plan_ID: number };
    await assertLineOwnership(Line_ID, { userId: req.auth!.userId, role: req.auth!.role });

    const outcome = await runIdempotentMoneyOp({
      userId: req.auth!.userId,
      endpoint: "POST /api/v1/subscriptions/purchase",
      key,
      content: { Line_ID, Plan_ID },
      operation: (tx) =>
        purchasePlan({ lineId: Line_ID, planId: Plan_ID, tx }).then((purchase) => ({
          code: 200,
          body: { success: true, data: purchase },
          result: purchase,
        })),
    });
    if (outcome.replayed) {
      replayResponse(res, outcome);
      return;
    }
    res.status(200).json(outcome.responseBody);
  })
);

// ---------------------------------------------------------------- usage
const usageBody = z.object({
  Line_ID: z.number().int().positive(),
  Service_Type_ID: z.number().int().positive(),
  Units: z.number().positive().max(100000),
  Network_Type: z.enum(NETWORK_TYPES).nullable().optional(),
});

portalRouter.post(
  "/usage/events",
  validate({ body: usageBody }),
  asyncHandler(async (req, res) => {
    const { Line_ID, Service_Type_ID, Units, Network_Type } = req.body as { Line_ID: number; Service_Type_ID: number; Units: number; Network_Type?: string | null };
    await assertLineOwnership(Line_ID, { userId: req.auth!.userId, role: req.auth!.role });
    const outcome = await runInTx((tx) => recordUsage({ lineId: Line_ID, serviceTypeId: Service_Type_ID, units: Units, network: Network_Type ?? null }, tx));
    res.status(201).json({ success: true, data: outcome });
  })
);

portalRouter.get(
  "/me/usage",
  asyncHandler(async (req, res) => {
    const result = await listUsageForCustomer(req.auth!.userId, req.query as Record<string, unknown>);
    res.json({ success: true, data: result.data, meta: result.meta });
  })
);

portalRouter.get(
  "/me/usage/summary",
  asyncHandler(async (_req, res) => {
    res.json({ success: true, data: await usageMonthlySummary(_req.auth!.userId) });
  })
);

// ---------------------------------------------------------------- transactions
portalRouter.get(
  "/me/transactions",
  asyncHandler(async (req, res) => {
    const result = await listTransactionsForCustomer(req.auth!.userId, req.query as Record<string, unknown>);
    res.json({ success: true, data: result.data, meta: result.meta });
  })
);

// ---------------------------------------------------------------- NilePay payments
portalRouter.post(
  "/payments",
  validate({ body: createPaymentInput }),
  asyncHandler(async (req, res) => {
    const key = requireIdempotencyKey(req);
    const input = req.body as z.infer<typeof createPaymentInput>;
    await assertLineOwnership(input.Line_ID, { userId: req.auth!.userId, role: req.auth!.role });

    const outcome = await runIdempotentMoneyOp({
      userId: req.auth!.userId,
      endpoint: "POST /api/v1/payments",
      key,
      content: input,
      operation: (tx) =>
        createPayment({ input, userId: req.auth!.userId, tx }).then((payment) => ({
          code: 201,
          body: {
            success: true,
            data: {
              transactionId: payment.transactionId,
              reference: payment.reference,
              amount: payment.amount,
              expiresAt: payment.expiresAt,
              windowMinutes: 15,
              provider: "NilePay",
              mode: "sandbox",
              testCards: NILEPAY_TEST_CARDS,
            },
          },
          result: payment,
        })),
    });
    if (outcome.replayed) {
      replayResponse(res, outcome);
      return;
    }
    res.status(outcome.responseCode).json(outcome.responseBody);
  })
);

portalRouter.post(
  "/payments/:id/complete",
  validate({ params: idParamSchema, body: completePaymentInput }),
  asyncHandler(async (req, res) => {
    const { id } = getValidatedParams<{ id: number }>(req);
    const { Card } = req.body as { Card: string };
    const payment = await getPayment(id);
    await assertLineOwnership(payment.Line_ID, { userId: req.auth!.userId, role: req.auth!.role });
    const outcome = await runInTx((tx) => completePayment({ transactionId: id, card: Card, tx }));
    res.json({ success: true, data: outcome });
  })
);

portalRouter.post(
  "/payments/:id/cancel",
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = getValidatedParams<{ id: number }>(req);
    const payment = await getPayment(id);
    await assertLineOwnership(payment.Line_ID, { userId: req.auth!.userId, role: req.auth!.role });
    const outcome = await runInTx((tx) => cancelPayment({ transactionId: id, tx }));
    res.json({ success: true, data: outcome });
  })
);

portalRouter.post(
  "/payments/:id/settle",
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    // Sandbox-only: settles a Pending card (async settlement simulation).
    const { id } = getValidatedParams<{ id: number }>(req);
    const payment = await getPayment(id);
    await assertLineOwnership(payment.Line_ID, { userId: req.auth!.userId, role: req.auth!.role });
    const outcome = await settlePendingPayment(id);
    res.json({ success: true, data: outcome });
  })
);

portalRouter.get(
  "/payments/:id",
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = getValidatedParams<{ id: number }>(req);
    const payment = await getPayment(id);
    if (req.auth!.role !== "ADMIN") {
      await assertLineOwnership(payment.Line_ID, { userId: req.auth!.userId, role: req.auth!.role });
    }
    res.json({ success: true, data: payment });
  })
);

// ---------------------------------------------------------------- tickets
portalRouter.post(
  "/tickets",
  requireRole("CUSTOMER"),
  validate({ body: createTicketInput }),
  asyncHandler(async (req, res) => {
    const input = req.body as z.infer<typeof createTicketInput>;
    const ticket = await createTicket(input, req.auth!.userId, req.auth!.name);
    res.status(201).json({ success: true, data: ticket });
  })
);

portalRouter.get(
  "/me/tickets",
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await listTicketsForCustomer(req.auth!.userId) });
  })
);

portalRouter.get(
  "/me/tickets/:id",
  validate({ params: idParamSchema }),
  asyncHandler(async (req, res) => {
    const { id } = getValidatedParams<{ id: number }>(req);
    res.json({ success: true, data: await getTicketForCustomer(id, req.auth!.userId) });
  })
);
