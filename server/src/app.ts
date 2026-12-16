import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env } from "./config/env";
import { apiRouter } from "./routes";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { apiLimiter } from "./middleware/rateLimit";
import { docsRouter, setEndpointRegistry } from "./openapi/registry";
import { endpointRegistry } from "./openapi/endpoints";

export function createApp(): express.Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(
    cors({
      origin: [env.WEB_ORIGIN],
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    })
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.use("/api/v1", apiLimiter);
  app.use("/api/v1/docs", docsRouter);
  app.use("/api/v1", apiRouter);

  setEndpointRegistry(endpointRegistry);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
