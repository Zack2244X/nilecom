import { notFound } from "../utils/errors";
import { prisma } from "../db/client";
import { runInTx } from "../db/tx";

// Wallet: the balance is COMPUTED (B8), never stored. Only Completed
// transactions count: Recharge adds, Plan_Purchase and Usage_Debit subtract.

export async function assertLineOwnership(lineId: number, auth: { userId: number; role: string }): Promise<void> {
  const line = await prisma.mobileLine.findUnique({ where: { Line_ID: lineId }, include: { Customer: true } });
  if (!line) throw notFound("Line not found");
  if (auth.role !== "ADMIN" && line.Customer_ID !== auth.userId) {
    // Same 404 as a missing line: no ownership distinction prevents inference.
    throw notFound("Line not found");
  }
}

export async function lineBalance(lineId: number) {
  const line = await prisma.mobileLine.findUnique({
    where: { Line_ID: lineId },
    include: { Customer: { select: { Full_Name: true, Customer_ID: true } } },
  });
  if (!line) throw notFound("Line not found");

  const aggregate = await prisma.transaction.groupBy({
    by: ["Transaction_Type"],
    where: { Line_ID: lineId, Transaction_Status: "Completed" },
    _sum: { Amount: true },
  });
  const sum = (type: string): number => aggregate.find((a) => a.Transaction_Type === type)?._sum.Amount ?? 0;
  const recharged = sum("Recharge");
  const plansBought = sum("Plan_Purchase");
  const usageDebits = sum("Usage_Debit");
  return {
    lineId: line.Line_ID,
    customerName: line.Customer.Full_Name,
    lineStatus: line.Line_Status,
    recharged,
    plansBought,
    usageDebits,
    balance: recharged - plansBought - usageDebits,
  };
}

// Reserved for future direct balance reads inside services (B8: always computed).
export async function balanceWithin(tx: Parameters<Parameters<typeof runInTx>[0]>[0], lineId: number): Promise<number> {
  const aggregate = await tx.transaction.groupBy({
    by: ["Transaction_Type"],
    where: { Line_ID: lineId, Transaction_Status: "Completed" },
    _sum: { Amount: true },
  });
  const sum = (type: string): number => aggregate.find((a) => a.Transaction_Type === type)?._sum.Amount ?? 0;
  return sum("Recharge") - sum("Plan_Purchase") - sum("Usage_Debit");
}
