import { Response } from 'express';
interface SuccessOptions {
  message?: string;
  data?: unknown;
  meta?: unknown;
  statusCode?: number;
}
interface ErrorOptions {
  code: string;
  message: string;
  statusCode: number;
  details?: unknown;
  path: string;
  method: string;
  correlationId: string;
}
export const ApiResponse = {
  success(res: Response, options: SuccessOptions = {}): Response {
    const { message = 'Success', data = null, meta, statusCode = 200 } = options;
    return res.status(statusCode).json({ success: true, message, data, ...(meta ? { meta } : {}) });
  },
  created(res: Response, options: SuccessOptions = {}): Response {
    return ApiResponse.success(res, {
      ...options,
      statusCode: 201,
      message: options.message ?? 'Created',
    });
  },
  noContent(res: Response): Response {
    return res.status(204).send();
  },
  error(res: Response, options: ErrorOptions): Response {
    return res.status(options.statusCode).json({
      success: false,
      error: {
        code: options.code,
        message: options.message,
        statusCode: options.statusCode,
        ...(options.details ? { details: options.details } : {}),
        path: options.path,
        method: options.method,
        timestamp: new Date().toISOString(),
        correlationId: options.correlationId,
      },
    });
  },
};
