import { Router } from "express";
import { authRouter } from "../controllers/auth.controller";
import { portalRouter, publicRouter } from "../controllers/portal.controller";
import { adminRouter } from "../controllers/admin.controller";

export const apiRouter = Router();

// Domain routers: auth, customer portal and the isolated admin area.

apiRouter.use("/auth", authRouter);
apiRouter.use("/", publicRouter);
apiRouter.use("/", portalRouter);
apiRouter.use("/admin", adminRouter);
