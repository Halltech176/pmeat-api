import { Request, Response, NextFunction } from 'express';
import { z, ZodSchema } from 'zod';
import { AppError } from '../errors/AppError';
import { ErrorCodes } from '../constants/error.codes';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const uuidSchema = z.string().regex(uuidPattern, 'Invalid UUID');

export const idParamSchema = z.object({
  id: uuidSchema,
});

export const listQuerySchema = z
  .object({
    page: z.string().regex(/^\d+$/).optional(),
    limit: z.string().regex(/^\d+$/).optional(),
    skip: z.string().regex(/^\d+$/).optional(),
    offset: z.string().regex(/^\d+$/).optional(),
    sort: z.string().optional(),
    sortBy: z.string().optional(),
    order: z.string().optional(),
    search: z.string().optional(),
    q: z.string().optional(),
    fields: z.string().optional(),
    select: z.string().optional(),
    period: z.string().optional(),
    from: z.string().optional(),
    to: z.string().optional(),
  })
  .passthrough();

type RequestValidationSchemas = {
  body?: ZodSchema;
  query?: ZodSchema;
  params?: ZodSchema;
};

type ValidationDetail = {
  field: string;
  message: string;
};

function zodErrorDetails(error: z.ZodError): ValidationDetail[] {
  return error.errors.flatMap((issue) => {
    if (issue.code === 'invalid_union') {
      return issue.unionErrors.flatMap((unionError) => zodErrorDetails(unionError));
    }
    return [
      {
        field: issue.path.join('.'),
        message: issue.message,
      },
    ];
  });
}

function validationError(details: unknown): AppError {
  return new AppError('Validation failed', 400, ErrorCodes.VALIDATION_ERROR, true, details);
}

function parsePart(schema: ZodSchema | undefined, value: unknown) {
  if (!schema) return { success: true as const, data: value };
  return schema.safeParse(value);
}

export const validate =
  (schema: ZodSchema) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(validationError(zodErrorDetails(result.error)));
      return;
    }
    req.body = result.data;
    next();
  };

export const validateRequest =
  (schemas: RequestValidationSchemas) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    const body = parsePart(schemas.body, req.body);
    const query = parsePart(schemas.query, req.query);
    const params = parsePart(schemas.params, req.params);
    const failures = [body, query, params].filter((result) => !result.success);

    if (failures.length > 0) {
      next(
        validationError(
          failures.flatMap((result) => (result.success ? [] : zodErrorDetails(result.error))),
        ),
      );
      return;
    }

    if (schemas.body) req.body = body.data;
    if (schemas.query) req.query = query.data;
    if (schemas.params) req.params = params.data;
    next();
  };
