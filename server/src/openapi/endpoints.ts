import { EndpointSpec } from "./registry";
import { z } from "zod";

// Endpoint registry that feeds the OpenAPI document (grows with each phase).
export const loginBody = z.object({ Email: z.string().email(), Password: z.string().min(1) });

export const endpointRegistry: EndpointSpec[] = [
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
