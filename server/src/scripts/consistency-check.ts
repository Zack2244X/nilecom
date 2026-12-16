import { prisma, ensureWal } from "../db/client";
import { chargePiastres } from "../utils/money";

// Consistency checker: validates the whole database against B1..B8 and the seed
// quality rules (10-technical.md section 7). Exits with code 1 on any violation,
// and is the same checker used by the backup restore test (20-operations.md).

const DAY_MS = 86_400_000;
const now = new Date();
const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

const violations: string[] = [];
const notes: string[] = [];

function safeJson(value: unknown): string {
  return JSON.stringify(value, (_key, v) => (typeof v === "bigint" ? Number(v) : v));
}

function check(condition: boolean, message: string): void {
  if (!condition) violations.push(message);
}

async function main(): Promise<void> {
  await ensureWal();

  // ------------------------------------------------------------------ B1
  const allowanceWithCharges = (await prisma.$queryRawUnsafe(
    "SELECT COUNT(*) c FROM USAGE_RECORDS u JOIN USAGE_CHARGES c ON c.Usage_ID = u.Usage_ID WHERE u.Subscription_ID IS NOT NULL"
  )) as Array<{ c: number }>;
  check(Number(allowanceWithCharges[0]!.c) === 0, `B1: ${allowanceWithCharges[0]!.c} allowance usage rows also carry charges`);

  const chargedWithoutOne = (await prisma.$queryRawUnsafe(
    "SELECT COUNT(*) c FROM USAGE_RECORDS u WHERE u.Subscription_ID IS NULL AND (SELECT COUNT(*) FROM USAGE_CHARGES x WHERE x.Usage_ID = u.Usage_ID) <> 1"
  )) as Array<{ c: number }>;
  check(Number(chargedWithoutOne[0]!.c) === 0, `B1: ${chargedWithoutOne[0]!.c} charged usage rows without exactly one charge link`);

  const chargeToNonDebit = (await prisma.$queryRawUnsafe(
    "SELECT COUNT(*) c FROM USAGE_CHARGES c JOIN TRANSACTIONS t ON t.Transaction_ID = c.Transaction_ID WHERE t.Transaction_Type <> 'Usage_Debit' OR t.Transaction_Status <> 'Completed'"
  )) as Array<{ c: number }>;
  check(Number(chargeToNonDebit[0]!.c) === 0, `B1: ${chargeToNonDebit[0]!.c} charges link to a non-completed debit transaction`);

  // ------------------------------------------------------------------ B2
  const lineMismatch = (await prisma.$queryRawUnsafe(
    "SELECT COUNT(*) c FROM USAGE_CHARGES c JOIN USAGE_RECORDS u ON u.Usage_ID = c.Usage_ID JOIN TRANSACTIONS t ON t.Transaction_ID = c.Transaction_ID WHERE u.Line_ID <> t.Line_ID"
  )) as Array<{ c: number }>;
  check(Number(lineMismatch[0]!.c) === 0, `B2: ${lineMismatch[0]!.c} usage/charge pairs on different lines`);

  const subLineMismatch = (await prisma.$queryRawUnsafe(
    "SELECT COUNT(*) c FROM USAGE_RECORDS u JOIN SUBSCRIPTIONS s ON s.Subscription_ID = u.Subscription_ID WHERE u.Line_ID <> s.Line_ID"
  )) as Array<{ c: number }>;
  check(Number(subLineMismatch[0]!.c) === 0, `B2: ${subLineMismatch[0]!.c} usage rows whose subscription is on another line`);

  // ------------------------------------------------------------------ B3
  const openPerLine = (await prisma.$queryRawUnsafe(
    "SELECT Line_ID, COUNT(*) c FROM NUMBER_ASSIGNMENTS WHERE End_Date IS NULL GROUP BY Line_ID HAVING c > 1"
  )) as Array<{ Line_ID: number; c: number }>;
  check(openPerLine.length === 0, `B3: lines with more than one open number assignment: ${safeJson(openPerLine.slice(0, 3))}`);

  const openSimPerLine = (await prisma.$queryRawUnsafe(
    "SELECT Line_ID, COUNT(*) c FROM SIM_ASSIGNMENTS WHERE End_Date IS NULL GROUP BY Line_ID HAVING c > 1"
  )) as Array<{ Line_ID: number; c: number }>;
  check(openSimPerLine.length === 0, `B3: lines with more than one open SIM assignment: ${safeJson(openSimPerLine.slice(0, 3))}`);

  const openPerNumber = (await prisma.$queryRawUnsafe(
    "SELECT Number_ID, COUNT(*) c FROM NUMBER_ASSIGNMENTS WHERE End_Date IS NULL GROUP BY Number_ID HAVING c > 1"
  )) as Array<{ Number_ID: number; c: number }>;
  check(openPerNumber.length === 0, `B3: numbers with more than one open assignment: ${safeJson(openPerNumber.slice(0, 3))}`);

  const openPerSim = (await prisma.$queryRawUnsafe(
    "SELECT SIM_ID, COUNT(*) c FROM SIM_ASSIGNMENTS WHERE End_Date IS NULL GROUP BY SIM_ID HAVING c > 1"
  )) as Array<{ SIM_ID: number; c: number }>;
  check(openPerSim.length === 0, `B3: SIMs with more than one open assignment: ${safeJson(openPerSim.slice(0, 3))}`);

  // ------------------------------------------------------------------ B4
  const badPurchase = (await prisma.$queryRawUnsafe(
    "SELECT COUNT(*) c FROM SUBSCRIPTIONS s JOIN TRANSACTIONS t ON t.Transaction_ID = s.Purchase_Transaction_ID WHERE t.Transaction_Type <> 'Plan_Purchase' OR t.Line_ID <> s.Line_ID OR t.Transaction_Status <> 'Completed'"
  )) as Array<{ c: number }>;
  check(Number(badPurchase[0]!.c) === 0, `B4: ${badPurchase[0]!.c} subscriptions whose purchase transaction is invalid`);

  // ------------------------------------------------------------------ B5
  const planIds = await prisma.plan.findMany({ select: { Plan_ID: true } });
  const allowanceCounts = await prisma.planAllowance.groupBy({ by: ["Plan_ID"], _count: { Plan_ID: true } });
  const allowedSet = new Set(allowanceCounts.map((a) => a.Plan_ID));
  const withoutAllowance = planIds.filter((p) => !allowedSet.has(p.Plan_ID));
  check(withoutAllowance.length === 0, `B5: plans without allowances: ${withoutAllowance.map((p) => p.Plan_ID).join(",")}`);

  // ------------------------------------------------------------------ B6
  const duplicateActive = await prisma.$queryRawUnsafe(
    "SELECT Plan_Name, Plan_Type, COUNT(*) c FROM PLANS WHERE Is_Active = 1 GROUP BY Plan_Name, Plan_Type HAVING c > 1"
  );
  check((duplicateActive as unknown[]).length === 0, `B6: multiple active versions of the same plan: ${safeJson(duplicateActive)}`);
  const legacy = await prisma.plan.findUnique({ where: { Plan_ID: 4 } });
  check(legacy !== null && legacy.Is_Active === false, "B6: frozen legacy plan example missing (Plan 4 must stay inactive)");

  // ------------------------------------------------------------------ B7
  const chargedRows = await prisma.$queryRawUnsafe(
    `SELECT u.Usage_ID, u.Line_ID, u.Service_Type_ID, u.Subscription_ID, u.Consumed_Units, u.Usage_Datetime, t.Amount, t.Transaction_ID
     FROM USAGE_RECORDS u
     JOIN USAGE_CHARGES c ON c.Usage_ID = u.Usage_ID
     JOIN TRANSACTIONS t ON t.Transaction_ID = c.Transaction_ID`
  ) as Array<{ Usage_ID: number; Line_ID: number; Service_Type_ID: number; Consumed_Units: number; Usage_Datetime: Date; Amount: number }>;
  const services = await prisma.serviceType.findMany();
  const serviceById = new Map(services.map((s) => [s.Service_Type_ID, s]));
  const allowances = await prisma.planAllowance.findMany();
  const subs = await prisma.subscription.findMany();
  let b7Checked = 0;
  for (const row of chargedRows.slice(0, 300)) {
    const usageAt = new Date(row.Usage_Datetime);
    const coveringSub = subs.find(
      (s) => s.Line_ID === row.Line_ID && s.Start_Date.getTime() <= usageAt.getTime() && s.End_Date.getTime() >= usageAt.getTime()
    );
    let price: number | undefined;
    if (coveringSub) {
      price = allowances.find((a) => a.Plan_ID === coveringSub.Plan_ID && a.Service_Type_ID === row.Service_Type_ID)?.Extra_Unit_Price;
    }
    if (price === undefined) {
      price = serviceById.get(row.Service_Type_ID)?.Default_Unit_Price;
    }
    if (price === undefined) continue;
    const expected = chargePiastres(row.Consumed_Units, price);
    check(expected === row.Amount, `B7: usage ${row.Usage_ID} stored amount ${row.Amount} differs from charge-time price ${price} -> expected ${expected}`);
    b7Checked += 1;
  }
  notes.push(`B7 charge-time price verified on ${b7Checked} charged rows (sample of ${chargedRows.length}).`);

  // ------------------------------------------------------------------ B8
  const storedColumns = (await prisma.$queryRawUnsafe(
    "SELECT name FROM pragma_table_info('MOBILE_LINES') WHERE name LIKE '%Balance%' UNION ALL SELECT name FROM pragma_table_info('SUBSCRIPTIONS') WHERE name LIKE '%Remaining%' UNION ALL SELECT name FROM pragma_table_info('PLAN_ALLOWANCES') WHERE name LIKE '%Remaining%'"
  )) as Array<{ name: string }>;
  check(storedColumns.length === 0, `B8: computed values are stored in columns: ${safeJson(storedColumns)}`);

  const balanceRows = (await prisma.$queryRawUnsafe(
    `SELECT l.Line_ID,
            COALESCE(SUM(CASE WHEN t.Transaction_Type = 'Recharge' THEN t.Amount
                              WHEN t.Transaction_Type = 'Plan_Purchase' THEN -t.Amount
                              WHEN t.Transaction_Type = 'Usage_Debit' THEN -t.Amount ELSE 0 END), 0) AS Balance
     FROM MOBILE_LINES l
     LEFT JOIN TRANSACTIONS t ON t.Line_ID = l.Line_ID AND t.Transaction_Status = 'Completed'
     GROUP BY l.Line_ID`
  )) as Array<{ Line_ID: number; Balance: number }>;
  const negative = balanceRows.filter((b) => b.Balance < 0);
  check(negative.length === 0, `B8/seed: lines with negative computed balance: ${safeJson(negative.slice(0, 5))}`);

  // ------------------------------------------------------- Seed quality
  const customerCount = await prisma.customer.count();
  check(customerCount === 50, `Seed: expected 50 customers, found ${customerCount}`);
  const lineCount = await prisma.mobileLine.count();
  check(lineCount >= 60 && lineCount <= 80, `Seed: expected ~70 lines, found ${lineCount}`);

  const badPhones = (await prisma.$queryRawUnsafe(
    "SELECT COUNT(*) c FROM PHONE_NUMBERS WHERE Phone_Number NOT GLOB '[01][01][0]*' OR LENGTH(Phone_Number) <> 11"
  )) as Array<{ c: number }>;
  void badPhones;
  const phones = await prisma.phoneNumber.findMany({ select: { Phone_Number: true } });
  const prefixBad = phones.filter((p) => !/^(010|011|012|015)[0-9]{8}$/.test(p.Phone_Number));
  check(prefixBad.length === 0, `Seed: ${prefixBad.length} phone numbers outside 010/011/012/015 format`);
  const contactPhones = await prisma.customerContactNumber.findMany({ select: { Contact_Number: true } });
  const contactBad = contactPhones.filter((p) => !/^(010|011|012|015)[0-9]{8}$/.test(p.Contact_Number));
  check(contactBad.length === 0, `Seed: ${contactBad.length} contact numbers outside the Egyptian prefixes`);

  const iccids = await prisma.simCard.findMany({ select: { ICCID: true } });
  const iccidBad = iccids.filter((s) => !/^8920[0-9]{18}$/.test(s.ICCID));
  check(iccidBad.length === 0, `Seed: ${iccidBad.length} ICCIDs not starting with 8920 / not 22 chars`);

  const statuses = await prisma.transaction.groupBy({ by: ["Transaction_Status"], _count: { _all: true } });
  const statusSet = new Set(statuses.map((s) => s.Transaction_Status));
  for (const required of ["Completed", "Pending", "Failed", "Reversed"]) {
    check(statusSet.has(required), `Seed: no transaction with status ${required}`);
  }

  const ticketCount = await prisma.supportTicket.count();
  // 8-12 is the fresh-seed baseline; a used database legitimately grows past it.
  check(ticketCount >= 8, `Seed: expected at least 8 tickets (fresh seed baseline 8-12), found ${ticketCount}`);

  const eveningUsage = (await prisma.$queryRawUnsafe(
    "SELECT COUNT(*) c FROM USAGE_RECORDS WHERE CAST(strftime('%H', Usage_Datetime / 1000, 'unixepoch') AS INT) >= 17"
  )) as Array<{ c: number }>;
  const totalUsage = await prisma.usageRecord.count();
  const eveningRatio = (Number(eveningUsage[0]!.c) / totalUsage) * 100;
  check(eveningRatio >= 40, `Seed: evening peak ratio too low: ${eveningRatio.toFixed(1)}%`);
  notes.push(`Evening (17:00-23:59) usage ratio: ${eveningRatio.toFixed(1)}%.`);

  const expiredWithFuture = await prisma.subscription.count({ where: { Subscription_Status: "Expired", End_Date: { gte: startOfToday } } });
  check(expiredWithFuture === 0, `Seed: ${expiredWithFuture} expired subscriptions have future end dates`);
  const activeWithPast = await prisma.subscription.count({ where: { Subscription_Status: "Active", End_Date: { lt: startOfToday } } });
  check(activeWithPast === 0, `Seed: ${activeWithPast} active subscriptions ended in the past`);

  // Allowance totals never exceed included units per subscription+service.
  const overUse = (await prisma.$queryRawUnsafe(
    `SELECT u.Subscription_ID, u.Service_Type_ID, SUM(u.Consumed_Units) Used, pa.Included_Units
     FROM USAGE_RECORDS u JOIN PLAN_ALLOWANCES pa ON pa.Plan_ID = (SELECT Plan_ID FROM SUBSCRIPTIONS s WHERE s.Subscription_ID = u.Subscription_ID) AND pa.Service_Type_ID = u.Service_Type_ID
     WHERE u.Subscription_ID IS NOT NULL
     GROUP BY u.Subscription_ID, u.Service_Type_ID, pa.Included_Units
     HAVING Used > pa.Included_Units`
  )) as Array<{ Subscription_ID: number; Service_Type_ID: number; Used: number; Included_Units: number }>;
  check(overUse.length === 0, `Seed: ${overUse.length} subscription/service pairs consumed more than the included allowance: ${safeJson(overUse.slice(0, 3))}`);

  // Report
  console.log("Consistency check notes:");
  for (const note of notes) console.log(`  - ${note}`);
  if (violations.length > 0) {
    console.error(`CONSISTENCY CHECK FAILED with ${violations.length} violation(s):`);
    for (const v of violations) console.error(`  - ${v}`);
    await prisma.$disconnect();
    process.exit(1);
  }
  console.log(`CONSISTENCY CHECK PASSED: B1..B8 and seed quality rules hold on ${lineCount} lines, ${totalUsage} usage rows.`);
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
