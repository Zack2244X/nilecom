import { buildOpenApiDocument } from "../openapi/registry";
import { endpointRegistry } from "../openapi/endpoints";
import { writeFileSync, mkdirSync } from "node:fs";

// Generates the Postman collection (docs/postman/) from the Zod-driven OpenAPI registry.

const doc = buildOpenApiDocument(endpointRegistry) as Record<string, any>;
const items: any[] = [];
const folderMap: Record<string, any> = {};
for (const [path, methods] of Object.entries(doc.paths as Record<string, any>)) {
  for (const [method, op] of Object.entries(methods as Record<string, any>)) {
    const tag = (op.tags?.[0] as string) ?? "API";
    folderMap[tag] ??= { name: tag, item: [] };
    const raw = "{{baseUrl}}" + path.replace(/:([A-Za-z_]+)/g, "{{$1}}");
    folderMap[tag].item.push({
      name: method.toUpperCase() + " " + path,
      request: {
        method: method.toUpperCase(),
        header: [
          ...(method !== "get" && method !== "head"
            ? [{ key: "X-CSRF-Token", value: "{{csrfToken}}" }]
            : []),
          ...(path.includes("purchase") || path.includes("payments") || path.includes("reverse")
            ? [{ key: "Idempotency-Key", value: "{{$guid}}" }]
            : []),
          ...(["get", "post", "patch", "put", "delete"].includes(method)
            ? [{ key: "Authorization", value: "Bearer {{accessToken}}" }]
            : []),
        ],
        url: {
          raw,
          host: ["{{baseUrl}}"],
          path: path.split("/").filter(Boolean).map((seg) => seg.replace(/^:/, "")),
        },
        ...(op.requestBody
          ? { body: { mode: "raw", raw: "{}", options: { raw: { language: "json" } } } }
          : {}),
      },
    });
  }
}
for (const folder of Object.values(folderMap)) items.push(folder);
const collection = {
  info: {
    name: "Nile Telecom API",
    _postman_id: "nile-telecom-0001",
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    description:
      "Import, set baseUrl. Login via POST /auth/login (copy data.accessToken into accessToken and the nile_csrf cookie value into csrfToken), then the authenticated folders run directly.",
  },
  variable: [
    { key: "baseUrl", value: "http://localhost:4000/api/v1" },
    { key: "csrfToken", value: "paste-nile_csrf-cookie-value" },
    { key: "accessToken", value: "paste-access-token-from-login" },
  ],
  item: items,
};
mkdirSync("../docs/postman", { recursive: true });
writeFileSync("../docs/postman/Nile Telecom.postman_collection.json", JSON.stringify(collection, null, 2));
const requests = items.reduce((sum, f) => sum + f.item.length, 0);
console.log("collection written: folders=" + items.length + " requests=" + requests);
process.exit(0);
