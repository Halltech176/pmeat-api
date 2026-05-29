import { Request, Response } from 'express';
import { ApiResponse } from '../responses/api.response';
import { ErrorCodes } from '../constants/error.codes';
export const notFoundMiddleware = (req: Request, res: Response): void => {
  ApiResponse.error(res, {
    code: ErrorCodes.NOT_FOUND,
    message: 'Route ' + req.method + ' ' + req.path + ' not found',
    statusCode: 404,
    path: req.path,
    method: req.method,
    correlationId: req.correlationId ?? 'unknown',
  });
};
