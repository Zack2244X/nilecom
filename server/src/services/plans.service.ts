import { notFound } from "../utils/errors";
import { prisma } from "../db/client";
import { runInTx } from "../db/tx";
import { writeAudit } from "./audit.service";
import { egpToPiastres } from "../utils/money";
import { PLAN_TYPES } from "../constants/domain";
import { z } from "zod";

// Plans catalog. B6: a sold plan is frozen, a price change creates a new row.
// B5: a plan is always created with at least one allowance (same transaction).

export const planAllowanceInput = z.object({
  Service_Type_ID: z.number().int().positive(),
  Included_Units: z.number().nonnegative(), // real units, converted to milli
  Extra_Unit_Price: z.number().nonnegative(), // EGP per unit, converted to x10000
});

export const createPlanInput = z.object({
  Plan_Name: z.string().min(2).max(80),
  Plan_Type: z.enum(PLAN_TYPES),
  Plan_Price: z.number().nonnegative(), // EGP
  Validity_Days: z.number().int().positive(),
  Allowances: z.array(planAllowanceInput).min(1),
});

export const priceChangeInput = z.object({
  New_Plan_Price: z.number().nonnegative(),
  Allowances: z.array(planAllowanceInput).min(1).optional(),
});

export async function listPlans(activeOnly: boolean) {
  return prisma.plan.findMany({
    where: activeOnly ? { Is_Active: true } : {},
    orderBy: { Plan_Price: "asc" },
    include: { Allowances: { include: { Service_Type: true } } },
  });
}

export async function getPlan(id: number) {
  const plan = await prisma.plan.findUnique({
    where: { Plan_ID: id },
    include: { Allowances: { include: { Service_Type: true } } },
  });
  if (!plan) throw notFound("Plan not found");
  return plan;
}

export async function createPlan(input: z.infer<typeof createPlanInput>, actor: { id: number; label: string }) {
  return runInTx(async (tx) => {
    const plan = await tx.plan.create({
      data: {
        Plan_Name: input.Plan_Name,
        Plan_Type: input.Plan_Type,
        Plan_Price: egpToPiastres(input.Plan_Price),
        Validity_Days: input.Validity_Days,
        Is_Active: true,
        Allowances: {
          create: input.Allowances.map((a) => ({
            Service_Type_ID: a.Service_Type_ID,
            Included_Units: Math.round(a.Included_Units * 1000),
            Extra_Unit_Price: Math.round(a.Extra_Unit_Price * 10000),
          })),
        },
      },
      include: { Allowances: true },
    });
    await writeAudit(tx, {
      actorType: "EMPLOYEE",
      actorId: actor.id,
      actorLabel: actor.label,
      action: "ADMIN_PLAN_CREATED",
      entityType: "PLANS",
      entityId: String(plan.Plan_ID),
      after: { name: plan.Plan_Name, price: plan.Plan_Price },
    });
    return plan;
  });
}

// B6: never mutate a sold plan's price. Create a new row version and retire the old one.
export async function priceChange(planId: number, input: z.infer<typeof priceChangeInput>, actor: { id: number; label: string }) {
  return runInTx(async (tx) => {
    const original = await tx.plan.findUnique({
      where: { Plan_ID: planId },
      include: { Allowances: true },
    });
    if (!original) throw notFound("Plan not found");

    const soldCount = await tx.subscription.count({ where: { Plan_ID: planId } });
    const newPrice = egpToPiastres(input.New_Plan_Price);

    if (soldCount === 0 && !input.Allowances) {
      // Never sold and no allowance change requested: a direct update is safe.
      const updated = await tx.plan.update({ where: { Plan_ID: planId }, data: { Plan_Price: newPrice } });
      await writeAudit(tx, {
        actorType: "EMPLOYEE",
        actorId: actor.id,
        actorLabel: actor.label,
        action: "ADMIN_PLAN_PRICE_CHANGE",
        entityType: "PLANS",
        entityId: String(planId),
        before: { price: original.Plan_Price },
        after: { price: newPrice, mode: "direct-unsold" },
      });
      return updated;
    }

    // Sold plan: retire the old row as a legacy version and create a new active row.
    await tx.plan.update({
      where: { Plan_ID: planId },
      data: {
        Is_Active: false,
        Plan_Name: original.Plan_Name.includes("(Legacy)") ? original.Plan_Name : `${original.Plan_Name} (Legacy)`,
      },
    });
    const newPlan = await tx.plan.create({
      data: {
        Plan_Name: original.Plan_Name.replace(" (Legacy)", ""),
        Plan_Type: original.Plan_Type,
        Plan_Price: newPrice,
        Validity_Days: original.Validity_Days,
        Is_Active: true,
        Allowances: {
          create:
            input.Allowances?.map((a) => ({
              Service_Type_ID: a.Service_Type_ID,
              Included_Units: Math.round(a.Included_Units * 1000),
              Extra_Unit_Price: Math.round(a.Extra_Unit_Price * 10000),
            })) ??
            original.Allowances.map((a) => ({
              Service_Type_ID: a.Service_Type_ID,
              Included_Units: a.Included_Units,
              Extra_Unit_Price: a.Extra_Unit_Price,
            })),
        },
      },
      include: { Allowances: true },
    });
    await writeAudit(tx, {
      actorType: "EMPLOYEE",
      actorId: actor.id,
      actorLabel: actor.label,
      action: "ADMIN_PLAN_PRICE_CHANGE",
      entityType: "PLANS",
      entityId: String(newPlan.Plan_ID),
      before: { planId, price: original.Plan_Price, name: original.Plan_Name },
      after: { planId: newPlan.Plan_ID, price: newPrice, mode: "versioned" },
    });
    return newPlan;
  });
}
