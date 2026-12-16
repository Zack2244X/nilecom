import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/utils/password";
import { chargePiastres, egpToPiastres, egpToUnitPrice } from "../src/utils/money";

// Nile Telecom realistic seed (10-technical.md section 7):
// 50 fully synthetic Egyptian customers, ~70 lines, numbers in the real Egyptian
// prefixes (010/011/012/015) with random tails (no real known numbers), ICCIDs
// starting with 8920, six months of usage with an evening peak, transactions in
// all four statuses, and 10 tickets with update chains. Everything complies with
// B1..B8 from generation time; the balance is computed, never stored.

const prisma = new PrismaClient();

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261216);
const rand = (min: number, max: number): number => min + Math.floor(rng() * (max - min + 1));
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)] as T;
const chance = (p: number): boolean => rng() < p;

const DAY_MS = 86_400_000;
const now = new Date();
const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
const daysAgo = (n: number): Date => new Date(startOfToday.getTime() - n * DAY_MS);

const HOUR_WEIGHTS: Array<[number, number]> = [
  [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1],
  [6, 2], [7, 4], [8, 6], [9, 7], [10, 7], [11, 7],
  [12, 8], [13, 8], [14, 8], [15, 8], [16, 9],
  [17, 11], [18, 13], [19, 14], [20, 13], [21, 12], [22, 10], [23, 7],
];
function pickWeightedHour(): number {
  const total = HOUR_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let x = rng() * total;
  for (const [hour, weight] of HOUR_WEIGHTS) {
    x -= weight;
    if (x <= 0) return hour;
  }
  return 20;
}

const atTime = (day: Date): Date => {
  const hour = pickWeightedHour();
  const minute = rand(0, 59);
  const base = new Date(day.getTime() + hour * 3600_000 + minute * 60_000);
  return base <= now ? base : new Date(now.getTime() - rand(1, 5) * 60_000);
};

const CUSTOMER_NAMES = [
  "Ahmed Mohamed Sabry", "Mona Ibrahim El-Sayed", "Kareem Hassan Mostafa", "Salma Mahmoud Nabil",
  "Tarek Youssef Mansour", "Dina Samir Abdel-Aziz", "Mahmoud Farouk El-Sharkawy", "Reem Alaa Eldin Mansour",
  "Amr Mohamed Abdel-Fattah", "Sara Hossam Eldin Fahmy", "Khaled Anwar Abdel-Latif", "Heba Youssry Abdel-Hamid",
  "Islam Reda El-Sherbiny", "Menna Allah Tarek Sobhy", "Sherif Waleed Kadry", "Nagwa Hatem Abdel-Salam",
  "Wael Montaser El-Sayed", "Yasmin Ashraf El-Adly", "Hamdy Mahmoud El-Sayed", "Rania Ashraf Abdel-Rahman",
  "Mohamed Emad Eldin Rashad", "Passant Sherif Abdel-Azim", "Ahmed Nabil Abdel-Wahab", "Sondos Ayman Ramadan",
  "Tamer Fouad El-Demerdash", "Aya Mohamed El-Husseiny", "Bassem Gamal Abdel-Moneim", "Shaimaa Adel El-Mahallawy",
  "Ahmed Khaled Ibrahim", "Nour Eldin Hany Salah", "Mai Hosny Abdel-Halim", "Ramy Sabry Abdel-Maqsoud",
  "Marwa Abdel-Maqsoud Younes", "Haytham Sabry El-Gharably", "Doaa Wagdy Abdel-Nabi", "Karim Naguib Salama",
  "Injy Amr El-Deeb", "Alaa Eldin Mohamed Mansour", "Nahed Sobhy Abdel-Al", "Belal Mahmoud Roushdy",
  "Farah Wael El-Shinnawy", "Mostafa Kamel El-Banna", "Rana Mohamed El-Borolossy", "Hazem Sami Abdel-Rahim",
  "Marwa Ayman Salah Eldin", "Ola Mohamed El-Shafei", "Sherine Hossam Farid", "Ibrahim Adel Zaky",
  "Mahmoud Saber El-Naggar", "Rola Tarek El-Sabbagh",
] as const;

