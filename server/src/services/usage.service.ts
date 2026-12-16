import { runInTx } from "../db/tx";
import { AppError, conflict, ErrorCode, notFound } from "../utils/errors";
import { chargePiastres, unitsToMilli } from "../utils/money";
import { usageEventRef } from "../utils/hash";

// Usage recording with B1 (one payer per row), B2 (line consistency) and B7
// (price read at charge time: Extra_Unit_Price of the covering active
// subscription, otherwise Default_Unit_Price; the charged amount is frozen in
// the debit transaction for historical stability).

export interface RecordUsageInput {
  lineId: number;
  serviceTypeId: number;
  units: number; // real units, e.g. 12.5 MB
  network?: string | null;
  occurredAt?: Date;
}

export interface RecordUsageOutcome {
  allowanceRows: Array<{ unitsMilli: number; subscriptionId: number }>;
  debit: { amount: number; transactionId: number; usageId: number; priceSource: "Extra_Unit_Price" | "Default_Unit_Price"; unitPrice: number } | null;
  humanSentence: string;
}

export async function recordUsage(
  input: RecordUsageInput,
  tx: Parameters<Parameters<typeof runInTx>[0]>[0]
): Promise<RecordUsageOutcome> {
  const when = input.occurredAt ?? new Date();
  const unitsMilli = unitsToMilli(input.units);
  if (unitsMilli <= 0) {
    throw new AppError(422, ErrorCode.Validation, "Consumed units must be positive");
  }

  const line = await tx.mobileLine.findUnique({ where: { Line_ID: input.lineId } });
  if (!line) throw notFound("Line not found");

  const service = await tx.serviceType.findUnique({ where: { Service_Type_ID: input.serviceTypeId } });
  if (!service || !service.Is_Active) throw notFound("Service type not found");

  // B2: the covering subscription must be on the same line.
  const subscription = await tx.subscription.findFirst({
    where: {
      Line_ID: input.lineId,
      Subscription_Status: "Active",
      Start_Date: { lte: when },
      End_Date: { gte: when },
    },
    orderBy: { Start_Date: "desc" },
  });

  let allowanceRowUnits = 0;
  let debitUnits = 0;

  if (subscription) {
    const allowance = await tx.planAllowance.findUnique({
      where: { Plan_ID_Service_Type_ID: { Plan_ID: subscription.Plan_ID, Service_Type_ID: input.serviceTypeId } },
    });
    if (allowance) {
      const used = await tx.usageRecord.aggregate({
        where: { Subscription_ID: subscription.Subscription_ID, Service_Type_ID: input.serviceTypeId },
        _sum: { Consumed_Units: true },
      });
      const remaining = allowance.Included_Units - (used._sum.Consumed_Units ?? 0);
      allowanceRowUnits = Math.min(unitsMilli, Math.max(0, remaining));
    }
  }
  debitUnits = unitsMilli - allowanceRowUnits;

  const outcome: RecordUsageOutcome = { allowanceRows: [], debit: null, humanSentence: "" };
  const ref = usageEventRef();

  // B1: one payer per row. The split creates two independent rows when needed.
  if (allowanceRowUnits > 0) {
    const row = await tx.usageRecord.create({
      data: {
        Line_ID: input.lineId,
        Service_Type_ID: input.serviceTypeId,
        Subscription_ID: subscription!.Subscription_ID,
        Usage_Event_Ref: `${ref}-A`,
        Usage_Datetime: when,
        Consumed_Units: allowanceRowUnits,
        Network_Type: input.network ?? null,
      },
    });
    outcome.allowanceRows.push({ unitsMilli: allowanceRowUnits, subscriptionId: row.Subscription_ID! });
  }

  if (debitUnits > 0) {
    // B7: price is read NOW, at charge time.
    let unitPrice: number;
    let source: "Extra_Unit_Price" | "Default_Unit_Price";
    if (subscription) {
      const allowance = await tx.planAllowance.findUnique({
        where: { Plan_ID_Service_Type_ID: { Plan_ID: subscription.Plan_ID, Service_Type_ID: input.serviceTypeId } },
      });
      if (allowance) {
        unitPrice = allowance.Extra_Unit_Price;
        source = "Extra_Unit_Price";
      } else {
        unitPrice = service.Default_Unit_Price;
        source = "Default_Unit_Price";
      }
    } else {
      unitPrice = service.Default_Unit_Price;
      source = "Default_Unit_Price";
    }
    const amount = chargePiastres(debitUnits, unitPrice);

    // Prepaid guard: the computed balance must cover the charge.
    const aggregate = await tx.transaction.groupBy({
      by: ["Transaction_Type"],
      where: { Line_ID: input.lineId, Transaction_Status: "Completed" },
      _sum: { Amount: true },
    });
    const sum = (type: string): number => aggregate.find((a) => a.Transaction_Type === type)?._sum.Amount ?? 0;
    const balance = sum("Recharge") - sum("Plan_Purchase") - sum("Usage_Debit");
    if (balance < amount) {
      throw conflict(ErrorCode.InsufficientBalance, "Balance is not enough for this usage", { balance, required: amount });
    }

    const debitTxn = await tx.transaction.create({
      data: {
        Line_ID: input.lineId,
        Transaction_Type: "Usage_Debit",
        Amount: amount,
        Transaction_Datetime: when,
        Transaction_Status: "Completed",
      },
    });
    const usageRow = await tx.usageRecord.create({
      data: {
        Line_ID: input.lineId,
        Service_Type_ID: input.serviceTypeId,
        Subscription_ID: null,
        Usage_Event_Ref: `${ref}-C`,
        Usage_Datetime: when,
        Consumed_Units: debitUnits,
        Network_Type: input.network ?? null,
      },
    });
    await tx.usageCharge.create({ data: { Usage_ID: usageRow.Usage_ID, Transaction_ID: debitTxn.Transaction_ID } });
    outcome.debit = { amount, transactionId: debitTxn.Transaction_ID, usageId: usageRow.Usage_ID, priceSource: source, unitPrice };
  }

  const unitLabel = service.Unit_Label;
  if (outcome.debit) {
    outcome.humanSentence = `Charged ${(outcome.debit.amount / 100).toFixed(2)} EGP for ${debitUnits / 1000} ${unitLabel} at ${(outcome.debit.unitPrice / 10000).toFixed(4)} EGP per ${unitLabel} (${outcome.debit.priceSource}).`;
  } else {
    outcome.humanSentence = `${allowanceRowUnits / 1000} ${unitLabel} covered by the plan allowance.`;
  }
  return outcome;
}
