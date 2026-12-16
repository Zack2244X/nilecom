import { Request, Response, NextFunction } from "express";
import { AppError } from "../utils/errors";
import { ZodError } from "zod";
import { validationError, ErrorCode } from "../utils/errors";

// Unified response contract: success carries { success, data }, failure carries
// { error: { code, message, details? } }. Unexpected errors never leak internals.

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: { code: ErrorCode.NotFound, message: "Resource not found" } });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;
  if (err instanceof ZodError) {
    const appError = validationError(
      err.issues.map((i) => ({ path: i.path.join("."), message: i.message }))
    );
    res.status(appError.status).json({
      error: { code: appError.code, message: appError.message, details: appError.details },
    });
    return;
  }
  if (err instanceof AppError) {
    const body: { error: { code: string; message: string; details?: unknown } } = {
      error: { code: err.code, message: err.message },
    };
    if (err.details !== undefined) body.error.details = err.details;
    const headers: Record<string, string> = {};
    if (err.retryAfter !== undefined) headers["Retry-After"] = String(Math.ceil(err.retryAfter));
    res.set(headers);
    res.status(err.status).json(body);
    return;
  }
  // Unexpected error: log server-side, return generic 500.
  console.error("[internal-error]", err);
  res.status(500).json({ error: { code: ErrorCode.Internal, message: "Internal server error" } });
}

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

export function asyncHandler(handler: AsyncHandler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    handler(req, res, next).catch(next);
  };
}
