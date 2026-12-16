import { runInTx } from "../db/tx";
import { AppError, conflict, ErrorCode, notFound } from "../utils/errors";

// Plan purchase (B4): the purchase transaction is a Plan_Purchase on the same
// line, and the subscription is created atomically in the same transaction.
// The customer must fund the purchase from the line balance (prepaid model).

export async function purchasePlan(params: {
  lineId: number;
  planId: number;
  tx: Parameters<Parameters<typeof runInTx>[0]>[0];
}): Promise<{ subscriptionId: number; transactionId: number; amount: number; endDate: Date }> {
  const { lineId, planId, tx } = params;

  const line = await tx.mobileLine.findUnique({ where: { Line_ID: lineId } });
  if (!line) throw notFound("Line not found");
  if (line.Line_Status !== "Active") {
    throw conflict(ErrorCode.Conflict, "Only active lines can purchase a plan");
  }

  const plan = await tx.plan.findUnique({ where: { Plan_ID: planId }, include: { Allowances: true } });
  if (!plan) throw notFound("Plan not found");
  if (!plan.Is_Active) {
    throw conflict(ErrorCode.PlanInactive, "This plan version is no longer active");
  }
  if (plan.Allowances.length === 0) {
    throw conflict(ErrorCode.Conflict, "Plan has no allowances");
  }

  // B8: computed balance inside the same transaction.
  const aggregate = await tx.transaction.groupBy({
    by: ["Transaction_Type"],
    where: { Line_ID: lineId, Transaction_Status: "Completed" },
    _sum: { Amount: true },
  });
  const sum = (type: string): number => aggregate.find((a) => a.Transaction_Type === type)?._sum.Amount ?? 0;
  const balance = sum("Recharge") - sum("Plan_Purchase") - sum("Usage_Debit");

  if (balance < plan.Plan_Price) {
    throw conflict(ErrorCode.InsufficientBalance, "Balance is not enough for this plan", {
      balance,
      required: plan.Plan_Price,
    });
  }

  const txn = await tx.transaction.create({
    data: {
      Line_ID: lineId,
      Transaction_Type: "Plan_Purchase",
      Amount: plan.Plan_Price,
      Transaction_Datetime: new Date(),
      Payment_Method: "Wallet",
      Transaction_Status: "Completed",
    },
  });

  const startDate = new Date();
  const endDate = new Date(startDate.getTime() + plan.Validity_Days * 86_400_000);
  const subscription = await tx.subscription.create({
    data: {
      Line_ID: lineId,
      Plan_ID: plan.Plan_ID,
      Purchase_Transaction_ID: txn.Transaction_ID,
      Start_Date: startDate,
      End_Date: endDate,
      Subscription_Status: "Active",
    },
  });

  return { subscriptionId: subscription.Subscription_ID, transactionId: txn.Transaction_ID, amount: plan.Plan_Price, endDate };
}
