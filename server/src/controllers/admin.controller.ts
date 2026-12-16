import { Router } from "express";
import { z } from "zod";
import { validate, getValidatedQuery, getValidatedParams, idParamSchema } from "../middleware/validate";
import { requireAuth, requireRole } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { adminListLines, adminListNumbers, adminListSims, assignNumber, assignSim } from "../services/lines.service";
import { createPlan, priceChange, createPlanInput, priceChangeInput, listPlans } from "../services/plans.service";
import { listCustomersForAdmin, getCustomerForAdmin, listTransactionsForAdmin } from "../services/queries.service";
import { adminReverseTransaction } from "../services/payments.service";
import { updateTicketByAdmin, ticketUpdateInput, getTicketForAdmin } from "../services/tickets.service";
import { dashboardSummary, dashboardInsights, dashboardCharts, listAuditLogs } from "../services/reports.service";
import { prisma } from "../db/client";
import { buildMeta } from "../utils/pagination";

const assignNumberBody = z.object({ Number_ID: z.number().int().positive() });
const assignSimBody = z.object({ SIM_ID: z.number().int().positive() });

function actor(req: { auth?: { userId: number; name: string } }): { id: number; label: string } {
  return { id: req.auth!.userId, label: req.auth!.name };
}

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole("ADMIN"));

adminRouter.get("/customers", asyncHandler(async (req, res) => {
  const result = await listCustomersForAdmin(req.query as Record<string, unknown>);
  res.json({ success: true, data: result.data, meta: result.meta });
}));

adminRouter.get("/customers/:id", validate({ params: idParamSchema }), asyncHandler(async (req, res) => {
  const { id } = getValidatedParams<{ id: number }>(req);
  res.json({ success: true, data: await getCustomerForAdmin(id) });
}));

adminRouter.get("/lines", asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await adminListLines() });
}));

adminRouter.get("/numbers", asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await adminListNumbers() });
}));

adminRouter.get("/sims", asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await adminListSims() });
}));

adminRouter.post("/lines/:id/assign-number", validate({ params: idParamSchema, body: assignNumberBody }), asyncHandler(async (req, res) => {
  const { id } = getValidatedParams<{ id: number }>(req);
  const { Number_ID } = req.body as { Number_ID: number };
  const assignment = await assignNumber(id, Number_ID, actor(req));
  res.status(201).json({ success: true, data: assignment });
}));

adminRouter.post("/lines/:id/assign-sim", validate({ params: idParamSchema, body: assignSimBody }), asyncHandler(async (req, res) => {
  const { id } = getValidatedParams<{ id: number }>(req);
  const { SIM_ID } = req.body as { SIM_ID: number };
  const assignment = await assignSim(id, SIM_ID, actor(req));
  res.status(201).json({ success: true, data: assignment });
}));

adminRouter.get("/plans", asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await listPlans(false) });
}));

adminRouter.post("/plans", validate({ body: createPlanInput }), asyncHandler(async (req, res) => {
  const plan = await createPlan(req.body as z.infer<typeof createPlanInput>, actor(req));
  res.status(201).json({ success: true, data: plan });
}));

adminRouter.post("/plans/:id/price-change", validate({ params: idParamSchema, body: priceChangeInput }), asyncHandler(async (req, res) => {
  const { id } = getValidatedParams<{ id: number }>(req);
  const plan = await priceChange(id, req.body as z.infer<typeof priceChangeInput>, actor(req));
  res.json({ success: true, data: plan });
}));

adminRouter.get("/transactions", asyncHandler(async (req, res) => {
  const result = await listTransactionsForAdmin(req.query as Record<string, unknown>);
  res.json({ success: true, data: result.data, meta: result.meta });
}));

adminRouter.post("/transactions/:id/reverse", validate({ params: idParamSchema }), asyncHandler(async (req, res) => {
  const { id } = getValidatedParams<{ id: number }>(req);
  const result = await adminReverseTransaction(id, actor(req));
  res.json({ success: true, data: result });
}));

adminRouter.get("/tickets", asyncHandler(async (req, res) => {
  const query = req.query as Record<string, unknown>;
  const page = Math.max(1, Number(query.page ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20) || 20));
  const [total, rows] = await Promise.all([
    prisma.supportTicket.count(),
    prisma.supportTicket.findMany({
      orderBy: { Created_Datetime: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: { Customer: { select: { Full_Name: true } }, Employee: { select: { Full_Name: true } } },
    }),
  ]);
  res.json({ success: true, data: rows, meta: buildMeta(total, page, limit) });
}));

adminRouter.get("/tickets/:id", validate({ params: idParamSchema }), asyncHandler(async (req, res) => {
  const { id } = getValidatedParams<{ id: number }>(req);
  res.json({ success: true, data: await getTicketForAdmin(id) });
}));

adminRouter.patch("/tickets/:id", validate({ params: idParamSchema, body: ticketUpdateInput }), asyncHandler(async (req, res) => {
  const { id } = getValidatedParams<{ id: number }>(req);
  const updated = await updateTicketByAdmin(id, req.body as z.infer<typeof ticketUpdateInput>, actor(req));
  res.json({ success: true, data: updated });
}));

adminRouter.get("/subscriptions", asyncHandler(async (req, res) => {
  const query = req.query as Record<string, unknown>;
  const page = Math.max(1, Number(query.page ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20) || 20));
  const [total, rows] = await Promise.all([
    prisma.subscription.count(),
    prisma.subscription.findMany({
      orderBy: { Start_Date: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: { Plan: { select: { Plan_Name: true } }, Line: { select: { Line_ID: true } } },
    }),
  ]);
  res.json({ success: true, data: rows, meta: buildMeta(total, page, limit) });
}));

adminRouter.get("/reports/dashboard", asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await dashboardSummary() });
}));

adminRouter.get("/reports/insights", asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await dashboardInsights() });
}));

adminRouter.get("/reports/charts", asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await dashboardCharts() });
}));

adminRouter.get("/audit-logs", asyncHandler(async (req, res) => {
  const result = await listAuditLogs(req.query as Record<string, unknown>);
  res.json({ success: true, data: result.data, meta: result.meta });
}));
