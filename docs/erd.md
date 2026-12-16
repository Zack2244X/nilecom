# ERD — Nile Telecom (generated from prisma/schema.prisma)

21 tables: the 18 ERD entities + Audit_Logs + Idempotency_Keys + Auth_Sessions.
Names match the original MySQL file verbatim; money stored as integer piastres, unit prices as EGP x 10000.

```mermaid
erDiagram
  Customer {
    String Full_Name
    DateTime Date_Of_Birth
    String City
    String Governorate
    String Customer_Status
    DateTime Registration_Date
    CustomerContactNumber[] contactNumbers
    MobileLine[] Mobile_Lines
    SupportTicket[] supportTickets
  }
  CustomerContactNumber {
    Int Customer_ID
    String Contact_Number
  }
  Branch {
    String Branch_Name
    String City
    String Address_Line
    String Phone_Number
    Employee[] employees
  }
  Employee {
    Int Branch_ID
    String Full_Name
    String Job_Role
    DateTime Hire_Date
    String Employee_Status
    SupportTicket[] supportTickets
    TicketUpdate[] Ticket_Updates
  }
  MobileLine {
    Int Customer_ID
    String Line_Status
    NumberAssignment[] Number_Assigns
    SimAssignment[] SIM_Assigns
    Transaction[] Transactions
    Subscription[] Subscriptions
    UsageRecord[] Usage_Records
    SupportTicket[] supportTickets
  }
  PhoneNumber {
    String Number_Status
    NumberAssignment[] numberAssigns
  }
  SimCard {
    String SIM_Type
    String SIM_Status
    SimAssignment[] simAssigns
  }
  NumberAssignment {
    Int Line_ID
    Int Number_ID
    DateTime Start_Date
  }
  SimAssignment {
    Int Line_ID
    Int SIM_ID
    DateTime Start_Date
  }
  ServiceType {
    String Unit_Label
    Int Default_Unit_Price
    Boolean Is_Active
    PlanAllowance[] Plan_Allowances
    UsageRecord[] Usage_Records
  }
  Plan {
    String Plan_Name
    String Plan_Type
    Int Plan_Price
    Int Validity_Days
    Boolean Is_Active
    PlanAllowance[] Allowances
    Subscription[] subscriptions
  }
  PlanAllowance {
    Int Plan_ID
    Int Service_Type_ID
    Int Included_Units
    Int Extra_Unit_Price
  }
  Transaction {
    Int Line_ID
    String Transaction_Type
    Int Amount
    DateTime Transaction_Datetime
    String Transaction_Status
    Subscription[] subscriptions
    UsageCharge[] Charges
  }
  Subscription {
    Int Line_ID
    Int Plan_ID
    DateTime Start_Date
    DateTime End_Date
    String Subscription_Status
    UsageRecord[] usageRecords
  }
  UsageRecord {
    Int Line_ID
    Int Service_Type_ID
    DateTime Usage_Datetime
    Int Consumed_Units
    UsageCharge[] Charges
  }
  UsageCharge {
    Int Usage_ID
    Int Transaction_ID
  }
  SupportTicket {
    Int Customer_ID
    String Category
    String Priority
    String Ticket_Status
    String Subject
    String Description
    DateTime Created_Datetime
    TicketUpdate[] Updates
  }
  TicketUpdate {
    Int Ticket_ID
    Int Update_No
    Int Employee_ID
    DateTime Update_Datetime
    String New_Status
    String Description
  }
  AuditLog {
    String Actor_Type
    String Action
    String Entity_Type
  }
  IdempotencyKey {
    String Idempotency_Key
    Int User_ID
    String Endpoint
    String Content_Hash
    String Status
  }
  AuthSession {
    Int User_ID
    String User_Kind
    String Chain_ID
    DateTime Expires_At
  }
  Customer ||--o{ CustomerContactNumber : "Customer"
  Branch ||--o{ Employee : "Branch"
  Customer ||--o{ MobileLine : "Customer"
  MobileLine ||--o{ NumberAssignment : "Line"
  PhoneNumber ||--o{ NumberAssignment : "Number"
  MobileLine ||--o{ SimAssignment : "Line"
  SimCard ||--o{ SimAssignment : "SIM"
  Plan ||--o{ PlanAllowance : "Plan"
  ServiceType ||--o{ PlanAllowance : "Service_Type"
  MobileLine ||--o{ Transaction : "Line"
  MobileLine ||--o{ Subscription : "Line"
  Plan ||--o{ Subscription : "Plan"
  Transaction ||--o{ Subscription : "Purchase_Txn"
  MobileLine ||--o{ UsageRecord : "Line"
  ServiceType ||--o{ UsageRecord : "Service_Type"
  Subscription ||--o{ UsageRecord : "Subscription"
  UsageRecord ||--o{ UsageCharge : "Usage"
  Transaction ||--o{ UsageCharge : "Transaction"
  Customer ||--o{ SupportTicket : "Customer"
  MobileLine ||--o{ SupportTicket : "Line"
  Employee ||--o{ SupportTicket : "Employee"
  SupportTicket ||--o{ TicketUpdate : "Ticket"
  Employee ||--o{ TicketUpdate : "Employee"
```
