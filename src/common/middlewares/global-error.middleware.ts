import { Request, Response, NextFunction } from 'express';
import { Prisma } from '@prisma/client';
import jwt from 'jsonwebtoken';
import { ZodError } from 'zod';
import { AppError } from '../errors/AppError';
import { ApiResponse } from '../responses/api.response';
import { ErrorCodes } from '../constants/error.codes';
import { logger, logError } from '../logging/logger';
import { appConfig } from '../../config';

function readPath(value: unknown, path: string[]): unknown {
  let current = value;
  for (const key of path) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

function prismaErrorCode(err: unknown): string | undefined {
  if (err instanceof Prisma.PrismaClientKnownRequestError) return err.code;
  const code = readPath(err, ['code']);
  if (typeof code === 'string') return code;
  const originalCode = readPath(err, ['meta', 'driverAdapterError', 'cause', 'originalCode']);
  if (typeof originalCode === 'string') return originalCode;
  return undefined;
}

function prismaErrorFields(err: unknown): string[] {
  const metaTarget = readPath(err, ['meta', 'target']);
  if (Array.isArray(metaTarget)) return metaTarget.map(String);
  const constraintFields = readPath(err, [
    'meta',
    'driverAdapterError',
    'cause',
    'constraint',
    'fields',
  ]);
  if (Array.isArray(constraintFields)) return constraintFields.map(String);
  return [];
}

function duplicateMessage(fields: string[]): string {
  if (fields.includes('email')) return 'Email already registered';
  return fields.length
    ? `Duplicate value for unique field: ${fields.join(', ')}`
    : 'Duplicate value for unique field';
}

function duplicateDetails(fields: string[]): Record<string, unknown> | undefined {
  return fields.length ? { fields } : undefined;
}

export const globalErrorMiddleware = (
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  const correlationId = req.correlationId ?? 'unknown';
  const path = req.path;
  const method = req.method;
  if (err instanceof AppError && err.isOperational) {
    const level = err.statusCode >= 500 ? 'error' : err.statusCode >= 400 ? 'warn' : 'info';
    logger[level](
      {
        event: 'operational_error',
        err,
        correlationId,
        requestId: correlationId,
        method,
        path,
        statusCode: err.statusCode,
        errorCode: err.code,
        details: err.details,
        userId: req.currentUser?.id?.toString(),
      },
      err.message,
    );
    ApiResponse.error(res, {
      code: err.code,
      message: err.message,
      statusCode: err.statusCode,
      details: err.details,
      path,
      method,
      correlationId,
    });
    return;
  }
  const prismaCode = prismaErrorCode(err);
  if (err instanceof Prisma.PrismaClientValidationError) {
    logger.warn(
      {
        event: 'prisma_validation_error',
        correlationId,
        requestId: correlationId,
        method,
        path,
        statusCode: 422,
        details: err.message,
        userId: req.currentUser?.id?.toString(),
      },
      'Prisma validation failed',
    );
    ApiResponse.error(res, {
      code: ErrorCodes.VALIDATION_ERROR,
      message: 'Validation failed',
      statusCode: 422,
      details: {
        message: 'The request contains a value that is not valid for this operation.',
      },
      path,
      method,
      correlationId,
    });
    return;
  }
  if (prismaCode === 'P2002' || prismaCode === '23505') {
    const fields = prismaErrorFields(err);
    const message = duplicateMessage(fields);
    logger.warn(
      {
        event: 'duplicate_key_error',
        err,
        correlationId,
        requestId: correlationId,
        method,
        path,
        statusCode: 409,
        details: duplicateDetails(fields),
        userId: req.currentUser?.id?.toString(),
      },
      message,
    );
    ApiResponse.error(res, {
      code: ErrorCodes.DUPLICATE_KEY,
      message,
      statusCode: 409,
      details: duplicateDetails(fields),
      path,
      method,
      correlationId,
    });
    return;
  }
  if (prismaCode === 'P2003' || prismaCode === '23503') {
    logger.warn(
      {
        event: 'foreign_key_error',
        err,
        correlationId,
        requestId: correlationId,
        method,
        path,
        statusCode: 400,
        userId: req.currentUser?.id?.toString(),
      },
      'Related record does not exist',
    );
    ApiResponse.error(res, {
      code: ErrorCodes.BAD_REQUEST,
      message: 'Related record does not exist',
      statusCode: 400,
      path,
      method,
      correlationId,
    });
    return;
  }
  if (prismaCode === 'P2025') {
    logger.warn(
      {
        event: 'record_not_found_error',
        err,
        correlationId,
        requestId: correlationId,
        method,
        path,
        statusCode: 404,
        userId: req.currentUser?.id?.toString(),
      },
      'Record not found',
    );
    ApiResponse.error(res, {
      code: ErrorCodes.NOT_FOUND,
      message: 'Record not found',
      statusCode: 404,
      path,
      method,
      correlationId,
    });
    return;
  }
  if (err instanceof ZodError) {
    logger.warn(
      {
        event: 'request_validation_error',
        correlationId,
        requestId: correlationId,
        method,
        path,
        statusCode: 400,
        details: err.errors,
        userId: req.currentUser?.id?.toString(),
      },
      'Request validation failed',
    );
    ApiResponse.error(res, {
      code: ErrorCodes.VALIDATION_ERROR,
      message: 'Validation failed',
      statusCode: 400,
      details: err.errors,
      path,
      method,
      correlationId,
    });
    return;
  }
  if (err instanceof jwt.TokenExpiredError || err instanceof jwt.JsonWebTokenError) {
    logger.warn(
      {
        event: 'token_error',
        err,
        correlationId,
        requestId: correlationId,
        method,
        path,
        statusCode: 401,
        userId: req.currentUser?.id?.toString(),
      },
      err instanceof jwt.TokenExpiredError ? 'Token expired' : 'Invalid token',
    );
    ApiResponse.error(res, {
      code:
        err instanceof jwt.TokenExpiredError ? ErrorCodes.TOKEN_EXPIRED : ErrorCodes.TOKEN_INVALID,
      message: err instanceof jwt.TokenExpiredError ? 'Token expired' : 'Invalid token',
      statusCode: 401,
      path,
      method,
      correlationId,
    });
    return;
  }
  logError(req, err, 'Unhandled error');
  ApiResponse.error(res, {
    code: ErrorCodes.INTERNAL_ERROR,
    message: appConfig.isProduction
      ? 'Internal server error'
      : err instanceof Error
        ? err.message
        : 'Unknown error',
    statusCode: 500,
    path,
    method,
    correlationId,
  });
};
