import { EndpointSpec } from "./registry";
import { z } from "zod";

// Endpoint registry that feeds the OpenAPI document (grows with each phase).
export const loginBody = z.object({ Email: z.string().email(), Password: z.string().min(1) });

const baseEndpoints: EndpointSpec[] = [
  {
    method: "POST",
    path: "/api/v1/auth/login",
    tag: "Auth",
    summary: "Login with email and password, returns access token and sets refresh cookie",
    auth: "none",
    body: loginBody,
    responses: {
      "200": { description: "Authenticated" },
      "401": { description: "Invalid credentials (generic message)" },
      "422": { description: "Validation error" },
      "429": { description: "Rate limited or temporarily locked (Retry-After)" },
    },
  },
  {
    method: "POST",
    path: "/api/v1/auth/refresh",
    tag: "Auth",
    summary: "Rotate the refresh cookie into a new access token (CSRF protected, single-flight client-side)",
    auth: "none",
    responses: {
      "200": { description: "Rotated" },
      "401": { description: "Invalid, expired, or reused session" },
      "403": { description: "CSRF or origin failure" },
    },
  },
  {
    method: "POST",
    path: "/api/v1/auth/logout",
    tag: "Auth",
    summary: "Revoke the current refresh session immediately and clear cookies",
    auth: "any",
    responses: { "200": { description: "Logged out" }, "403": { description: "CSRF or origin failure" } },
  },
  {
    method: "GET",
    path: "/api/v1/auth/me",
    tag: "Auth",
    summary: "Profile of the authenticated user",
    auth: "any",
    responses: {
      "200": { description: "Profile" },
      "401": { description: "Unauthenticated" },
    },
  },
];

// ---------------------------------------------------------------- Phase 3 registry
const listQuery = z.object({ page: z.coerce.number().optional(), limit: z.coerce.number().optional() });

const portalEndpoints: EndpointSpec[] = [
  { method: "GET", path: "/api/v1/plans", tag: "Plans", summary: "Active plans catalog with allowances", auth: "none", responses: { "200": { description: "Plans list" } } },
  { method: "GET", path: "/api/v1/plans/:id", tag: "Plans", summary: "Plan details", auth: "none", responses: { "200": { description: "Plan" }, "404": { description: "Not found" } } },
  { method: "GET", path: "/api/v1/me/lines", tag: "Lines", summary: "The customer's lines with open number/SIM assignments and active subscriptions", auth: "customer", responses: { "200": { description: "Lines" } } },
  { method: "GET", path: "/api/v1/me/lines/:id", tag: "Lines", summary: "Line details (ownership enforced, 404 otherwise)", auth: "customer", responses: { "200": { description: "Line" }, "404": { description: "Not found or not owned" } } },
  { method: "GET", path: "/api/v1/me/lines/:id/balance", tag: "Wallet", summary: "Computed balance (B8) for an owned line", auth: "customer", responses: { "200": { description: "Balance breakdown" }, "404": { description: "Not found or not owned" } } },
  { method: "GET", path: "/api/v1/me/subscriptions", tag: "Subscriptions", summary: "Subscriptions with per-service remaining units (B8 computed)", auth: "customer", query: listQuery, responses: { "200": { description: "Paginated subscriptions" } } },
  { method: "POST", path: "/api/v1/subscriptions/purchase", tag: "Subscriptions", summary: "Buy a plan for an owned line (B4, atomic, Idempotency-Key required)", auth: "customer", responses: { "200": { description: "Purchase" }, "409": { description: "INSUFFICIENT_BALANCE / IDEMPOTENCY_KEY_MISMATCH / REQUEST_IN_PROGRESS" }, "422": { description: "Validation" } } },
  { method: "POST", path: "/api/v1/usage/events", tag: "Usage", summary: "Record usage (B1 split, B7 charge-time pricing)", auth: "customer", responses: { "201": { description: "Usage outcome with human sentence" }, "409": { description: "INSUFFICIENT_BALANCE" } } },
  { method: "GET", path: "/api/v1/me/usage", tag: "Usage", summary: "Usage records with charges breakdown", auth: "customer", query: listQuery, responses: { "200": { description: "Paginated usage" } } },
  { method: "GET", path: "/api/v1/me/usage/summary", tag: "Usage", summary: "Six-month usage summary per service", auth: "customer", responses: { "200": { description: "Summary" } } },
  { method: "GET", path: "/api/v1/me/transactions", tag: "Transactions", summary: "Own transactions, newest first, unified pagination", auth: "customer", query: listQuery, responses: { "200": { description: "Paginated transactions" } } },
  { method: "POST", path: "/api/v1/payments", tag: "NilePay", summary: "Create a Pending payment (15 min window, sandbox declared, Idempotency-Key required)", auth: "customer", responses: { "201": { description: "Payment with reference and expiry" }, "422": { description: "Validation / missing key" } } },
  { method: "POST", path: "/api/v1/payments/:id/complete", tag: "NilePay", summary: "Complete with a sandbox test card", auth: "customer", responses: { "200": { description: "Completed / Failed / Pending" }, "409": { description: "PAYMENT_WINDOW_EXPIRED / PAYMENT_NOT_PENDING" } } },
  { method: "POST", path: "/api/v1/payments/:id/cancel", tag: "NilePay", summary: "User cancel: Failed USER_CANCELLED, no money effect", auth: "customer", responses: { "200": { description: "Cancelled" } } },
  { method: "POST", path: "/api/v1/payments/:id/settle", tag: "NilePay", summary: "Sandbox-only settlement of the Pending card", auth: "customer", responses: { "200": { description: "Settled" } } },
  { method: "GET", path: "/api/v1/payments/:id", tag: "NilePay", summary: "Payment status (lazy expiry sweep on read)", auth: "any", responses: { "200": { description: "Payment" }, "404": { description: "Not found" } } },
  { method: "POST", path: "/api/v1/tickets", tag: "Tickets", summary: "Open a support ticket", auth: "customer", responses: { "201": { description: "Ticket" } } },
  { method: "GET", path: "/api/v1/me/tickets", tag: "Tickets", summary: "Own tickets with update history", auth: "customer", responses: { "200": { description: "Tickets" } } },
  { method: "GET", path: "/api/v1/me/tickets/:id", tag: "Tickets", summary: "Ticket details with timeline (ownership enforced)", auth: "customer", responses: { "200": { description: "Ticket" }, "404": { description: "Not found or not owned" } } },
];

