import { Request, Response, Router } from "express";
import { z } from "zod";
import { env } from "../config/env";

// OpenAPI document generated from the Zod definitions of the endpoints.
// Served at /api/v1/docs (JSON) and /api/v1/docs/ui (viewer page).

export interface EndpointSpec {
  method: string;
  path: string;
  tag: string;
  summary: string;
  auth: "none" | "customer" | "admin" | "any";
  body?: z.ZodSchema;
  query?: z.ZodSchema;
  responses: Record<string, { description: string; schema?: z.ZodSchema }>;
  sortOverride?: string;
}

function zodToSchema(schema: z.ZodSchema): Record<string, unknown> {
  const json = (schema as unknown as { _def?: unknown })._def as { typeName?: string } | undefined;
  const typeName = json?.typeName ?? "";
  switch (typeName) {
    case "ZodString":
      return { type: "string" };
    case "ZodNumber":
      return { type: "number" };
    case "ZodBoolean":
      return { type: "boolean" };
    default:
      return { type: "string", description: "validated by Zod at runtime" };
  }
}

function zodToProperties(schema: z.ZodSchema): Record<string, unknown> {
  const shape = (schema as unknown as { shape?: Record<string, z.ZodSchema> }).shape;
  if (!shape) return { value: zodToSchema(schema) };
  const props: Record<string, unknown> = {};
  for (const [key, sub] of Object.entries(shape)) props[key] = zodToSchema(sub);
  return props;
}

export function buildOpenApiDocument(endpoints: EndpointSpec[]): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const ep of endpoints) {
    const key = ep.path.replace(/:([A-Za-z_]+)/g, "{$1}");
    paths[key] ??= {};
    const parameters: Array<Record<string, unknown>> = [];
    if (ep.query) {
      const props = zodToProperties(ep.query);
      for (const [name, prop] of Object.entries(props)) {
        parameters.push({ name, in: "query", required: false, schema: prop });
      }
    }
    if (ep.path.includes("{")) {
      for (const match of ep.path.matchAll(/:([A-Za-z_]+)/g)) {
        parameters.push({ name: match[1], in: "path", required: true, schema: { type: "integer" } });
      }
    }
    const security = ep.auth === "none" ? [] : [{ bearerAuth: [] }];
    paths[key][ep.method.toLowerCase()] = {
      tags: [ep.tag],
      summary: ep.summary,
      security,
      parameters,
      ...(ep.body ? { requestBody: { content: { "application/json": { schema: { type: "object", properties: zodToProperties(ep.body) } } } } } : {}),
      responses: Object.fromEntries(
        Object.entries(ep.responses).map(([code, r]) => [
          code,
          { description: r.description, ...(r.schema ? { content: { "application/json": { schema: { type: "object", properties: zodToProperties(r.schema) } } } } : {}) },
        ])
      ),
    };
  }

  return {
    openapi: "3.0.3",
    info: {
      title: "Nile Telecom API",
      version: "1.0.0",
      description:
        "Prepaid telecom platform API. Unified response contract: success { success, data }, failure { error: { code, message, details? } }. Pagination defaults: page=1, limit=20 (max 100), newest first, meta always present.",
    },
    servers: [{ url: env.WEB_ORIGIN === "http://localhost:5173" ? "http://localhost:4000" : "" }],
    components: {
      securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
    },
    paths,
  };
}

export const docsRouter = Router();

let currentDoc: Record<string, unknown> | null = null;

export function setEndpointRegistry(endpoints: EndpointSpec[]): void {
  currentDoc = buildOpenApiDocument(endpoints);
}

docsRouter.get("/", (_req: Request, res: Response) => {
  if (!currentDoc) {
    res.status(503).json({ error: { code: "INTERNAL", message: "OpenAPI registry not initialized" } });
    return;
  }
  res.json(currentDoc);
});

docsRouter.get("/ui", (_req: Request, res: Response) => {
  res.type("html").send(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Nile Telecom API docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
</head>
<body>
  <div id="swagger"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.swaggerUIBundle = SwaggerUIBundle({ url: "/api/v1/docs", dom_id: "#swagger" });
  </script>
</body>
</html>`);
});
