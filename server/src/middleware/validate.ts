import { NextFunction, Request, Response } from "express";
import { z, ZodSchema } from "zod";

// Zod validation of body, query and params for every endpoint (422 on failure).
export interface ValidatedSchemas {
  body?: ZodSchema;
  query?: ZodSchema;
  params?: ZodSchema;
}

export function validate(schemas: ValidatedSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schemas.body) req.body = schemas.body.parse(req.body);
      if (schemas.query) {
        const parsed = schemas.query.parse(req.query);
        Object.defineProperty(req, "validatedQuery", { value: parsed, enumerable: true, writable: false });
      }
      if (schemas.params) {
        const parsed = schemas.params.parse(req.params);
        Object.defineProperty(req, "validatedParams", { value: parsed, enumerable: true, writable: false });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function getValidatedQuery<T>(req: Request): T {
  return (req as Request & { validatedQuery?: T }).validatedQuery as T;
}

export function getValidatedParams<T>(req: Request): T {
  return (req as Request & { validatedParams?: T }).validatedParams as T;
}

export const idParamSchema = z.object({ id: z.coerce.number().int().positive() });
