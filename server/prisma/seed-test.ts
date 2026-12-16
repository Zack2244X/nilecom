import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/utils/password";

// Deterministic seed for the independent test database (runbook: never touches dev.db).
// All entities are synthetic; demo passwords are documented in README.

const prisma = new PrismaClient();

const DAY_MS = 86_400_000;
const today = new Date();
const startOfToday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
const daysAgo = (n: number): Date => new Date(startOfToday.getTime() - n * DAY_MS);
const daysAhead = (n: number): Date => new Date(startOfToday.getTime() + n * DAY_MS);

async function main(): Promise<void> {
  // FK-safe wipe of the whole test dataset.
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

  await prisma.BRANCHES.create({
    data: { Branch_ID: 1, Branch_Name: "Test Branch Cairo", City: "Cairo", Address_Line: "1 Test St, Nasr City", Phone_Number: "02000000000" },
  });

  const adminHash = await hashPassword("Admin@12345");
  await prisma.EMPLOYEES.createMany({
    data: [
      { Employee_ID: 1, Branch_ID: 1, Full_Name: "Test Admin", Phone_Number: "01000000090", Job_Role: "Branch Manager", Hire_Date: daysAgo(700), Employee_Status: "Active", Email: "admin@niletelecom.test", Password_Hash: adminHash },
      { Employee_ID: 2, Branch_ID: 1, Full_Name: "Test Agent", Phone_Number: "01000000091", Job_Role: "Customer Service Agent", Hire_Date: daysAgo(400), Employee_Status: "Active", Email: "agent@niletelecom.test", Password_Hash: adminHash },
    ],
  });

  await prisma.SERVICE_TYPES.createMany({
    data: [
      { Service_Type_ID: 1, Service_Name: "Voice Minutes", Unit_Label: "minute", Default_Unit_Price: 1500, Is_Active: true },
      { Service_Type_ID: 2, Service_Name: "SMS", Unit_Label: "SMS", Default_Unit_Price: 2500, Is_Active: true },
      { Service_Type_ID: 3, Service_Name: "Data MB", Unit_Label: "MB", Default_Unit_Price: 200, Is_Active: true },
      { Service_Type_ID: 4, Service_Name: "International Minutes", Unit_Label: "minute", Default_Unit_Price: 35000, Is_Active: false },
    ],
  });

  await prisma.PLANS.createMany({
    data: [
      { Plan_ID: 1, Plan_Name: "Test Talk 300", Plan_Type: "Voice", Plan_Price: 4500, Validity_Days: 30, Is_Active: true },
      { Plan_ID: 2, Plan_Name: "Test Data 2000", Plan_Type: "Data", Plan_Price: 6000, Validity_Days: 30, Is_Active: true },
      { Plan_ID: 3, Plan_Name: "Test Combo", Plan_Type: "Bundle", Plan_Price: 12000, Validity_Days: 30, Is_Active: true },
      { Plan_ID: 4, Plan_Name: "Test Talk Legacy", Plan_Type: "Voice", Plan_Price: 3500, Validity_Days: 30, Is_Active: false },
    ],
  });

  await prisma.PLAN_ALLOWANCES.createMany({
    data: [
      { Plan_ID: 1, Service_Type_ID: 1, Included_Units: 300_000, Extra_Unit_Price: 1200 },
      { Plan_ID: 1, Service_Type_ID: 2, Included_Units: 100_000, Extra_Unit_Price: 2000 },
      { Plan_ID: 2, Service_Type_ID: 3, Included_Units: 2_000_000, Extra_Unit_Price: 120 },
      { Plan_ID: 2, Service_Type_ID: 2, Included_Units: 50_000, Extra_Unit_Price: 2200 },
      { Plan_ID: 3, Service_Type_ID: 1, Included_Units: 500_000, Extra_Unit_Price: 1000 },
      { Plan_ID: 3, Service_Type_ID: 2, Included_Units: 200_000, Extra_Unit_Price: 1500 },
      { Plan_ID: 3, Service_Type_ID: 3, Included_Units: 5_000_000, Extra_Unit_Price: 100 },
      { Plan_ID: 4, Service_Type_ID: 1, Included_Units: 300_000, Extra_Unit_Price: 1000 },
    ],
  });

  const custHash = await hashPassword("Customer@12345");
  await prisma.CUSTOMERS.createMany({
    data: [
      { Customer_ID: 1, National_ID: "29901011200001", Full_Name: "Test Customer A", Date_Of_Birth: daysAgo(12000), Email: "cust.a@niletelecom.test", Street: "1 Test St", City: "Cairo", Governorate: "Cairo", Customer_Status: "Active", Registration_Date: daysAgo(365), Password_Hash: custHash },
      { Customer_ID: 2, National_ID: "29901011200002", Full_Name: "Test Customer B", Date_Of_Birth: daysAgo(11000), Email: "cust.b@niletelecom.test", Street: "2 Test St", City: "Giza", Governorate: "Giza", Customer_Status: "Active", Registration_Date: daysAgo(200), Password_Hash: custHash },
      { Customer_ID: 3, National_ID: "29901011200003", Full_Name: "Test Customer C", Date_Of_Birth: daysAgo(10000), Email: "cust.c@niletelecom.test", City: "Alexandria", Governorate: "Alexandria", Customer_Status: "Suspended", Registration_Date: daysAgo(150), Password_Hash: custHash },
    ],
  });

  await prisma.CUSTOMER_CONTACT_NUMBERS.createMany({
    data: [
      { Customer_ID: 1, Contact_Number: "01000000001" },
      { Customer_ID: 2, Contact_Number: "01000000002" },
      { Customer_ID: 3, Contact_Number: "01000000003" },
    ],
  });

  await prisma.PHONE_NUMBERS.createMany({
    data: [
      { Number_ID: 1, Phone_Number: "01000000101", Number_Status: "Assigned" },
      { Number_ID: 2, Phone_Number: "01000000102", Number_Status: "Assigned" },
      { Number_ID: 3, Phone_Number: "01000000103", Number_Status: "Assigned" },
      { Number_ID: 4, Phone_Number: "01000000104", Number_Status: "Available" },
      { Number_ID: 5, Phone_Number: "01000000105", Number_Status: "Reserved" },
      { Number_ID: 6, Phone_Number: "01000000106", Number_Status: "Retired" },
    ],
  });

  await prisma.SIM_CARDS.createMany({
    data: [
      { SIM_ID: 1, ICCID: "89200000000000000001", SIM_Type: "Physical", SIM_Status: "Active", Activation_Date: daysAgo(365) },
      { SIM_ID: 2, ICCID: "89200000000000000002", SIM_Type: "eSIM", SIM_Status: "Active", Activation_Date: daysAgo(300) },
      { SIM_ID: 3, ICCID: "89200000000000000003", SIM_Type: "Physical", SIM_Status: "Active", Activation_Date: daysAgo(250) },
      { SIM_ID: 4, ICCID: "89200000000000000004", SIM_Type: "eSIM", SIM_Status: "Available" },
    ],
  });

  await prisma.MOBILE_LINES.createMany({
    data: [
      { Line_ID: 1, Customer_ID: 1, Line_Status: "Active", Activation_Date: daysAgo(365) },
      { Line_ID: 2, Customer_ID: 1, Line_Status: "Active", Activation_Date: daysAgo(300) },
      { Line_ID: 3, Customer_ID: 2, Line_Status: "Active", Activation_Date: daysAgo(250) },
      { Line_ID: 4, Customer_ID: 3, Line_Status: "Suspended", Activation_Date: daysAgo(150) },
    ],
  });

  await prisma.NUMBER_ASSIGNMENTS.createMany({
    data: [
      { Assignment_ID: 1, Line_ID: 1, Number_ID: 1, Start_Date: daysAgo(365) },
      { Assignment_ID: 2, Line_ID: 2, Number_ID: 2, Start_Date: daysAgo(300) },
      { Assignment_ID: 3, Line_ID: 3, Number_ID: 3, Start_Date: daysAgo(250) },
    ],
  });

  await prisma.SIM_ASSIGNMENTS.createMany({
    data: [
      { Assignment_ID: 1, Line_ID: 1, SIM_ID: 1, Start_Date: daysAgo(365) },
      { Assignment_ID: 2, Line_ID: 2, SIM_ID: 2, Start_Date: daysAgo(300) },
      { Assignment_ID: 3, Line_ID: 3, SIM_ID: 3, Start_Date: daysAgo(250) },
    ],
  });

  // Line 1: funded, with an active subscription (customer A).
  const recharge = await prisma.TRANSACTIONS.create({
    data: { Line_ID: 1, Transaction_Type: "Recharge", Amount: 10000, Transaction_Datetime: daysAgo(2), Payment_Method: "Voucher", Transaction_Status: "Completed", Recharge_Serial: "RC-TEST-0001" },
  });
  const purchase = await prisma.TRANSACTIONS.create({
    data: { Line_ID: 1, Transaction_Type: "Plan_Purchase", Amount: 4500, Transaction_Datetime: daysAgo(1), Payment_Method: "Wallet", Transaction_Status: "Completed" },
  });
  await prisma.SUBSCRIPTIONS.create({
    data: { Subscription_ID: 1, Line_ID: 1, Plan_ID: 1, Purchase_Transaction_ID: purchase.Transaction_ID, Start_Date: daysAgo(1), End_Date: daysAhead(29), Subscription_Status: "Active" },
  });
  void recharge;

  // Line 3: funded, with an allowance-free usage debit example (customer B).
  await prisma.TRANSACTIONS.create({
    data: { Line_ID: 3, Transaction_Type: "Recharge", Amount: 5000, Transaction_Datetime: daysAgo(3), Payment_Method: "Cash", Transaction_Status: "Completed", Recharge_Serial: "RC-TEST-0002" },
  });
  const debit = await prisma.TRANSACTIONS.create({
    data: { Line_ID: 3, Transaction_Type: "Usage_Debit", Amount: 500, Transaction_Datetime: daysAgo(1), Transaction_Status: "Completed" },
  });
  const usage = await prisma.USAGE_RECORDS.create({
    data: { Line_ID: 3, Service_Type_ID: 3, Subscription_ID: null, Usage_Event_Ref: "EVT-TEST-0001", Usage_Datetime: daysAgo(1), Consumed_Units: 250_000, Network_Type: "4G" },
  });
  await prisma.USAGE_CHARGES.create({ data: { Usage_ID: usage.Usage_ID, Transaction_ID: debit.Transaction_ID } });

  await prisma.SUPPORT_TICKETS.createMany({
    data: [
      { Ticket_ID: 1, Customer_ID: 1, Line_ID: 1, Employee_ID: 2, Category: "Billing", Priority: "High", Ticket_Status: "Open", Subject: "Test unexpected data charge", Description: "Customer A reports an unexpected data charge.", Created_Datetime: daysAgo(1) },
      { Ticket_ID: 2, Customer_ID: 2, Line_ID: 3, Employee_ID: 1, Category: "Recharge", Priority: "Urgent", Ticket_Status: "In_Progress", Subject: "Test failed recharge", Description: "Customer B reports a failed recharge.", Created_Datetime: daysAgo(2) },
    ],
  });

  await prisma.TICKET_UPDATES.createMany({
    data: [
      { Ticket_ID: 1, Update_No: 1, Employee_ID: 2, Update_Datetime: daysAgo(1), Old_Status: null, New_Status: "Open", Description: "Ticket logged." },
      { Ticket_ID: 2, Update_No: 1, Employee_ID: 1, Update_Datetime: daysAgo(2), Old_Status: null, New_Status: "Open", Description: "Ticket logged." },
      { Ticket_ID: 2, Update_No: 2, Employee_ID: 1, Update_Datetime: daysAgo(1), Old_Status: "Open", New_Status: "In_Progress", Description: "Investigating." },
    ],
  });

  console.log("Test database seeded: 1 branch, 2 employees, 3 customers, 4 lines, 4 plans, demo tickets.");
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
