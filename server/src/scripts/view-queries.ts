import { prisma, ensureWal } from "../db/client";

// Rebuilds the 13 display & verification queries from docs/original-mysql
// (prepaid_telecom_full DATA.sql) against the Prisma-managed SQLite database.
// Each query prints its row count and up to three sample rows as evidence.

const conv = (o: unknown): unknown =>
  JSON.parse(
    JSON.stringify(o, (_k, v) => {
      if (typeof v === "bigint") return Number(v);
      if (v instanceof Date) return v.toISOString();
      return v;
    })
  );

async function q(name: string, sql: string, samples = 3): Promise<void> {
  const rows = (await prisma.$queryRawUnsafe(sql)) as unknown[];
  console.log(`\n${name}`);
  console.log(`  rows: ${rows.length}`);
  for (const row of rows.slice(0, samples)) {
    console.log(`  ${JSON.stringify(conv(row))}`);
  }
}

async function main(): Promise<void> {
  await ensureWal();

  await q(
    "Q1. Row count summary across all 18 tables",
    `SELECT 'CUSTOMERS' AS Table_Name, COUNT(*) AS Row_Count FROM CUSTOMERS
     UNION ALL SELECT 'CUSTOMER_CONTACT_NUMBERS', COUNT(*) FROM CUSTOMER_CONTACT_NUMBERS
     UNION ALL SELECT 'BRANCHES', COUNT(*) FROM BRANCHES
     UNION ALL SELECT 'EMPLOYEES', COUNT(*) FROM EMPLOYEES
     UNION ALL SELECT 'MOBILE_LINES', COUNT(*) FROM MOBILE_LINES
     UNION ALL SELECT 'PHONE_NUMBERS', COUNT(*) FROM PHONE_NUMBERS
     UNION ALL SELECT 'SIM_CARDS', COUNT(*) FROM SIM_CARDS
     UNION ALL SELECT 'NUMBER_ASSIGNMENTS', COUNT(*) FROM NUMBER_ASSIGNMENTS
     UNION ALL SELECT 'SIM_ASSIGNMENTS', COUNT(*) FROM SIM_ASSIGNMENTS
     UNION ALL SELECT 'SERVICE_TYPES', COUNT(*) FROM SERVICE_TYPES
     UNION ALL SELECT 'PLANS', COUNT(*) FROM PLANS
     UNION ALL SELECT 'PLAN_ALLOWANCES', COUNT(*) FROM PLAN_ALLOWANCES
     UNION ALL SELECT 'TRANSACTIONS', COUNT(*) FROM TRANSACTIONS
     UNION ALL SELECT 'SUBSCRIPTIONS', COUNT(*) FROM SUBSCRIPTIONS
     UNION ALL SELECT 'USAGE_RECORDS', COUNT(*) FROM USAGE_RECORDS
     UNION ALL SELECT 'USAGE_CHARGES', COUNT(*) FROM USAGE_CHARGES
     UNION ALL SELECT 'SUPPORT_TICKETS', COUNT(*) FROM SUPPORT_TICKETS
     UNION ALL SELECT 'TICKET_UPDATES', COUNT(*) FROM TICKET_UPDATES`,
    18
  );

  await q(
    "Q2. Customers with contact numbers and line counts",
    `SELECT c.Customer_ID, c.Full_Name, c.Customer_Status,
            (SELECT GROUP_CONCAT(cc.Contact_Number) FROM CUSTOMER_CONTACT_NUMBERS cc WHERE cc.Customer_ID = c.Customer_ID) AS Contact_Numbers_List,
            (SELECT COUNT(*) FROM CUSTOMER_CONTACT_NUMBERS cc WHERE cc.Customer_ID = c.Customer_ID) AS Contact_Numbers_Count,
            (SELECT COUNT(*) FROM MOBILE_LINES l WHERE l.Customer_ID = c.Customer_ID) AS Lines
     FROM CUSTOMERS c ORDER BY c.Customer_ID`
  );

  await q(
    "Q3. Branches and staff",
    `SELECT b.Branch_ID, b.Branch_Name, b.City, e.Employee_ID, e.Full_Name AS Employee_Name, e.Job_Role, e.Employee_Status
     FROM BRANCHES b LEFT JOIN EMPLOYEES e ON e.Branch_ID = b.Branch_ID
     ORDER BY b.Branch_ID, e.Employee_ID`
  );

  await q(
    "Q4. Mobile lines with current number and SIM",
    `SELECT l.Line_ID, l.Customer_ID, c.Full_Name AS Customer_Name, l.Line_Status,
            pn.Phone_Number AS Current_Number, sc.ICCID AS Current_SIM_ICCID, sc.SIM_Type
     FROM MOBILE_LINES l
     JOIN CUSTOMERS c ON c.Customer_ID = l.Customer_ID
     LEFT JOIN NUMBER_ASSIGNMENTS na ON na.Line_ID = l.Line_ID AND na.End_Date IS NULL
     LEFT JOIN PHONE_NUMBERS pn ON pn.Number_ID = na.Number_ID
     LEFT JOIN SIM_ASSIGNMENTS sa ON sa.Line_ID = l.Line_ID AND sa.End_Date IS NULL
     LEFT JOIN SIM_CARDS sc ON sc.SIM_ID = sa.SIM_ID
     ORDER BY l.Line_ID`
  );

  await q(
    "Q5. Number and SIM assignment history (open vs closed)",
    `SELECT 'Number' AS Assignment_Type, a.Assignment_ID, a.Line_ID, a.Number_ID AS Item_ID, pn.Phone_Number AS Assigned_Item,
            a.Start_Date, a.End_Date, CASE WHEN a.End_Date IS NULL THEN 'Open' ELSE 'Closed' END AS State
     FROM NUMBER_ASSIGNMENTS a JOIN PHONE_NUMBERS pn ON pn.Number_ID = a.Number_ID
     UNION ALL
     SELECT 'SIM', a.Assignment_ID, a.Line_ID, a.SIM_ID, sc.ICCID, a.Start_Date, a.End_Date,
            CASE WHEN a.End_Date IS NULL THEN 'Open' ELSE 'Closed' END
     FROM SIM_ASSIGNMENTS a JOIN SIM_CARDS sc ON sc.SIM_ID = a.SIM_ID
     ORDER BY Assignment_Type, Line_ID, Start_Date`
  );

  await q(
    "Q6. Inventory status of numbers and SIMs",
    `SELECT 'Phone_Number' AS Asset_Type, Number_ID AS Asset_ID, Phone_Number AS Identifier, Number_Status AS Status
     FROM PHONE_NUMBERS
     UNION ALL
     SELECT 'SIM_Card', SIM_ID, ICCID, SIM_Status
     FROM SIM_CARDS
     ORDER BY Asset_Type, Asset_ID`
  );

  await q(
    "Q7. All service types",
    `SELECT Service_Type_ID, Service_Name, Unit_Label, Default_Unit_Price, Is_Active
     FROM SERVICE_TYPES ORDER BY Service_Type_ID`,
    4
  );

  await q(
    "Q8. Plans catalog with allowances and pricing",
    `SELECT p.Plan_ID, p.Plan_Name, p.Plan_Type, p.Plan_Price, p.Validity_Days, p.Is_Active AS Plan_Active,
            st.Service_Name, pa.Included_Units, st.Unit_Label, pa.Extra_Unit_Price, st.Default_Unit_Price
     FROM PLANS p
     JOIN PLAN_ALLOWANCES pa ON pa.Plan_ID = p.Plan_ID
     JOIN SERVICE_TYPES st ON st.Service_Type_ID = pa.Service_Type_ID
     ORDER BY p.Plan_ID, st.Service_Type_ID`,
    6
  );

  await q(
    "Q9. Subscriptions and remaining allowance per service (B8 computed)",
    `SELECT s.Subscription_ID, s.Line_ID, p.Plan_Name, s.Subscription_Status, st.Service_Name,
            pa.Included_Units,
            COALESCE((SELECT SUM(u.Consumed_Units) FROM USAGE_RECORDS u
                      WHERE u.Subscription_ID = s.Subscription_ID AND u.Service_Type_ID = pa.Service_Type_ID), 0) AS Used_From_Allowance,
            pa.Included_Units - COALESCE((SELECT SUM(u.Consumed_Units) FROM USAGE_RECORDS u
                      WHERE u.Subscription_ID = s.Subscription_ID AND u.Service_Type_ID = pa.Service_Type_ID), 0) AS Remaining_Units
     FROM SUBSCRIPTIONS s
     JOIN PLANS p ON p.Plan_ID = s.Plan_ID
     JOIN PLAN_ALLOWANCES pa ON pa.Plan_ID = s.Plan_ID
     JOIN SERVICE_TYPES st ON st.Service_Type_ID = pa.Service_Type_ID
     WHERE s.Subscription_Status = 'Active'
     ORDER BY s.Subscription_ID, st.Service_Type_ID`
  );

  await q(
    "Q10. All transactions across the four statuses",
    `SELECT t.Transaction_ID, t.Line_ID, c.Full_Name AS Customer_Name, t.Transaction_Type, t.Amount,
            t.Payment_Method, t.Transaction_Status, t.Recharge_Serial, t.Transaction_Datetime
     FROM TRANSACTIONS t
     JOIN MOBILE_LINES l ON l.Line_ID = t.Line_ID
     JOIN CUSTOMERS c ON c.Customer_ID = l.Customer_ID
     ORDER BY t.Transaction_ID`
  );

  await q(
    "Q11. Current balance per line (B8: computed from Completed transactions only)",
    `SELECT l.Line_ID, c.Full_Name AS Customer_Name, l.Line_Status,
            COALESCE(SUM(CASE WHEN t.Transaction_Type = 'Recharge' THEN t.Amount ELSE 0 END), 0) AS Recharged,
            COALESCE(SUM(CASE WHEN t.Transaction_Type = 'Plan_Purchase' THEN t.Amount ELSE 0 END), 0) AS Plans_Bought,
            COALESCE(SUM(CASE WHEN t.Transaction_Type = 'Usage_Debit' THEN t.Amount ELSE 0 END), 0) AS Usage_Debits,
            COALESCE(SUM(CASE WHEN t.Transaction_Type = 'Recharge' THEN t.Amount
                              WHEN t.Transaction_Type = 'Plan_Purchase' THEN -t.Amount
                              WHEN t.Transaction_Type = 'Usage_Debit' THEN -t.Amount ELSE 0 END), 0) AS Balance
     FROM MOBILE_LINES l
     JOIN CUSTOMERS c ON c.Customer_ID = l.Customer_ID
     LEFT JOIN TRANSACTIONS t ON t.Line_ID = l.Line_ID AND t.Transaction_Status = 'Completed'
     GROUP BY l.Line_ID, c.Full_Name, l.Line_Status
     ORDER BY l.Line_ID`
  );

  await q(
    "Q12. Usage records and payer breakdown",
    `SELECT u.Usage_ID, u.Line_ID, u.Service_Type_ID, st.Service_Name, u.Usage_Event_Ref, u.Consumed_Units, u.Network_Type,
            CASE WHEN u.Subscription_ID IS NULL THEN 'Charged to balance' ELSE 'Covered by allowance' END AS Payer,
            u.Subscription_ID, uc.Transaction_ID AS Debit_Transaction_ID, t.Amount AS Debit_Amount, u.Usage_Datetime
     FROM USAGE_RECORDS u
     JOIN SERVICE_TYPES st ON st.Service_Type_ID = u.Service_Type_ID
     LEFT JOIN USAGE_CHARGES uc ON uc.Usage_ID = u.Usage_ID
     LEFT JOIN TRANSACTIONS t ON t.Transaction_ID = uc.Transaction_ID
     ORDER BY u.Usage_ID`
  );

  await q(
    "Q13. Support tickets with full update history",
    `SELECT t.Ticket_ID, t.Customer_ID, c.Full_Name AS Customer_Name, t.Category, t.Priority, t.Ticket_Status, t.Subject,
            tu.Update_No, tu.Old_Status, tu.New_Status, tu.Update_Datetime, e_updater.Full_Name AS Updated_By, tu.Description AS Update_Note
     FROM SUPPORT_TICKETS t
     JOIN CUSTOMERS c ON c.Customer_ID = t.Customer_ID
     LEFT JOIN TICKET_UPDATES tu ON tu.Ticket_ID = t.Ticket_ID
     LEFT JOIN EMPLOYEES e_updater ON e_updater.Employee_ID = tu.Employee_ID
     ORDER BY t.Ticket_ID, tu.Update_No`
  );

  console.log("\nAll 13 display queries executed successfully.");
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
