// Unified error contract (10-technical.md section 4).
// 401 UNAUTHENTICATED | TOKEN_EXPIRED
// 403 FORBIDDEN
// 404 NOT_FOUND (no ownership distinction, prevents inference)
// 409 CONFLICT (named sub-codes below)
// 422 VALIDATION_ERROR (Zod details)
// 429 RATE_LIMITED (Retry-After)
// 500 INTERNAL (no internals leaked)

export const ErrorCode = {
  Unauthenticated: "UNAUTHENTICATED",
  TokenExpired: "TOKEN_EXPIRED",
  Forbidden: "FORBIDDEN",
  NotFound: "NOT_FOUND",
  Validation: "VALIDATION_ERROR",
  RateLimited: "RATE_LIMITED",
  Internal: "INTERNAL",
  // 409 named branches
  Conflict: "CONFLICT",
  AssignmentConflict: "ASSIGNMENT_CONFLICT",
  IdempotencyKeyMismatch: "IDEMPOTENCY_KEY_MISMATCH",
  RequestInProgress: "REQUEST_IN_PROGRESS",
  PriceVersionConflict: "PRICE_VERSION_CONFLICT",
  PaymentWindowExpired: "PAYMENT_WINDOW_EXPIRED",
  PaymentNotPending: "PAYMENT_NOT_PENDING",
  InsufficientBalance: "INSUFFICIENT_BALANCE",
  PlanInactive: "PLAN_INACTIVE",
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCodeValue;
  readonly details?: unknown;
  readonly retryAfter?: number;

  constructor(status: number, code: ErrorCodeValue, message: string, details?: unknown, retryAfter?: number) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.retryAfter = retryAfter;
  }
}

export const notFound = (message: string): AppError => new AppError(404, ErrorCode.NotFound, message);
export const forbidden = (message: string): AppError => new AppError(403, ErrorCode.Forbidden, message);
export const unauthenticated = (code: ErrorCodeValue = ErrorCode.Unauthenticated, message: string): AppError =>
  new AppError(401, code, message);
export const conflict = (code: ErrorCodeValue, message: string, details?: unknown): AppError =>
  new AppError(409, code, message, details);
export const validationError = (details: unknown): AppError =>
  new AppError(422, ErrorCode.Validation, "Request validation failed", details);
export const rateLimited = (message: string, retryAfter: number): AppError =>
  new AppError(429, ErrorCode.RateLimited, message, undefined, retryAfter);