const GOVERNORATES: Array<[string, string]> = [
  ["Cairo", "Cairo"], ["Giza", "Giza"], ["Alexandria", "Alexandria"], ["Qalyubia", "Banha"],
  ["Dakahlia", "Mansoura"], ["Gharbia", "Tanta"], ["Sharqia", "Zagazig"], ["Monufia", "Shebin El-Kom"],
  ["Beheira", "Damanhour"], ["Kafr El Sheikh", "Kafr El Sheikh"], ["Damietta", "Damietta"],
  ["Port Said", "Port Said"], ["Ismailia", "Ismailia"], ["Suez", "Suez"], ["Fayoum", "Fayoum"],
  ["Beni Suef", "Beni Suef"], ["Minya", "Minya"], ["Asyut", "Asyut"], ["Sohag", "Sohag"],
  ["Qena", "Qena"], ["Luxor", "Luxor"], ["Aswan", "Aswan"], ["Matrouh", "Marsa Matrouh"],
  ["North Sinai", "Arish"], ["South Sinai", "El Tor"], ["Red Sea", "Hurghada"],
] as const;

const STREETS = [
  "Abbas El Akkad St", "Gameat El Dowal St", "Nasr St", "Port Said St", "El Geish St",
  "Corniche El Nil St", "Ramses St", "Talaat Harb St", "El Hosary St", "Salah Salem St",
  "Mustafa Kamel St", "Fawzy Moalem St", "Sudan St", "Baghdad St",
] as const;

const RECHARGE_METHODS = ["Cash", "Card", "Voucher", "Wallet", "Bank_Transfer"] as const;
const NETWORKS = ["4G", "5G", "3G", null] as const;
const PHONE_PREFIXES = ["010", "011", "012", "015"] as const;

const usedPhones = new Set<string>();
function generatePhone(): string {
  for (;;) {
    const phone = `${pick(PHONE_PREFIXES)}${String(rand(0, 99999999)).padStart(8, "0")}`;
    if (!usedPhones.has(phone)) {
      usedPhones.add(phone);
      return phone;
    }
  }
}

const usedIccids = new Set<string>();
function generateIccid(): string {
  for (;;) {
    let tail = "";
    while (tail.length < 18) tail += Math.floor(rng() * 1e10).toString().padStart(10, "0");
    const iccid = `8920${tail.slice(0, 18)}`;
    if (!usedIccids.has(iccid)) {
      usedIccids.add(iccid);
      return iccid;
    }
  }
}

const usedNationalIds = new Set<string>();
function generateNationalId(): string {
  for (;;) {
    const year = rand(1965, 2003);
    const id = `2${String(year % 100).padStart(2, "0")}${String(rand(1, 12)).padStart(2, "0")}${String(rand(1, 28)).padStart(2, "0")}0${String(rand(0, 9999)).padStart(4, "0")}`;
    if (!usedNationalIds.has(id)) {
      usedNationalIds.add(id);
      return id;
    }
  }
}

function slugify(name: string, index: number): string {
  return (
    name
      .toLowerCase()
      .replace(/el-/g, "el")
      .replace(/[^a-z ]/g, "")
      .trim()
      .replace(/\s+/g, ".") + index
  );
}

let serialCounter = 0;
function rechargeSerial(): string {
  serialCounter += 1;
  return `RC-2026-${String(serialCounter).padStart(6, "0")}`;
}

let eventCounter = 0;
function usageEventRef(day: Date): string {
  eventCounter += 1;
  const stamp = day.toISOString().slice(0, 10).replace(/-/g, "");
  return `EVT-${stamp}-${String(eventCounter).padStart(6, "0")}`;
}

type MoneyEvent =
  | { date: Date; kind: "Purchase"; amount: number; subKey: string }
  | { date: Date; kind: "Debit"; amount: number; ref: string; serviceTypeId: number }
  | { date: Date; kind: "Recharge"; amount: number; status: string; method: string };

