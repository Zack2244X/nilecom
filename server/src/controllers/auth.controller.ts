import { Request, Response, Router } from "express";
import { z } from "zod";
import { validate } from "../middleware/validate";
import { requireAuth } from "../middleware/auth";
import { requireCsrf, issueCsrfToken, CSRF_COOKIE } from "../middleware/csrf";
import { loginLimiter } from "../middleware/rateLimit";
import { asyncHandler } from "../middleware/errorHandler";
import { login, refresh, logout } from "../services/auth.service";
import { prisma } from "../db/client";
import { env } from "../config/env";
import { AppError, ErrorCode } from "../utils/errors";

const REFRESH_COOKIE = "nile_refresh";

const loginSchema = z.object({
  Email: z.string().email(),
  Password: z.string().min(1).max(128),
});

function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "strict" as const,
    path: "/api/v1/auth",
    maxAge: env.REFRESH_TTL_DAYS * 86_400_000,
  };
}

function csrfCookieOptions() {
  return { httpOnly: false, secure: env.COOKIE_SECURE, sameSite: "strict" as const, path: "/", maxAge: env.REFRESH_TTL_DAYS * 86_400_000 };
}

function context(req: Request) {
  return { ip: req.ip, userAgent: req.headers["user-agent"] };
}

export const authRouter = Router();

authRouter.post(
  "/login",
  loginLimiter,
  validate({ body: loginSchema }),
  asyncHandler(async (req, res) => {
    const { Email, Password } = req.body as { Email: string; Password: string };
    const result = await login(Email, Password, context(req));
    res.cookie(REFRESH_COOKIE, result.refreshToken, refreshCookieOptions());
    res.cookie(CSRF_COOKIE, issueCsrfToken(), csrfCookieOptions());
    res.json({
      success: true,
      data: {
        accessToken: result.accessToken,
        expiresIn: result.expiresIn,
        user: result.user,
      },
    });
  })
);

authRouter.post(
  "/refresh",
  requireCsrf,
  asyncHandler(async (req, res) => {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (typeof token !== "string" || token.length === 0) {
      throw new AppError(401, ErrorCode.Unauthenticated, "No refresh session");
    }
    const result = await refresh(token, context(req));
    res.cookie(REFRESH_COOKIE, result.refreshToken, refreshCookieOptions());
    res.json({
      success: true,
      data: { accessToken: result.accessToken, expiresIn: result.expiresIn, user: result.user },
    });
  })
);

authRouter.post(
  "/logout",
  requireCsrf,
  asyncHandler(async (req, res) => {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (typeof token === "string" && token.length > 0) {
      await logout(token, context(req), req.auth?.userId, req.auth?.kind);
    }
    res.clearCookie(REFRESH_COOKIE, { path: "/api/v1/auth" });
    res.clearCookie(CSRF_COOKIE, { path: "/" });
    res.json({ success: true, data: { loggedOut: true } });
  })
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const auth = req.auth!;
    if (auth.kind === "CUSTOMER") {
      const customer = await prisma.customer.findUnique({
        where: { Customer_ID: auth.userId },
        select: { Customer_ID: true, Full_Name: true, Email: true, Customer_Status: true },
      });
      if (!customer) throw new AppError(404, ErrorCode.NotFound, "Profile not found");
      res.json({
        success: true,
        data: { id: customer.Customer_ID, name: customer.Full_Name, email: customer.Email, role: "CUSTOMER", kind: "CUSTOMER", status: customer.Customer_Status },
      });
      return;
    }
    const employee = await prisma.employee.findUnique({
      where: { Employee_ID: auth.userId },
      include: { Branch: true },
    });
    if (!employee) throw new AppError(404, ErrorCode.NotFound, "Profile not found");
    res.json({
      success: true,
      data: {
        id: employee.Employee_ID,
        name: employee.Full_Name,
        email: employee.Email,
        role: "ADMIN",
        kind: "EMPLOYEE",
        jobRole: employee.Job_Role,
        branch: { id: employee.Branch.Branch_ID, name: employee.Branch.Branch_Name },
      },
    });
  })
);

export { REFRESH_COOKIE };
