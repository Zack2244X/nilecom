import { describe, expect, it, beforeAll } from "vitest";
import { runInTx } from "../../src/db/tx";
import { prisma } from "../../src/db/client";
import { recordUsage } from "../../src/services/usage.service";
import { purchasePlan } from "../../src/services/subscriptions.service";
import { lineBalance } from "../../src/services/wallet.service";
import { assignNumber, assignSim } from "../../src/services/lines.service";
import { AppError, ErrorCode } from "../../src/utils/errors";
import { egpToPiastres, chargePiastres, egpToUnitPrice } from "../../src/utils/money";

// Unit tests for business rules B1..B8 on the seeded test database
// (normal, boundary and failure branches per 10-technical.md section 10).

let customerA = 0;
let customerB = 0;

beforeAll(async () => {
  const a = await prisma.customer.findFirst({ where: { Email: "cust.a@niletelecom.test" } });
  const b = await prisma.customer.findFirst({ where: { Email: "cust.b@niletelecom.test" } });
  customerA = a!.Customer_ID;
  customerB = b!.Customer_ID;
});

async function createFundedLine(customerId: number, amountPiastres: number): Promise<number> {
  return runInTx(async (tx) => {
    const line = await tx.mobileLine.create({ data: { Customer_ID: customerId, Line_Status: "Active" } });
    await tx.transaction.create({
      data: {
        Line_ID: line.Line_ID,
        Transaction_Type: "Recharge",
        Amount: amountPiastres,
        Transaction_Datetime: new Date(),
        Payment_Method: "Cash",
        Transaction_Status: "Completed",
        Recharge_Serial: `RC-TEST-${Date.now()}-${line.Line_ID}-${Math.floor(Math.random() * 1000)}`,
      },
    });
    return line.Line_ID;
  });
}

describe("B1: one payer per usage row", () => {
  it("charges nothing when the active subscription covers the usage (allowance payer)", async () => {
    const lineId = await createFundedLine(customerA, egpToPiastres(50));
    const voicePlan = (await prisma.plan.findFirst({ where: { Is_Active: true, Plan_Type: "Voice" } }))!;
    const purchase = await runInTx((tx) => purchasePlan({ lineId, planId: voicePlan.Plan_ID, tx }));
    const before = await lineBalance(lineId);
    const outcome = await runInTx((tx) => recordUsage({ lineId, serviceTypeId: 1, units: 10 }, tx));
    expect(outcome.allowanceRows.length).toBe(1);
    expect(outcome.allowanceRows[0]!.subscriptionId).toBe(purchase.subscriptionId);
    expect(outcome.debit).toBeNull();
    const after = await lineBalance(lineId);
    expect(after.balance).toBe(before.balance);

  });

  it("splits the boundary event into two rows with one payer each", async () => {
    const lineId = await createFundedLine(customerA, egpToPiastres(50));
    const voicePlan = (await prisma.plan.findFirst({ where: { Is_Active: true, Plan_Type: "Voice" } }))!;
    await runInTx((tx) => purchasePlan({ lineId, planId: voicePlan.Plan_ID, tx }));
    // Consume exactly the remaining allowance then a bit more.
    const first = await runInTx((tx) => recordUsage({ lineId, serviceTypeId: 1, units: 300 }, tx));
    expect(first.debit).toBeNull();
    const second = await runInTx((tx) => recordUsage({ lineId, serviceTypeId: 1, units: 2 }, tx));
    expect(second.allowanceRows.length).toBe(0);
    expect(second.debit).not.toBeNull();
    // B7: overage with an active subscription uses Extra_Unit_Price (0.12 EGP -> 1200).
    expect(second.debit!.priceSource).toBe("Extra_Unit_Price");
    expect(second.debit!.amount).toBe(chargePiastres(2000, egpToUnitPrice(0.12)));
  });

  it("charges the full amount with the default price when no subscription covers the line", async () => {
    const lineId = await createFundedLine(customerB, egpToPiastres(50));
    const outcome = await runInTx((tx) => recordUsage({ lineId, serviceTypeId: 1, units: 25 }, tx));
    expect(outcome.allowanceRows.length).toBe(0);
    expect(outcome.debit!.priceSource).toBe("Default_Unit_Price");
    expect(outcome.debit!.amount).toBe(chargePiastres(25000, egpToUnitPrice(0.15)));
  });

  it("rejects usage beyond the remaining balance without partial effects", async () => {
    const lineId = await createFundedLine(customerB, egpToPiastres(1)); // 1 EGP only
    const beforeRows = await prisma.usageRecord.count();
    const beforeTxns = await prisma.transaction.count();
    await expect(runInTx((tx) => recordUsage({ lineId, serviceTypeId: 3, units: 500 }, tx))).rejects.toMatchObject({
      code: ErrorCode.InsufficientBalance,
    });
    expect(await prisma.usageRecord.count()).toBe(beforeRows);
    expect(await prisma.transaction.count()).toBe(beforeTxns);
  });
});

