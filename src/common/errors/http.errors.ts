import { AppError } from './AppError';
import { ErrorCodes } from '../constants/error.codes';
export const BadRequestError = (message: string, details?: unknown) =>
  new AppError(message, 400, ErrorCodes.BAD_REQUEST, true, details);
export const UnauthorizedError = (message = 'Unauthorized') =>
  new AppError(message, 401, ErrorCodes.UNAUTHORIZED);
export const ForbiddenError = (message = 'Forbidden') =>
  new AppError(message, 403, ErrorCodes.FORBIDDEN);
export const NotFoundError = (message: string) => new AppError(message, 404, ErrorCodes.NOT_FOUND);
export const ConflictError = (message: string, details?: unknown) =>
  new AppError(message, 409, ErrorCodes.CONFLICT, true, details);
export const UnprocessableError = (message: string, details?: unknown) =>
  new AppError(message, 422, ErrorCodes.UNPROCESSABLE, true, details);
export const RateLimitError = (message = 'Too many requests') =>
  new AppError(message, 429, ErrorCodes.RATE_LIMITED);
export const InternalError = (message = 'Internal server error') =>
  new AppError(message, 500, ErrorCodes.INTERNAL_ERROR, false);
export const ExternalServiceError = (service: string, details?: unknown) =>
  new AppError(
    'External service error: ' + service,
    502,
    ErrorCodes.EXTERNAL_SERVICE_ERROR,
    true,
    details,
  );
export const QueueError = (queue: string, details?: unknown) =>
  new AppError('Queue error: ' + queue, 500, ErrorCodes.QUEUE_ERROR, true, details);
