import api, { assertOnline } from "./client";

// Typed endpoint wrappers: every screen calls the API only through here.
// Money operations send an Idempotency-Key (UUID) and never run offline.

export interface Paginated<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface AllowanceView {
  serviceTypeId: number;
  serviceName: string;
  unitLabel: string;
  includedUnits: number;
  usedUnits: number;
  remainingUnits: number;
  extraUnitPrice: number;
}

export interface LineView {
  Line_ID: number;
  Line_Status: string;
  Customer_ID: number;
  Activation_Date: string | null;
  Number_Assigns: Array<{ Assignment_ID: number; Number: { Number_ID: number; Phone_Number: string } }>;
  SIM_Assigns: Array<{ Assignment_ID: number; SIM: { SIM_ID: number; ICCID: string; SIM_Type: string } }>;
  Subscriptions?: Array<{ Subscription_ID: number; Plan: PlanView; End_Date: string }>;
}

export interface PlanView {
  Plan_ID: number;
  Plan_Name: string;
  Plan_Type: string;
  Plan_Price: number;
  Validity_Days: number;
  Is_Active: boolean;
  Allowances: Array<{ Service_Type_ID: number; Included_Units: number; Extra_Unit_Price: number; Service_Type: { Service_Name: string; Unit_Label: string; Default_Unit_Price: number } }>;
}

export interface BalanceView {
  lineId: number;
  customerName: string;
  lineStatus: string;
  recharged: number;
  plansBought: number;
  usageDebits: number;
  balance: number;
}

export interface TransactionView {
  Transaction_ID: number;
  Line_ID: number;
  Transaction_Type: string;
  Amount: number;
  Transaction_Datetime: string;
  Payment_Method: string | null;
  Transaction_Status: string;
  Recharge_Serial: string | null;
  Failure_Reason?: string | null;
}

export interface TicketUpdateView {
  Update_No: number;
  Employee: { Full_Name: string };
  Update_Datetime: string;
  Old_Status: string | null;
  New_Status: string;
  Description: string;
}

export interface TicketView {
  Ticket_ID: number;
  Line_ID: number | null;
  Category: string;
  Priority: string;
  Ticket_Status: string;
  Subject: string;
  Description: string;
  Created_Datetime: string;
  Closed_Datetime: string | null;
  Updates: TicketUpdateView[];
  Employee?: { Full_Name: string } | null;
}

export interface UsageRecordView {
  Usage_ID: number;
  Line_ID: number;
  Service_Type_ID: number;
  Subscription_ID: number | null;
  Usage_Datetime: string;
  Consumed_Units: number;
  Network_Type: string | null;
  Service_Type: { Service_Name: string; Unit_Label: string };
  Charges: Array<{ Transaction: { Amount: number } }>;
}

export interface PaymentView {
  Transaction_ID: number;
  Line_ID: number;
  Transaction_Type: string;
  Amount: number;
  Transaction_Status: string;
  Payment_Method: string | null;
  Recharge_Serial: string | null;
  Payment_Reference: string | null;
  Expires_At: string | null;
  Failure_Reason: string | null;
}

export interface SubscriptionView {
  Subscription_ID: number;
  Line_ID: number;
  Plan: PlanView;
  Start_Date: string;
  End_Date: string;
  Subscription_Status: string;
  Allowance_Status: AllowanceView[];
}

const key = (): string => (crypto.randomUUID ? crypto.randomUUID() : `k-${Date.now()}-${Math.random()}`);