describe("B4: subscription purchase transaction", () => {
  it("creates a completed Plan_Purchase on the same line and anchors the subscription", async () => {
    const lineId = await createFundedLine(customerA, egpToPiastres(200));
    const purchase = await runInTx((tx) => purchasePlan({ lineId, planId: 3, tx }));
    const txn = await prisma.transaction.findUnique({ where: { Transaction_ID: purchase.transactionId } });
    expect(txn).not.toBeNull();
    expect(txn!.Transaction_Type).toBe("Plan_Purchase");
    expect(txn!.Line_ID).toBe(lineId);
    expect(txn!.Transaction_Status).toBe("Completed");
    const sub = await prisma.subscription.findUnique({ where: { Subscription_ID: purchase.subscriptionId } });
    expect(sub!.Purchase_Transaction_ID).toBe(purchase.transactionId);
    expect(sub!.Line_ID).toBe(lineId);
  });

  it("rejects a purchase when the balance cannot fund it", async () => {
    const lineId = await createFundedLine(customerB, egpToPiastres(10));
    const pricey = (await prisma.plan.findFirst({ where: { Is_Active: true }, orderBy: { Plan_Price: "desc" } }))!;
    await expect(runInTx((tx) => purchasePlan({ lineId, planId: pricey.Plan_ID, tx }))).rejects.toMatchObject({
      code: ErrorCode.InsufficientBalance,
    });
  });
});

describe("B3: one open assignment per line, number and SIM", () => {
  it("conflicts when the number already has an open assignment", async () => {
    const line1 = await createFundedLine(customerA, 0);
    const line2 = await createFundedLine(customerB, 0);
    const freeNumber = await prisma.phoneNumber.create({
      data: { Phone_Number: `0109${Date.now()}${Math.floor(Math.random() * 90 + 10)}`.slice(0, 11), Number_Status: "Available" },
    });
    await assignNumber(line1, freeNumber.Number_ID, { id: 1, label: "Test Admin" });
    await expect(assignNumber(line2, freeNumber.Number_ID, { id: 1, label: "Test Admin" })).rejects.toMatchObject({
      code: ErrorCode.AssignmentConflict,
    });
  });

  it("conflicts when the line already has an open number assignment, and reassignment closes the old one", async () => {
    const line = await createFundedLine(customerA, 0);
    const n1 = await prisma.phoneNumber.create({
      data: { Phone_Number: `0119${Date.now()}${Math.floor(Math.random() * 90 + 10)}`.slice(0, 11), Number_Status: "Available" },
    });
    await assignNumber(line, n1.Number_ID, { id: 1, label: "Test Admin" });
    const n2 = await prisma.phoneNumber.create({
      data: { Phone_Number: `0129${Date.now()}${Math.floor(Math.random() * 90 + 10)}`.slice(0, 11), Number_Status: "Available" },
    });
    await expect(assignNumber(line, n2.Number_ID, { id: 1, label: "Test Admin" })).rejects.toMatchObject({
      code: ErrorCode.AssignmentConflict,
    });
    // Close the first assignment, then the new one succeeds.
    await prisma.numberAssignment.updateMany({ where: { Line_ID: line, End_Date: null }, data: { End_Date: new Date() } });
    await prisma.phoneNumber.update({ where: { Number_ID: n1.Number_ID }, data: { Number_Status: "Available" } });
    const reassigned = await assignNumber(line, n2.Number_ID, { id: 1, label: "Test Admin" });
    expect(reassigned.End_Date).toBeNull();
    const open = await prisma.numberAssignment.count({ where: { Line_ID: line, End_Date: null } });
    expect(open).toBe(1);
  });

  it("conflicts on SIM assignment for an already active SIM", async () => {
    const line = await createFundedLine(customerA, 0);
    const sim = await prisma.simCard.create({
      data: { ICCID: `8920${Date.now()}${Math.floor(Math.random() * 900 + 100)}`.slice(0, 22), SIM_Type: "Physical", SIM_Status: "Active" },
    });
    await expect(assignSim(line, sim.SIM_ID, { id: 1, label: "Test Admin" })).rejects.toMatchObject({
      code: ErrorCode.AssignmentConflict,
    });
  });
});

describe("B7 + B8: price at charge time and computed balance", () => {
  it("freezes the debit amount historically even after a price change", async () => {
    const lineId = await createFundedLine(customerB, egpToPiastres(50));
    const outcome = await runInTx((tx) => recordUsage({ lineId, serviceTypeId: 1, units: 10 }, tx));
    const debitAmount = outcome.debit!.amount;
    const originalPrice = await prisma.serviceType.findUnique({ where: { Service_Type_ID: 1 } });

    // Change the default price, then verify the historical amount did not move.
    await prisma.serviceType.update({ where: { Service_Type_ID: 1 }, data: { Default_Unit_Price: 9900 } });
    const txn = await prisma.transaction.findUnique({ where: { Transaction_ID: outcome.debit!.transactionId } });
    expect(txn!.Amount).toBe(debitAmount);
    await prisma.serviceType.update({ where: { Service_Type_ID: 1 }, data: { Default_Unit_Price: originalPrice!.Default_Unit_Price } });
  });

  it("computes the balance exactly from Completed transactions", async () => {
    const lineId = await createFundedLine(customerA, egpToPiastres(200));
    const voicePlan = (await prisma.plan.findFirst({ where: { Is_Active: true, Plan_Type: "Voice" }, orderBy: { Plan_Price: "asc" } }))!;
    const recharge = egpToPiastres(200);
    await runInTx((tx) => purchasePlan({ lineId, planId: voicePlan.Plan_ID, tx }));
    await runInTx((tx) => recordUsage({ lineId, serviceTypeId: 1, units: 5 }, tx)); // allowance, free
    const balance = await lineBalance(lineId);
    expect(balance.balance).toBe(recharge - voicePlan.Plan_Price);
  });

  it("an AppError carries the unified code contract", () => {
    const err = new AppError(409, ErrorCode.Conflict, "x");
    expect(err.status).toBe(409);
    expect(err.code).toBe("CONFLICT");
  });
});
