import { Router } from "express";
import { authRouter } from "../controllers/auth.controller";

export const apiRouter = Router();

// Domain routers are mounted in Phase 3 (customers, lines, plans, wallet,
// payments, usage, tickets, reports, admin).

apiRouter.use("/auth", authRouter);
