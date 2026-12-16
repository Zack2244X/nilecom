-- Nile Telecom initial migration.
-- Rebuilt from docs/original-mysql/prepaid_telecom_full DATA.sql (MySQL 8.0 reference, never run directly).
-- 18 domain tables + Audit_Logs + Idempotency_Keys + Auth_Sessions.
-- All original CHECK constraints are re-written below so they are enforced at the
-- database level too (SQLite has no Prisma enums; Zod enforces values at the API edge).

PRAGMA journal_mode = WAL;

-- CreateTable
CREATE TABLE "CUSTOMERS" (
    "Customer_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "National_ID" TEXT NOT NULL,
    "Full_Name" TEXT NOT NULL,
    "Date_Of_Birth" DATETIME NOT NULL,
    "Email" TEXT,
    "Street" TEXT,
    "City" TEXT NOT NULL,
    "Governorate" TEXT NOT NULL,
    "Customer_Status" TEXT NOT NULL,
    "Registration_Date" DATETIME NOT NULL,
    "Password_Hash" TEXT,
    CONSTRAINT ck_customers_status CHECK (Customer_Status IN ('Active', 'Suspended', 'Closed'))
);

-- CreateTable
CREATE TABLE "CUSTOMER_CONTACT_NUMBERS" (
    "Customer_ID" INTEGER NOT NULL,
    "Contact_Number" TEXT NOT NULL,
    PRIMARY KEY ("Customer_ID", "Contact_Number"),
    CONSTRAINT fk_contact_customer FOREIGN KEY ("Customer_ID") REFERENCES "CUSTOMERS" ("Customer_ID") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BRANCHES" (
    "Branch_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "Branch_Name" TEXT NOT NULL,
    "City" TEXT NOT NULL,
    "Address_Line" TEXT NOT NULL,
    "Phone_Number" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "EMPLOYEES" (
    "Employee_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "Branch_ID" INTEGER NOT NULL,
    "Full_Name" TEXT NOT NULL,
    "Phone_Number" TEXT,
    "Job_Role" TEXT NOT NULL,
    "Hire_Date" DATETIME NOT NULL,
    "Employee_Status" TEXT NOT NULL,
    "Email" TEXT,
    "Password_Hash" TEXT,
    CONSTRAINT ck_employees_status CHECK (Employee_Status IN ('Active', 'On_Leave', 'Terminated')),
    CONSTRAINT fk_employees_branch FOREIGN KEY ("Branch_ID") REFERENCES "BRANCHES" ("Branch_ID") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MOBILE_LINES" (
    "Line_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "Customer_ID" INTEGER NOT NULL,
    "Line_Status" TEXT NOT NULL,
    "Activation_Date" DATETIME,
    "Deactivation_Date" DATETIME,
    CONSTRAINT ck_lines_status CHECK (Line_Status IN ('Active', 'Suspended', 'Deactivated')),
    CONSTRAINT ck_lines_dates CHECK (Deactivation_Date IS NULL OR Activation_Date IS NULL OR Deactivation_Date >= Activation_Date),
    CONSTRAINT fk_lines_customer FOREIGN KEY ("Customer_ID") REFERENCES "CUSTOMERS" ("Customer_ID") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PHONE_NUMBERS" (
    "Number_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "Phone_Number" TEXT NOT NULL,
    "Number_Status" TEXT NOT NULL,
    CONSTRAINT ck_numbers_status CHECK (Number_Status IN ('Available', 'Reserved', 'Assigned', 'Retired'))
);

-- CreateTable
CREATE TABLE "SIM_CARDS" (
    "SIM_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "ICCID" TEXT NOT NULL,
    "SIM_Type" TEXT NOT NULL,
    "SIM_Status" TEXT NOT NULL,
    "Activation_Date" DATETIME,
    CONSTRAINT ck_sims_type CHECK (SIM_Type IN ('Physical', 'eSIM')),
    CONSTRAINT ck_sims_status CHECK (SIM_Status IN ('Available', 'Active', 'Suspended', 'Retired'))
);

-- CreateTable
CREATE TABLE "NUMBER_ASSIGNMENTS" (
    "Assignment_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "Line_ID" INTEGER NOT NULL,
    "Number_ID" INTEGER NOT NULL,
    "Start_Date" DATETIME NOT NULL,
    "End_Date" DATETIME,
    CONSTRAINT ck_num_assign_dates CHECK (End_Date IS NULL OR End_Date >= Start_Date),
    CONSTRAINT fk_num_assign_line FOREIGN KEY ("Line_ID") REFERENCES "MOBILE_LINES" ("Line_ID") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_num_assign_number FOREIGN KEY ("Number_ID") REFERENCES "PHONE_NUMBERS" ("Number_ID") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SIM_ASSIGNMENTS" (
    "Assignment_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "Line_ID" INTEGER NOT NULL,
    "SIM_ID" INTEGER NOT NULL,
    "Start_Date" DATETIME NOT NULL,
    "End_Date" DATETIME,
    CONSTRAINT ck_sim_assign_dates CHECK (End_Date IS NULL OR End_Date >= Start_Date),
    CONSTRAINT fk_sim_assign_line FOREIGN KEY ("Line_ID") REFERENCES "MOBILE_LINES" ("Line_ID") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_sim_assign_sim FOREIGN KEY ("SIM_ID") REFERENCES "SIM_CARDS" ("SIM_ID") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SERVICE_TYPES" (
    "Service_Type_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "Service_Name" TEXT NOT NULL,
    "Unit_Label" TEXT NOT NULL,
    "Default_Unit_Price" INTEGER NOT NULL,
    "Is_Active" BOOLEAN NOT NULL,
    CONSTRAINT ck_services_price CHECK (Default_Unit_Price >= 0)
);

-- CreateTable
CREATE TABLE "PLANS" (
    "Plan_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "Plan_Name" TEXT NOT NULL,
    "Plan_Type" TEXT NOT NULL,
    "Plan_Price" INTEGER NOT NULL,
    "Validity_Days" INTEGER NOT NULL,
    "Is_Active" BOOLEAN NOT NULL,
    CONSTRAINT ck_plans_price CHECK (Plan_Price >= 0),
    CONSTRAINT ck_plans_validity CHECK (Validity_Days > 0)
);

-- CreateTable
CREATE TABLE "PLAN_ALLOWANCES" (
    "Plan_ID" INTEGER NOT NULL,
    "Service_Type_ID" INTEGER NOT NULL,
    "Included_Units" INTEGER NOT NULL,
    "Extra_Unit_Price" INTEGER NOT NULL,
    PRIMARY KEY ("Plan_ID", "Service_Type_ID"),
    CONSTRAINT ck_allowances_units CHECK (Included_Units >= 0),
    CONSTRAINT ck_allowances_price CHECK (Extra_Unit_Price >= 0),
    CONSTRAINT fk_allowances_plan FOREIGN KEY ("Plan_ID") REFERENCES "PLANS" ("Plan_ID") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_allowances_service FOREIGN KEY ("Service_Type_ID") REFERENCES "SERVICE_TYPES" ("Service_Type_ID") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TRANSACTIONS" (
    "Transaction_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "Line_ID" INTEGER NOT NULL,
    "Transaction_Type" TEXT NOT NULL,
    "Amount" INTEGER NOT NULL,
    "Transaction_Datetime" DATETIME NOT NULL,
    "Payment_Method" TEXT,
    "Transaction_Status" TEXT NOT NULL,
    "Recharge_Serial" TEXT,
    "Payment_Reference" TEXT,
    "Payment_Provider" TEXT,
    "Expires_At" DATETIME,
    "Failure_Reason" TEXT,
    "Plan_ID" INTEGER,
    CONSTRAINT ck_txn_type CHECK (Transaction_Type IN ('Recharge', 'Plan_Purchase', 'Usage_Debit')),
    CONSTRAINT ck_txn_status CHECK (Transaction_Status IN ('Completed', 'Pending', 'Failed', 'Reversed')),
    CONSTRAINT ck_txn_amount CHECK (Amount >= 0),
    CONSTRAINT ck_txn_payment_method CHECK (Payment_Method IS NULL OR Payment_Method IN ('Cash', 'Card', 'Voucher', 'Wallet', 'Bank_Transfer')),
    CONSTRAINT ck_txn_recharge_serial CHECK (Transaction_Type <> 'Recharge' OR Recharge_Serial IS NOT NULL),
    CONSTRAINT ck_txn_usage_debit CHECK (Transaction_Type <> 'Usage_Debit' OR (Recharge_Serial IS NULL AND Payment_Method IS NULL)),
    CONSTRAINT fk_txn_line FOREIGN KEY ("Line_ID") REFERENCES "MOBILE_LINES" ("Line_ID") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SUBSCRIPTIONS" (
    "Subscription_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "Line_ID" INTEGER NOT NULL,
    "Plan_ID" INTEGER NOT NULL,
    "Purchase_Transaction_ID" INTEGER NOT NULL,
    "Start_Date" DATETIME NOT NULL,
    "End_Date" DATETIME NOT NULL,
    "Subscription_Status" TEXT NOT NULL,
    CONSTRAINT ck_subs_status CHECK (Subscription_Status IN ('Active', 'Expired', 'Cancelled')),
    CONSTRAINT ck_subs_dates CHECK (End_Date >= Start_Date),
    CONSTRAINT fk_subs_line FOREIGN KEY ("Line_ID") REFERENCES "MOBILE_LINES" ("Line_ID") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_subs_plan FOREIGN KEY ("Plan_ID") REFERENCES "PLANS" ("Plan_ID") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_subs_purchase_txn FOREIGN KEY ("Purchase_Transaction_ID") REFERENCES "TRANSACTIONS" ("Transaction_ID") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "USAGE_RECORDS" (
    "Usage_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "Line_ID" INTEGER NOT NULL,
    "Service_Type_ID" INTEGER NOT NULL,
    "Subscription_ID" INTEGER,
    "Usage_Event_Ref" TEXT NOT NULL,
    "Usage_Datetime" DATETIME NOT NULL,
    "Consumed_Units" INTEGER NOT NULL,
    "Network_Type" TEXT,
    CONSTRAINT ck_usage_units CHECK (Consumed_Units > 0),
    CONSTRAINT ck_usage_network CHECK (Network_Type IS NULL OR Network_Type IN ('2G', '3G', '4G', '5G')),
    CONSTRAINT fk_usage_line FOREIGN KEY ("Line_ID") REFERENCES "MOBILE_LINES" ("Line_ID") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_usage_service FOREIGN KEY ("Service_Type_ID") REFERENCES "SERVICE_TYPES" ("Service_Type_ID") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_usage_subscription FOREIGN KEY ("Subscription_ID") REFERENCES "SUBSCRIPTIONS" ("Subscription_ID") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "USAGE_CHARGES" (
    "Usage_ID" INTEGER NOT NULL,
    "Transaction_ID" INTEGER NOT NULL,
    PRIMARY KEY ("Usage_ID", "Transaction_ID"),
    CONSTRAINT fk_charges_usage FOREIGN KEY ("Usage_ID") REFERENCES "USAGE_RECORDS" ("Usage_ID") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_charges_txn FOREIGN KEY ("Transaction_ID") REFERENCES "TRANSACTIONS" ("Transaction_ID") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SUPPORT_TICKETS" (
    "Ticket_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "Customer_ID" INTEGER NOT NULL,
    "Line_ID" INTEGER,
    "Employee_ID" INTEGER,
    "Category" TEXT NOT NULL,
    "Priority" TEXT NOT NULL,
    "Ticket_Status" TEXT NOT NULL,
    "Subject" TEXT NOT NULL,
    "Description" TEXT NOT NULL,
    "Created_Datetime" DATETIME NOT NULL,
    "Closed_Datetime" DATETIME,
    CONSTRAINT ck_tickets_priority CHECK (Priority IN ('Low', 'Medium', 'High', 'Urgent')),
    CONSTRAINT ck_tickets_status CHECK (Ticket_Status IN ('Open', 'In_Progress', 'Resolved', 'Closed')),
    CONSTRAINT ck_tickets_dates CHECK (Closed_Datetime IS NULL OR Closed_Datetime >= Created_Datetime),
    CONSTRAINT fk_tickets_customer FOREIGN KEY ("Customer_ID") REFERENCES "CUSTOMERS" ("Customer_ID") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_tickets_line FOREIGN KEY ("Line_ID") REFERENCES "MOBILE_LINES" ("Line_ID") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_tickets_employee FOREIGN KEY ("Employee_ID") REFERENCES "EMPLOYEES" ("Employee_ID") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TICKET_UPDATES" (
    "Ticket_ID" INTEGER NOT NULL,
    "Update_No" INTEGER NOT NULL,
    "Employee_ID" INTEGER NOT NULL,
    "Update_Datetime" DATETIME NOT NULL,
    "Old_Status" TEXT,
    "New_Status" TEXT NOT NULL,
    "Description" TEXT NOT NULL,
    PRIMARY KEY ("Ticket_ID", "Update_No"),
    CONSTRAINT ck_updates_no CHECK (Update_No > 0),
    CONSTRAINT ck_updates_old_status CHECK (Old_Status IS NULL OR Old_Status IN ('Open', 'In_Progress', 'Resolved', 'Closed')),
    CONSTRAINT ck_updates_new_status CHECK (New_Status IN ('Open', 'In_Progress', 'Resolved', 'Closed')),
    CONSTRAINT fk_updates_ticket FOREIGN KEY ("Ticket_ID") REFERENCES "SUPPORT_TICKETS" ("Ticket_ID") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_updates_employee FOREIGN KEY ("Employee_ID") REFERENCES "EMPLOYEES" ("Employee_ID") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Audit_Logs" (
    "Log_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "Actor_Type" TEXT NOT NULL,
    "Actor_ID" INTEGER,
    "Actor_Label" TEXT,
    "Action" TEXT NOT NULL,
    "Entity_Type" TEXT NOT NULL,
    "Entity_ID" TEXT,
    "Before_Json" TEXT,
    "After_Json" TEXT,
    "IP" TEXT,
    "User_Agent" TEXT,
    "Created_At" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Idempotency_Keys" (
    "Key_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "Idempotency_Key" TEXT NOT NULL,
    "User_ID" INTEGER NOT NULL,
    "Endpoint" TEXT NOT NULL,
    "Content_Hash" TEXT NOT NULL,
    "Status" TEXT NOT NULL,
    "Response_Code" INTEGER,
    "Response_Body" TEXT,
    "Created_At" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "Completed_At" DATETIME,
    CONSTRAINT ck_idempotency_status CHECK (Status IN ('Pending', 'Completed', 'Failed'))
);

-- CreateTable
CREATE TABLE "Auth_Sessions" (
    "Session_ID" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "User_ID" INTEGER NOT NULL,
    "User_Kind" TEXT NOT NULL,
    "Chain_ID" TEXT NOT NULL,
    "Refresh_Hash" TEXT NOT NULL,
    "User_Agent" TEXT,
    "IP" TEXT,
    "Created_At" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "Last_Used_At" DATETIME,
    "Expires_At" DATETIME NOT NULL,
    "Revoked_At" DATETIME,
    "Replaced_By" INTEGER,
    CONSTRAINT ck_sessions_kind CHECK (User_Kind IN ('CUSTOMER', 'EMPLOYEE'))
);

-- CreateIndex
CREATE UNIQUE INDEX "CUSTOMERS_National_ID_key" ON "CUSTOMERS"("National_ID");
CREATE UNIQUE INDEX "CUSTOMERS_Email_key" ON "CUSTOMERS"("Email");

-- CreateIndex
CREATE UNIQUE INDEX "EMPLOYEES_Email_key" ON "EMPLOYEES"("Email");
CREATE INDEX "EMPLOYEES_Branch_ID_idx" ON "EMPLOYEES"("Branch_ID");

-- CreateIndex
CREATE INDEX "MOBILE_LINES_Customer_ID_idx" ON "MOBILE_LINES"("Customer_ID");

-- CreateIndex
CREATE UNIQUE INDEX "PHONE_NUMBERS_Phone_Number_key" ON "PHONE_NUMBERS"("Phone_Number");

-- CreateIndex
CREATE UNIQUE INDEX "SIM_CARDS_ICCID_key" ON "SIM_CARDS"("ICCID");

-- CreateIndex
CREATE INDEX "NUMBER_ASSIGNMENTS_Line_ID_idx" ON "NUMBER_ASSIGNMENTS"("Line_ID");
CREATE INDEX "NUMBER_ASSIGNMENTS_Number_ID_idx" ON "NUMBER_ASSIGNMENTS"("Number_ID");

-- CreateIndex
CREATE INDEX "SIM_ASSIGNMENTS_Line_ID_idx" ON "SIM_ASSIGNMENTS"("Line_ID");
CREATE INDEX "SIM_ASSIGNMENTS_SIM_ID_idx" ON "SIM_ASSIGNMENTS"("SIM_ID");

-- CreateIndex
CREATE UNIQUE INDEX "SERVICE_TYPES_Service_Name_key" ON "SERVICE_TYPES"("Service_Name");

-- CreateIndex
CREATE UNIQUE INDEX "TRANSACTIONS_Recharge_Serial_key" ON "TRANSACTIONS"("Recharge_Serial");
CREATE INDEX "TRANSACTIONS_Line_ID_idx" ON "TRANSACTIONS"("Line_ID");
CREATE INDEX "TRANSACTIONS_Transaction_Datetime_idx" ON "TRANSACTIONS"("Transaction_Datetime");
CREATE INDEX "TRANSACTIONS_Transaction_Status_idx" ON "TRANSACTIONS"("Transaction_Status");

-- CreateIndex
CREATE UNIQUE INDEX "SUBSCRIPTIONS_Purchase_Transaction_ID_key" ON "SUBSCRIPTIONS"("Purchase_Transaction_ID");
CREATE INDEX "SUBSCRIPTIONS_Line_ID_idx" ON "SUBSCRIPTIONS"("Line_ID");
CREATE INDEX "SUBSCRIPTIONS_Plan_ID_idx" ON "SUBSCRIPTIONS"("Plan_ID");

-- CreateIndex
CREATE UNIQUE INDEX "USAGE_RECORDS_Usage_Event_Ref_key" ON "USAGE_RECORDS"("Usage_Event_Ref");
CREATE INDEX "USAGE_RECORDS_Line_ID_idx" ON "USAGE_RECORDS"("Line_ID");
CREATE INDEX "USAGE_RECORDS_Subscription_ID_idx" ON "USAGE_RECORDS"("Subscription_ID");
CREATE INDEX "USAGE_RECORDS_Service_Type_ID_idx" ON "USAGE_RECORDS"("Service_Type_ID");
CREATE INDEX "USAGE_RECORDS_Usage_Datetime_idx" ON "USAGE_RECORDS"("Usage_Datetime");

-- CreateIndex
CREATE INDEX "SUPPORT_TICKETS_Customer_ID_idx" ON "SUPPORT_TICKETS"("Customer_ID");
CREATE INDEX "SUPPORT_TICKETS_Line_ID_idx" ON "SUPPORT_TICKETS"("Line_ID");
CREATE INDEX "SUPPORT_TICKETS_Employee_ID_idx" ON "SUPPORT_TICKETS"("Employee_ID");
CREATE INDEX "SUPPORT_TICKETS_Ticket_Status_idx" ON "SUPPORT_TICKETS"("Ticket_Status");

-- CreateIndex
CREATE INDEX "TICKET_UPDATES_Employee_ID_idx" ON "TICKET_UPDATES"("Employee_ID");

-- CreateIndex
CREATE INDEX "Audit_Logs_Created_At_idx" ON "Audit_Logs"("Created_At");
CREATE INDEX "Audit_Logs_Entity_Type_Entity_ID_idx" ON "Audit_Logs"("Entity_Type", "Entity_ID");
CREATE INDEX "Audit_Logs_Action_idx" ON "Audit_Logs"("Action");

-- CreateIndex
CREATE UNIQUE INDEX "Idempotency_Keys_Idempotency_Key_User_ID_Endpoint_key" ON "Idempotency_Keys"("Idempotency_Key", "User_ID", "Endpoint");
CREATE INDEX "Idempotency_Keys_Status_Created_At_idx" ON "Idempotency_Keys"("Status", "Created_At");

-- CreateIndex
CREATE UNIQUE INDEX "Auth_Sessions_Refresh_Hash_key" ON "Auth_Sessions"("Refresh_Hash");
CREATE INDEX "Auth_Sessions_User_ID_idx" ON "Auth_Sessions"("User_ID");
CREATE INDEX "Auth_Sessions_Chain_ID_idx" ON "Auth_Sessions"("Chain_ID");