const adminEndpoints: EndpointSpec[] = [
  { method: "GET", path: "/api/v1/admin/customers", tag: "Admin", summary: "Customers list (ADMIN only)", auth: "admin", query: listQuery, responses: { "200": { description: "Paginated customers" }, "403": { description: "Forbidden" } } },
  { method: "GET", path: "/api/v1/admin/customers/:id", tag: "Admin", summary: "Customer details", auth: "admin", responses: { "200": { description: "Customer" }, "404": { description: "Not found" } } },
  { method: "GET", path: "/api/v1/admin/lines", tag: "Admin", summary: "All lines with current assignments", auth: "admin", responses: { "200": { description: "Lines" } } },
  { method: "GET", path: "/api/v1/admin/numbers", tag: "Admin", summary: "Number inventory", auth: "admin", responses: { "200": { description: "Numbers" } } },
  { method: "GET", path: "/api/v1/admin/sims", tag: "Admin", summary: "SIM inventory", auth: "admin", responses: { "200": { description: "SIMs" } } },
  { method: "POST", path: "/api/v1/admin/lines/:id/assign-number", tag: "Admin", summary: "Assign a number to a line (B3, conflict = 409 ASSIGNMENT_CONFLICT)", auth: "admin", responses: { "201": { description: "Assignment" }, "409": { description: "ASSIGNMENT_CONFLICT" } } },
  { method: "POST", path: "/api/v1/admin/lines/:id/assign-sim", tag: "Admin", summary: "Assign a SIM to a line (B3)", auth: "admin", responses: { "201": { description: "Assignment" }, "409": { description: "ASSIGNMENT_CONFLICT" } } },
  { method: "GET", path: "/api/v1/admin/plans", tag: "Admin", summary: "All plan versions including legacy", auth: "admin", responses: { "200": { description: "Plans" } } },
  { method: "POST", path: "/api/v1/admin/plans", tag: "Admin", summary: "Create a plan with allowances (B5)", auth: "admin", responses: { "201": { description: "Plan" }, "422": { description: "Validation" } } },
  { method: "POST", path: "/api/v1/admin/plans/:id/price-change", tag: "Admin", summary: "Price change: versioned row for sold plans (B6)", auth: "admin", responses: { "200": { description: "New version or updated unsold plan" } } },
  { method: "GET", path: "/api/v1/admin/transactions", tag: "Admin", summary: "All transactions, newest first", auth: "admin", query: listQuery, responses: { "200": { description: "Paginated transactions" } } },
  { method: "POST", path: "/api/v1/admin/transactions/:id/reverse", tag: "Admin", summary: "Reverse a completed transaction (audited)", auth: "admin", responses: { "200": { description: "Reversed" }, "409": { description: "CONFLICT" } } },
  { method: "GET", path: "/api/v1/admin/tickets", tag: "Admin", summary: "All tickets", auth: "admin", query: listQuery, responses: { "200": { description: "Tickets" } } },
  { method: "GET", path: "/api/v1/admin/tickets/:id", tag: "Admin", summary: "Ticket with full timeline", auth: "admin", responses: { "200": { description: "Ticket" } } },
  { method: "PATCH", path: "/api/v1/admin/tickets/:id", tag: "Admin", summary: "Assign and update ticket status with a chained update", auth: "admin", responses: { "200": { description: "Updated" } } },
  { method: "GET", path: "/api/v1/admin/subscriptions", tag: "Admin", summary: "All subscriptions", auth: "admin", query: listQuery, responses: { "200": { description: "Subscriptions" } } },
  { method: "GET", path: "/api/v1/admin/reports/dashboard", tag: "Admin", summary: "Human-sentence status summary with live metrics", auth: "admin", responses: { "200": { description: "Dashboard" } } },
  { method: "GET", path: "/api/v1/admin/reports/insights", tag: "Admin", summary: "Explainable deviations and priorities with action links", auth: "admin", responses: { "200": { description: "Insights" } } },
  { method: "GET", path: "/api/v1/admin/reports/charts", tag: "Admin", summary: "180-day usage and revenue series", auth: "admin", responses: { "200": { description: "Charts" } } },
  { method: "GET", path: "/api/v1/admin/audit-logs", tag: "Admin", summary: "Audit log feed", auth: "admin", query: listQuery, responses: { "200": { description: "Logs" } } },
];

export const endpointRegistry: EndpointSpec[] = [
  ...baseEndpoints,
  ...portalEndpoints,
  ...adminEndpoints,
];