async function main(): Promise<void> {
  console.log("Seeding Nile Telecom realistic demo data...");
  const adminHash = await hashPassword("Admin@12345");
  const customerHash = await hashPassword("Customer@12345");

  await prisma.$executeRawUnsafe("DELETE FROM TICKET_UPDATES");
  await prisma.$executeRawUnsafe("DELETE FROM SUPPORT_TICKETS");
  await prisma.$executeRawUnsafe("DELETE FROM USAGE_CHARGES");
  await prisma.$executeRawUnsafe("DELETE FROM USAGE_RECORDS");
  await prisma.$executeRawUnsafe("DELETE FROM SUBSCRIPTIONS");
  await prisma.$executeRawUnsafe("DELETE FROM TRANSACTIONS");
  await prisma.$executeRawUnsafe("DELETE FROM NUMBER_ASSIGNMENTS");
  await prisma.$executeRawUnsafe("DELETE FROM SIM_ASSIGNMENTS");
  await prisma.$executeRawUnsafe("DELETE FROM MOBILE_LINES");
  await prisma.$executeRawUnsafe("DELETE FROM PHONE_NUMBERS");
  await prisma.$executeRawUnsafe("DELETE FROM SIM_CARDS");
  await prisma.$executeRawUnsafe("DELETE FROM PLAN_ALLOWANCES");
  await prisma.$executeRawUnsafe("DELETE FROM PLANS");
  await prisma.$executeRawUnsafe("DELETE FROM SERVICE_TYPES");
  await prisma.$executeRawUnsafe("DELETE FROM CUSTOMER_CONTACT_NUMBERS");
  await prisma.$executeRawUnsafe("DELETE FROM CUSTOMERS");
  await prisma.$executeRawUnsafe("DELETE FROM EMPLOYEES");
  await prisma.$executeRawUnsafe("DELETE FROM BRANCHES");
  await prisma.$executeRawUnsafe("DELETE FROM Audit_Logs");
  await prisma.$executeRawUnsafe("DELETE FROM Idempotency_Keys");
  await prisma.$executeRawUnsafe("DELETE FROM Auth_Sessions");

  await prisma.BRANCHES.createMany({
    data: [
      { Branch_ID: 1, Branch_Name: "Mohandessin Branch", City: "Giza", Address_Line: "12 Gameat El Dowal El Arabeya St, Mohandessin", Phone_Number: "0233456789" },
      { Branch_ID: 2, Branch_Name: "Smouha Branch", City: "Alexandria", Address_Line: "45 Victor Emanuel Square, Smouha", Phone_Number: "0342567890" },
      { Branch_ID: 3, Branch_Name: "Nasr City Branch", City: "Cairo", Address_Line: "88 Makram Ebeid St, Nasr City", Phone_Number: "0222745612" },
    ],
  });

  await prisma.EMPLOYEES.createMany({
    data: [
      { Employee_ID: 1, Branch_ID: 1, Full_Name: "Hoda Abdel-Rahman Fathy", Phone_Number: "01000112233", Job_Role: "Branch Manager", Hire_Date: daysAgo(2600), Employee_Status: "Active", Email: "admin@niletelecom.example", Password_Hash: adminHash },
      { Employee_ID: 2, Branch_ID: 1, Full_Name: "Mostafa Adel Kamal", Phone_Number: "01111223344", Job_Role: "Customer Service Agent", Hire_Date: daysAgo(1600), Employee_Status: "Active", Email: "mostafa.kamal@niletelecom.example", Password_Hash: adminHash },
      { Employee_ID: 3, Branch_ID: 2, Full_Name: "Nourhan Tarek Zaki", Phone_Number: "01222334455", Job_Role: "Sales Representative", Hire_Date: daysAgo(1400), Employee_Status: "Active", Email: "nourhan.zaki@niletelecom.example", Password_Hash: adminHash },
      { Employee_ID: 4, Branch_ID: 3, Full_Name: "Omar Sherif Hassan", Phone_Number: "01511223344", Job_Role: "Technical Support", Hire_Date: daysAgo(1900), Employee_Status: "On_Leave", Email: "omar.hassan@niletelecom.example", Password_Hash: adminHash },
      { Employee_ID: 5, Branch_ID: 3, Full_Name: "Yasser Gamal Eldin", Job_Role: "Sales Representative", Hire_Date: daysAgo(2500), Employee_Status: "Terminated", Email: "yasser.gamal@niletelecom.example", Password_Hash: adminHash },
    ],
  });

  await prisma.SERVICE_TYPES.createMany({
    data: [
      { Service_Type_ID: 1, Service_Name: "Voice Minutes", Unit_Label: "minute", Default_Unit_Price: egpToUnitPrice(0.15), Is_Active: true },
      { Service_Type_ID: 2, Service_Name: "SMS", Unit_Label: "SMS", Default_Unit_Price: egpToUnitPrice(0.25), Is_Active: true },
      { Service_Type_ID: 3, Service_Name: "Data MB", Unit_Label: "MB", Default_Unit_Price: egpToUnitPrice(0.02), Is_Active: true },
      { Service_Type_ID: 4, Service_Name: "International Minutes", Unit_Label: "minute", Default_Unit_Price: egpToUnitPrice(3.5), Is_Active: false },
    ],
  });

  await prisma.PLANS.createMany({
    data: [
      { Plan_ID: 1, Plan_Name: "Nile Talk 300", Plan_Type: "Voice", Plan_Price: egpToPiastres(45), Validity_Days: 30, Is_Active: true },
      { Plan_ID: 2, Plan_Name: "Nile Data 2000", Plan_Type: "Data", Plan_Price: egpToPiastres(60), Validity_Days: 30, Is_Active: true },
      { Plan_ID: 3, Plan_Name: "Nile Super Combo", Plan_Type: "Bundle", Plan_Price: egpToPiastres(120), Validity_Days: 30, Is_Active: true },
      { Plan_ID: 4, Plan_Name: "Nile Talk 300 (Legacy)", Plan_Type: "Voice", Plan_Price: egpToPiastres(35), Validity_Days: 30, Is_Active: false },
      { Plan_ID: 5, Plan_Name: "Nile Data 5000", Plan_Type: "Data", Plan_Price: egpToPiastres(90), Validity_Days: 30, Is_Active: true },
      { Plan_ID: 6, Plan_Name: "Nile Combo Mini", Plan_Type: "Bundle", Plan_Price: egpToPiastres(65), Validity_Days: 30, Is_Active: true },
    ],
  });

  await prisma.PLAN_ALLOWANCES.createMany({
    data: [
      { Plan_ID: 1, Service_Type_ID: 1, Included_Units: 300_000, Extra_Unit_Price: egpToUnitPrice(0.12) },
      { Plan_ID: 1, Service_Type_ID: 2, Included_Units: 100_000, Extra_Unit_Price: egpToUnitPrice(0.2) },
      { Plan_ID: 2, Service_Type_ID: 3, Included_Units: 2_000_000, Extra_Unit_Price: egpToUnitPrice(0.012) },
      { Plan_ID: 2, Service_Type_ID: 2, Included_Units: 50_000, Extra_Unit_Price: egpToUnitPrice(0.22) },
      { Plan_ID: 3, Service_Type_ID: 1, Included_Units: 500_000, Extra_Unit_Price: egpToUnitPrice(0.1) },
      { Plan_ID: 3, Service_Type_ID: 2, Included_Units: 200_000, Extra_Unit_Price: egpToUnitPrice(0.15) },
      { Plan_ID: 3, Service_Type_ID: 3, Included_Units: 5_000_000, Extra_Unit_Price: egpToUnitPrice(0.01) },
      { Plan_ID: 4, Service_Type_ID: 1, Included_Units: 300_000, Extra_Unit_Price: egpToUnitPrice(0.1) },
      { Plan_ID: 5, Service_Type_ID: 3, Included_Units: 5_000_000, Extra_Unit_Price: egpToUnitPrice(0.008) },
      { Plan_ID: 5, Service_Type_ID: 1, Included_Units: 100_000, Extra_Unit_Price: egpToUnitPrice(0.13) },
      { Plan_ID: 6, Service_Type_ID: 1, Included_Units: 200_000, Extra_Unit_Price: egpToUnitPrice(0.12) },
      { Plan_ID: 6, Service_Type_ID: 2, Included_Units: 100_000, Extra_Unit_Price: egpToUnitPrice(0.18) },
      { Plan_ID: 6, Service_Type_ID: 3, Included_Units: 1_500_000, Extra_Unit_Price: egpToUnitPrice(0.015) },
    ],
  });

  // 50 customers with contacts.
  for (let i = 0; i < CUSTOMER_NAMES.length; i += 1) {
    const name = CUSTOMER_NAMES[i] as string;
    const [city, governorate] = pick(GOVERNORATES);
    const birthYear = rand(1965, 2003);
    await prisma.CUSTOMERS.create({
      data: {
        Customer_ID: i + 1,
        National_ID: generateNationalId(),
        Full_Name: name,
        Date_Of_Birth: new Date(Date.UTC(birthYear, rand(0, 11), rand(1, 28))),
        Email: chance(0.9) ? `${slugify(name, i + 1)}@example.com` : null,
        Street: chance(0.85) ? `${rand(1, 120)} ${pick(STREETS)}` : null,
        City: city,
        Governorate: governorate,
        Customer_Status: chance(0.9) ? "Active" : chance(0.5) ? "Suspended" : "Closed",
        Registration_Date: daysAgo(rand(30, 1500)),
        Password_Hash: customerHash,
      },
    });
    const contactCount = rand(1, 2);
    for (let c = 0; c < contactCount; c += 1) {
      await prisma.CUSTOMER_CONTACT_NUMBERS.create({
        data: { Customer_ID: i + 1, Contact_Number: generatePhone() },
      });
    }
  }

  // Inventory: 150 numbers and 90 SIMs.
  const numbers: Array<{ Number_ID: number; Phone_Number: string; Number_Status: string }> = [];
  for (let i = 1; i <= 200; i += 1) {
    numbers.push({ Number_ID: i, Phone_Number: generatePhone(), Number_Status: "Available" });
  }
  await prisma.PHONE_NUMBERS.createMany({ data: numbers });

  const sims: Array<{ SIM_ID: number; ICCID: string; SIM_Type: string; SIM_Status: string; Activation_Date: Date | null }> = [];
  for (let i = 1; i <= 110; i += 1) {
    const status = i <= 95 ? "Available" : i <= 103 ? "Suspended" : "Retired";
    sims.push({
      SIM_ID: i,
      ICCID: generateIccid(),
      SIM_Type: chance(0.7) ? "Physical" : "eSIM",
      SIM_Status: status,
      Activation_Date: status !== "Available" ? daysAgo(rand(30, 700)) : null,
    });
  }
  await prisma.SIM_CARDS.createMany({ data: sims });

  const allPlans = await prisma.PLANS.findMany({ include: { Allowances: true } });
  const planById = new Map(allPlans.map((p) => [p.Plan_ID, p]));
  const activePlanIds = [1, 2, 3, 5, 6];
  const defaultService = await prisma.SERVICE_TYPES.findMany();

  let numberCursor = 0;
  let simCursor = 0;
  let lineId = 0;
  const allUsageRows: Array<{
    ref: string; Line_ID: number; Service_Type_ID: number; Subscription_ID: number | null;
    Usage_Datetime: Date; Consumed_Units: number; Network_Type: string | null;
  }> = [];
  const chargeByRef = new Map<string, { amount: number; date: Date; lineId: number; txnId?: number }>();

  for (let customerId = 1; customerId <= CUSTOMER_NAMES.length; customerId += 1) {
    if (lineId >= 70) break;
    const lineCount = Math.min(rand(1, 2) + (chance(0.25) ? 1 : 0), 70 - lineId);
    for (let l = 0; l < lineCount; l += 1) {
      lineId += 1;
      const lineStatus = chance(0.88) ? "Active" : chance(0.6) ? "Suspended" : "Deactivated";
      const activation = daysAgo(rand(40, 900));
      await prisma.MOBILE_LINES.create({
        data: {
          Line_ID: lineId,
          Customer_ID: customerId,
          Line_Status: lineStatus,
          Activation_Date: activation,
          Deactivation_Date: lineStatus === "Deactivated" ? daysAgo(rand(5, 40)) : null,
        },
      });

      // B3: one open assignment per line, number and SIM.
      const number = numbers[numberCursor] as { Number_ID: number; Phone_Number: string };
      numberCursor += 1;
      const sim = sims[simCursor] as { SIM_ID: number; ICCID: string };
      simCursor += 1;
      await prisma.NUMBER_ASSIGNMENTS.create({
        data: { Line_ID: lineId, Number_ID: number.Number_ID, Start_Date: activation },
      });
      await prisma.SIM_ASSIGNMENTS.create({
        data: { Line_ID: lineId, SIM_ID: sim.SIM_ID, Start_Date: activation },
      });
      await prisma.PHONE_NUMBERS.update({
        where: { Number_ID: number.Number_ID },
        data: { Number_Status: lineStatus === "Deactivated" ? "Retired" : "Assigned" },
      });
      await prisma.SIM_CARDS.update({
        where: { SIM_ID: sim.SIM_ID },
        data: {
          SIM_Status: lineStatus === "Deactivated" ? "Retired" : "Active",
          Activation_Date: sim.Activation_Date ?? activation,
        },
      });

      const events: MoneyEvent[] = [];

      // Subscription periods over the last six months.
      interface Period { subId: number; planId: number; start: Date; end: Date }
      const periods: Period[] = [];
      const periodCount = rand(2, 4);
      let cursor = daysAgo(rand(150, 175));
      for (let p = 0; p < periodCount; p += 1) {
        const plan = planById.get(pick(activePlanIds))!;
        const end = new Date(cursor.getTime() + plan.Validity_Days * DAY_MS);
        if (cursor.getTime() >= now.getTime() - 2 * DAY_MS) break;
        const txn = await prisma.TRANSACTIONS.create({
          data: {
            Line_ID: lineId,
            Transaction_Type: "Plan_Purchase",
            Amount: plan.Plan_Price,
            Transaction_Datetime: cursor,
            Payment_Method: "Wallet",
            Transaction_Status: "Completed",
          },
        });
        const sub = await prisma.SUBSCRIPTIONS.create({
          data: {
            Line_ID: lineId,
            Plan_ID: plan.Plan_ID,
            Purchase_Transaction_ID: txn.Transaction_ID,
            Start_Date: cursor,
            End_Date: end,
            Subscription_Status: end.getTime() > now.getTime() ? "Active" : "Expired",
          },
        });
        periods.push({ subId: sub.Subscription_ID, planId: plan.Plan_ID, start: cursor, end });
        events.push({ date: cursor, kind: "Purchase", amount: plan.Plan_Price, subKey: `SUB-${sub.Subscription_ID}` });
        cursor = end;
        if (cursor.getTime() > now.getTime() - 2 * DAY_MS) break;
      }

      // Most active lines keep a currently running subscription (end date in the future).
      const hasActivePeriod = periods.some((p) => p.end.getTime() > now.getTime());
      const lineRunnable = lineStatus !== "Deactivated";
      if (!hasActivePeriod && lineRunnable && chance(0.92)) {
        const plan = planById.get(pick(activePlanIds))!;
        const start = daysAgo(rand(3, 25));
        const end = new Date(start.getTime() + plan.Validity_Days * DAY_MS);
        const txn = await prisma.TRANSACTIONS.create({
          data: {
            Line_ID: lineId,
            Transaction_Type: "Plan_Purchase",
            Amount: plan.Plan_Price,
            Transaction_Datetime: start,
            Payment_Method: "Wallet",
            Transaction_Status: "Completed",
          },
        });
        const sub = await prisma.SUBSCRIPTIONS.create({
          data: {
            Line_ID: lineId,
            Plan_ID: plan.Plan_ID,
            Purchase_Transaction_ID: txn.Transaction_ID,
            Start_Date: start,
            End_Date: end,
            Subscription_Status: "Active",
          },
        });
        periods.push({ subId: sub.Subscription_ID, planId: plan.Plan_ID, start, end });
        events.push({ date: start, kind: "Purchase", amount: plan.Plan_Price, subKey: `SUB-${sub.Subscription_ID}` });
      }

      // Usage per period: allowance-covered rows (B1) and overage debits (B7 extra price).
      for (const period of periods) {
        const plan = planById.get(period.planId)!;
        for (const allowance of plan.Allowances) {
          const targetRatio = chance(0.75) ? rand(45, 95) / 100 : rand(100, 125) / 100;
          const totalMilli = Math.floor(allowance.Included_Units * targetRatio);
          const eventCount = Math.max(8, Math.floor(totalMilli / rand(8_000, 30_000)));
          const perEvent = Math.max(1_000, Math.floor(totalMilli / eventCount));
          let remaining = allowance.Included_Units;
          let emitted = 0;
          for (let e = 0; e < eventCount && emitted < totalMilli; e += 1) {
            const maxOffset = Math.max(1, Math.floor((period.end.getTime() - period.start.getTime()) / DAY_MS) - 1);
            const day = new Date(period.start.getTime() + rand(0, Math.min(maxOffset, plan.Validity_Days - 1)) * DAY_MS);
            const when = atTime(day);
            if (when.getTime() > now.getTime()) continue;
            const leftToEmit = totalMilli - emitted;
            const useMilli = Math.min(perEvent + rand(0, Math.floor(perEvent * 0.3)), leftToEmit);
            emitted += useMilli;
            const allowancePart = Math.min(useMilli, remaining);
            if (allowancePart > 0) {
              allUsageRows.push({
                ref: usageEventRef(when),
                Line_ID: lineId,
                Service_Type_ID: allowance.Service_Type_ID,
                Subscription_ID: period.subId,
                Usage_Datetime: when,
                Consumed_Units: allowancePart,
                Network_Type: pick(NETWORKS),
              });
              remaining -= allowancePart;
            }
            const excess = useMilli - allowancePart;
            if (excess > 0) {
              const ref = usageEventRef(when);
              const amount = chargePiastres(excess, allowance.Extra_Unit_Price);
              allUsageRows.push({
                ref,
                Line_ID: lineId,
                Service_Type_ID: allowance.Service_Type_ID,
                Subscription_ID: null,
                Usage_Datetime: when,
                Consumed_Units: excess,
                Network_Type: pick(NETWORKS),
              });
              chargeByRef.set(ref, { amount, date: when, lineId });
              events.push({ date: when, kind: "Debit", amount, ref, serviceTypeId: allowance.Service_Type_ID });
            }
          }
        }
      }

      // Gap usage when the last subscription expired (B7 default price path).
      const hasActiveSub = periods.some((p) => p.end.getTime() > now.getTime());
      if (!hasActiveSub && periods.length > 0 && chance(0.6)) {
        const when = atTime(daysAgo(rand(2, 12)));
        const st = defaultService.find((s) => s.Service_Type_ID === 3)!;
        const unitsMilli = rand(5_000, 40_000);
        const ref = usageEventRef(when);
        const amount = chargePiastres(unitsMilli, st.Default_Unit_Price);
        allUsageRows.push({
          ref,
          Line_ID: lineId,
          Service_Type_ID: st.Service_Type_ID,
          Subscription_ID: null,
          Usage_Datetime: when,
          Consumed_Units: unitsMilli,
          Network_Type: pick(NETWORKS),
        });
        chargeByRef.set(ref, { amount, date: when, lineId });
        events.push({ date: when, kind: "Debit", amount, ref, serviceTypeId: st.Service_Type_ID });
      }

      // Standalone recharges covering all four statuses.
      const standalone = rand(2, 5);
      for (let r = 0; r < standalone; r += 1) {
        const date = daysAgo(rand(1, 180));
        const amount = egpToPiastres(pick([25, 50, 75, 100, 150, 200]));
        const roll = rng();
        const status = roll < 0.86 ? "Completed" : roll < 0.92 ? "Failed" : roll < 0.97 ? "Pending" : "Reversed";
        events.push({ date, kind: "Recharge", amount, status, method: pick(RECHARGE_METHODS) });
      }

      events.sort((a, b) => a.date.getTime() - b.date.getTime());

      // Walk chronologically, keep the running balance non-negative, insert money rows.
      let balance = 0;
      const debitTxnIdByRef = new Map<string, number>();
      for (const ev of events) {
        if (ev.kind === "Recharge") {
          if (ev.status === "Completed") balance += ev.amount;
          await prisma.TRANSACTIONS.create({
            data: {
              Line_ID: lineId,
              Transaction_Type: "Recharge",
              Amount: ev.amount,
              Transaction_Datetime: ev.date,
              Payment_Method: ev.method,
              Transaction_Status: ev.status,
              Recharge_Serial: rechargeSerial(),
            },
          });
          continue;
        }
        if (ev.kind === "Purchase") {
          if (balance < ev.amount) {
            const topUp = ev.amount - balance + egpToPiastres(rand(20, 120));
            balance += topUp;
            await prisma.TRANSACTIONS.create({
              data: {
                Line_ID: lineId,
                Transaction_Type: "Recharge",
                Amount: topUp,
                Transaction_Datetime: new Date(Math.max(ev.date.getTime() - 60_000, 0)),
                Payment_Method: pick(RECHARGE_METHODS),
                Transaction_Status: "Completed",
                Recharge_Serial: rechargeSerial(),
              },
            });
          }
          balance -= ev.amount;
          continue;
        }
        if (balance < ev.amount) {
          const topUp = ev.amount - balance + egpToPiastres(rand(20, 120));
          balance += topUp;
          await prisma.TRANSACTIONS.create({
            data: {
              Line_ID: lineId,
              Transaction_Type: "Recharge",
              Amount: topUp,
              Transaction_Datetime: new Date(Math.max(ev.date.getTime() - 60_000, 0)),
              Payment_Method: pick(RECHARGE_METHODS),
              Transaction_Status: "Completed",
              Recharge_Serial: rechargeSerial(),
            },
          });
        }
        balance -= ev.amount;
        const debitTxn = await prisma.TRANSACTIONS.create({
          data: {
            Line_ID: lineId,
            Transaction_Type: "Usage_Debit",
            Amount: ev.amount,
            Transaction_Datetime: ev.date,
            Transaction_Status: "Completed",
          },
        });
        debitTxnIdByRef.set(ev.ref, debitTxn.Transaction_ID);
      }

      // Link charged usage rows to their debit transactions (B1: one payer per row).
      for (const [ref, txnId] of debitTxnIdByRef) {
        const existing = chargeByRef.get(ref);
        if (existing) chargeByRef.set(ref, { ...existing, txnId });
      }
    }
  }

  // Bulk insert usage rows in batches, then create USAGE_CHARGES links.
  const usageIdByRef = new Map<string, number>();
  for (let i = 0; i < allUsageRows.length; i += 400) {
    const chunk = allUsageRows.slice(i, i + 400);
    const created = await prisma.$transaction(
      chunk.map((row) =>
        prisma.USAGE_RECORDS.create({
          data: {
            Line_ID: row.Line_ID,
            Service_Type_ID: row.Service_Type_ID,
            Subscription_ID: row.Subscription_ID,
            Usage_Event_Ref: row.ref,
            Usage_Datetime: row.Usage_Datetime,
            Consumed_Units: row.Consumed_Units,
            Network_Type: row.Network_Type,
          },
        })
      )
    );
    created.forEach((rec, idx) => {
      const src = chunk[idx] as (typeof chunk)[number];
      usageIdByRef.set(src.ref, rec.Usage_ID);
    });
  }

  for (const [ref, info] of chargeByRef) {
    const usageId = usageIdByRef.get(ref);
    if (!usageId || !info.txnId) continue;
    await prisma.USAGE_CHARGES.create({ data: { Usage_ID: usageId, Transaction_ID: info.txnId } });
  }

  // 10 tickets with mixed statuses, priorities and coherent update chains.
  const customers = await prisma.CUSTOMERS.findMany({ select: { Customer_ID: true } });
  const ticketSpecs = [
    { category: "Billing", priority: "High", status: "Resolved", subject: "Unexpected data charges on my line", updates: 3 },
    { category: "Recharge", priority: "Urgent", status: "Open", subject: "Failed bank transfer recharge", updates: 1 },
    { category: "Line_Suspension", priority: "Medium", status: "In_Progress", subject: "Request to reactivate suspended line", updates: 2 },
    { category: "Account", priority: "Low", status: "Closed", subject: "Account closure confirmation", updates: 2 },
    { category: "Technical", priority: "High", status: "In_Progress", subject: "No mobile data after plan purchase", updates: 2 },
    { category: "Billing", priority: "Medium", status: "Open", subject: "Clarification about SMS overage price", updates: 1 },
    { category: "Recharge", priority: "Medium", status: "Resolved", subject: "Voucher recharge not credited", updates: 3 },
    { category: "Technical", priority: "Urgent", status: "Open", subject: "eSIM activation stuck on pending", updates: 1 },
    { category: "Other", priority: "Low", status: "Resolved", subject: "Question about plan validity extension", updates: 2 },
    { category: "Account", priority: "High", status: "Closed", subject: "Transfer number ownership request", updates: 2 },
  ] as const;

  for (let t = 0; t < ticketSpecs.length; t += 1) {
    const spec = ticketSpecs[t] as (typeof ticketSpecs)[number];
    const customer = pick(customers);
    const line = await prisma.MOBILE_LINES.findFirst({ where: { Customer_ID: customer.Customer_ID } });
    const created = daysAgo(rand(1, 45));
    const closed = spec.status === "Closed" ? new Date(created.getTime() + rand(4, 40) * 3_600_000) : null;
    const assigned = pick([1, 2, 3, 4]);
    const ticket = await prisma.SUPPORT_TICKETS.create({
      data: {
        Customer_ID: customer.Customer_ID,
        Line_ID: line?.Line_ID ?? null,
        Employee_ID: assigned,
        Category: spec.category,
        Priority: spec.priority,
        Ticket_Status: spec.status,
        Subject: spec.subject,
        Description: `${spec.subject}. Reported through the Nile Telecom portal by customer #${customer.Customer_ID}.`,
        Created_Datetime: created,
        Closed_Datetime: closed,
      },
    });

    const flow: Array<[string | null, string]> = [[null, "Open"]];
    if (spec.updates >= 2) flow.push(["Open", "In_Progress"]);
    if (spec.updates >= 3) flow.push(["In_Progress", "Resolved"]);
    if (spec.status === "Closed") flow.push([flow.length > 1 ? "In_Progress" : "Open", "Closed"]);
    for (let u = 0; u < Math.min(spec.updates, flow.length); u += 1) {
      const [oldStatus, newStatus] = flow[u] as [string | null, string];
      await prisma.TICKET_UPDATES.create({
        data: {
          Ticket_ID: ticket.Ticket_ID,
          Update_No: u + 1,
          Employee_ID: assigned,
          Update_Datetime: new Date(created.getTime() + u * rand(1, 6) * 3_600_000),
          Old_Status: oldStatus,
          New_Status: newStatus,
          Description:
            u === 0
              ? "Ticket logged and routed to the branch team."
              : newStatus === "Resolved" || newStatus === "Closed"
                ? "Issue handled and confirmed with the customer."
                : "Investigation in progress with the relevant team.",
        },
      });
    }
  }

  const counts = {
    customers: await prisma.CUSTOMERS.count(),
    lines: await prisma.MOBILE_LINES.count(),
    numbers: await prisma.PHONE_NUMBERS.count(),
    sims: await prisma.SIM_CARDS.count(),
    plans: await prisma.PLANS.count(),
    allowances: await prisma.PLAN_ALLOWANCES.count(),
    transactions: await prisma.TRANSACTIONS.count(),
    subscriptions: await prisma.SUBSCRIPTIONS.count(),
    usageRecords: await prisma.USAGE_RECORDS.count(),
    usageCharges: await prisma.USAGE_CHARGES.count(),
    tickets: await prisma.SUPPORT_TICKETS.count(),
    ticketUpdates: await prisma.TICKET_UPDATES.count(),
  };
  console.log("Seed complete:", JSON.stringify(counts));
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
