// Allowed value catalogues. SQLite has no native enums: these are enforced by
// Zod at the API edge and by CHECK constraints inside the migration SQL.
export const CUSTOMER_STATUSES = ["Active", "Suspended", "Closed"] as const;
export const LINE_STATUSES = ["Active", "Suspended", "Deactivated"] as const;
export const NUMBER_STATUSES = ["Available", "Reserved", "Assigned", "Retired"] as const;
export const SIM_TYPES = ["Physical", "eSIM"] as const;
export const SIM_STATUSES = ["Available", "Active", "Suspended", "Retired"] as const;
export const TRANSACTION_TYPES = ["Recharge", "Plan_Purchase", "Usage_Debit"] as const;
export const TRANSACTION_STATUSES = ["Completed", "Pending", "Failed", "Reversed"] as const;
export const PAYMENT_METHODS = ["Cash", "Card", "Voucher", "Wallet", "Bank_Transfer"] as const;
export const SUBSCRIPTION_STATUSES = ["Active", "Expired", "Cancelled"] as const;
export const TICKET_STATUSES = ["Open", "In_Progress", "Resolved", "Closed"] as const;
export const TICKET_PRIORITIES = ["Low", "Medium", "High", "Urgent"] as const;
export const TICKET_CATEGORIES = [
  "Billing",
  "Recharge",
  "Line_Suspension",
  "Account",
  "Technical",
  "Other",
] as const;
export const NETWORK_TYPES = ["2G", "3G", "4G", "5G"] as const;
export const AUTH_ROLES = ["ADMIN", "CUSTOMER"] as const;
export const USER_KINDS = ["CUSTOMER", "EMPLOYEE"] as const;
export const EMPLOYEE_STATUSES = ["Active", "On_Leave", "Terminated"] as const;
export const PLAN_TYPES = ["Voice", "Data", "Bundle"] as const;

export type UserRole = (typeof AUTH_ROLES)[number];
export type UserKind = (typeof USER_KINDS)[number];

// Infrastructure table statuses (migration CHECK constraints).
export const IDEMPOTENCY_STATUSES = ["Pending", "Completed", "Failed"] as const;

export const TICKET_SLA_HOURS = 24;