export const endpoints = {
  // portal
  plans: async (): Promise<PlanView[]> => (await api.get("/plans")).data.data,
  plan: async (id: number): Promise<PlanView> => (await api.get(`/plans/${id}`)).data.data,
  myLines: async (): Promise<LineView[]> => (await api.get("/me/lines")).data.data,
  myLine: async (id: number): Promise<LineView> => (await api.get(`/me/lines/${id}`)).data.data,
  balance: async (lineId: number): Promise<BalanceView> => (await api.get(`/me/lines/${lineId}/balance`)).data.data,
  myTransactions: async (params: { page?: number; limit?: number; type?: string; status?: string; line?: number }): Promise<Paginated<TransactionView>> => {
    const res = await api.get("/me/transactions", { params });
    return res.data;
  },
  mySubscriptions: async (params: { page?: number; limit?: number }): Promise<Paginated<SubscriptionView>> => {
    const res = await api.get("/me/subscriptions", { params });
    return res.data;
  },
  myUsage: async (params: { page?: number; limit?: number }): Promise<Paginated<UsageRecordView>> => {
    const res = await api.get("/me/usage", { params });
    return res.data;
  },
  usageSummary: async (): Promise<Array<{ serviceTypeId: number; serviceName: string; unitLabel: string; totalUnits: number; events: number }>> =>
    (await api.get("/me/usage/summary")).data.data,
  myTickets: async (): Promise<TicketView[]> => (await api.get("/me/tickets")).data.data,
  myTicket: async (id: number): Promise<TicketView> => (await api.get(`/me/tickets/${id}`)).data.data,
  createTicket: async (body: { Line_ID: number | null; Category: string; Priority: string; Subject: string; Description: string }): Promise<TicketView> =>
    (await api.post("/tickets", body)).data.data,
  createPayment: async (body: { Line_ID: number; Purpose: "Recharge" | "Plan_Purchase"; Amount: number; Plan_ID?: number; Payment_Method: string }) => {
    assertOnline();
    const res = await api.post("/payments", body, { headers: { "Idempotency-Key": key() } });
    return res.data.data as { transactionId: number; reference: string; amount: number; expiresAt: string; windowMinutes: number; testCards: Array<{ card: string; label: string }> };
  },
  payment: async (id: number): Promise<PaymentView> => (await api.get(`/payments/${id}`)).data.data,
  completePayment: async (id: number, card: string) => {
    assertOnline();
    return (await api.post(`/payments/${id}/complete`, { Card: card })).data.data as {
      status: "Completed" | "Failed" | "Pending";
      failureReason?: string;
      transactionId: number;
      subscriptionId?: number;
    };
  },
  cancelPayment: async (id: number) => {
    assertOnline();
    return (await api.post(`/payments/${id}/cancel`, {})).data.data as { status: string; failureReason: string };
  },
  settlePayment: async (id: number) => {
    assertOnline();
    return (await api.post(`/payments/${id}/settle`, {})).data.data as { status: string; subscriptionId?: number };
  },
  recordUsage: async (body: { Line_ID: number; Service_Type_ID: number; Units: number; Network_Type?: string | null }) =>
    (await api.post("/usage/events", body)).data.data as {
      allowanceRows: Array<{ unitsMilli: number; subscriptionId: number }>;
      debit: { amount: number; priceSource: string; unitPrice: number } | null;
      humanSentence: string;
    },

  // admin
  adminCustomers: async (params: { page?: number; limit?: number }): Promise<Paginated<AdminCustomerView>> => {
    const res = await api.get("/admin/customers", { params });
    return res.data;
  },
  adminLines: async (): Promise<AdminLineView[]> => (await api.get("/admin/lines")).data.data,
  adminNumbers: async (): Promise<AdminNumberView[]> => (await api.get("/admin/numbers")).data.data,
  adminSims: async (): Promise<AdminSimView[]> => (await api.get("/admin/sims")).data.data,
  assignNumber: async (lineId: number, Number_ID: number) => (await api.post(`/admin/lines/${lineId}/assign-number`, { Number_ID })).data.data,
  assignSim: async (lineId: number, SIM_ID: number) => (await api.post(`/admin/lines/${lineId}/assign-sim`, { SIM_ID })).data.data,
  adminPlans: async (): Promise<PlanView[]> => (await api.get("/admin/plans")).data.data,
  createPlan: async (body: { Plan_Name: string; Plan_Type: string; Plan_Price: number; Validity_Days: number; Allowances: Array<{ Service_Type_ID: number; Included_Units: number; Extra_Unit_Price: number }> }) =>
    (await api.post("/admin/plans", body)).data.data,
  priceChange: async (planId: number, New_Plan_Price: number) => (await api.post(`/admin/plans/${planId}/price-change`, { New_Plan_Price })).data.data,
  adminTransactions: async (params: { page?: number; limit?: number }): Promise<Paginated<TransactionView & { Line: { Customer: { Full_Name: string } } }>> => {
    const res = await api.get("/admin/transactions", { params });
    return res.data;
  },
  reverseTransaction: async (id: number) => (await api.post(`/admin/transactions/${id}/reverse`, {})).data.data,
  adminTickets: async (params: { page?: number; limit?: number }): Promise<Paginated<AdminTicketView>> => {
    const res = await api.get("/admin/tickets", { params });
    return res.data;
  },
  updateTicket: async (id: number, body: { New_Status: string; Description: string; Employee_ID?: number }) =>
    (await api.patch(`/admin/tickets/${id}`, body)).data.data,
  dashboard: async () =>
    (await api.get("/admin/reports/dashboard")).data.data as {
      sentences: string[];
      metrics: Record<string, number>;
    },
  insights: async () =>
    (await api.get("/admin/reports/insights")).data.data as Array<{
      rule: string;
      priority: string;
      action: string;
      items: Array<Record<string, unknown>>;
    }>,
  charts: async () =>
    (await api.get("/admin/reports/charts")).data.data as {
      usageByDay: Array<{ day: string; units: number; events: number }>;
      revenueByDay: Array<{ day: string; recharge: number; purchases: number }>;
      planDistribution: Array<{ plan: string; activeSubscriptions: number }>;
    },
  auditLogs: async (params: { page?: number; limit?: number }): Promise<Paginated<AuditLogView>> => {
    const res = await api.get("/admin/audit-logs", { params });
    return res.data;
  },
};

export interface AdminCustomerView {
  Customer_ID: number;
  National_ID: string;
  Full_Name: string;
  Email: string | null;
  City: string;
  Governorate: string;
  Customer_Status: string;
  Registration_Date: string;
  Mobile_Lines: Array<{ Line_ID: number; Line_Status: string }>;
  contactNumbers: Array<{ Contact_Number: string }>;
}

export interface AdminLineView {
  Line_ID: number;
  Customer_ID: number;
  Line_Status: string;
  Activation_Date: string | null;
  Customer: { Full_Name: string; Customer_Status: string };
  Number_Assigns: Array<{ Assignment_ID: number; Number: { Phone_Number: string } }>;
  SIM_Assigns: Array<{ Assignment_ID: number; SIM: { ICCID: string; SIM_Type: string } }>;
}

export interface AdminNumberView {
  Number_ID: number;
  Phone_Number: string;
  Number_Status: string;
}

export interface AdminSimView {
  SIM_ID: number;
  ICCID: string;
  SIM_Type: string;
  SIM_Status: string;
  Activation_Date: string | null;
}

export interface AdminTicketView {
  Ticket_ID: number;
  Customer: { Full_Name: string };
  Employee: { Full_Name: string } | null;
  Category: string;
  Priority: string;
  Ticket_Status: string;
  Subject: string;
  Created_Datetime: string;
}

export interface AuditLogView {
  Log_ID: number;
  Actor_Type: string;
  Actor_Label: string | null;
  Action: string;
  Entity_Type: string;
  Entity_ID: string | null;
  Created_At: string;
}
