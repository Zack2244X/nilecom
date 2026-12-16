// Unified pagination (10-technical.md section 4): page=1, limit=20, cap 100,
// default sort newest first, meta always present in list responses.

import { z } from "zod";
import { validationError } from "./errors";

export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export function parsePagination(query: Record<string, unknown>): { page: number; limit: number; skip: number } {
  const parsed = paginationSchema.safeParse(query);
  if (!parsed.success) throw validationError(parsed.error.issues);
  return { page: parsed.data.page, limit: parsed.data.limit, skip: (parsed.data.page - 1) * parsed.data.limit };
}

export function buildMeta(total: number, page: number, limit: number): {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
} {
  return { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}
