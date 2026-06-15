import { Request, Response, NextFunction } from 'express';
import { IdempotencyStatus } from '../constants/app.constants';
import { IdempotencyStore, hashRequestPayload } from '../services/idempotency.store';
import { asyncWrapper } from '../utils/app.utils';
import { BadRequestError, ConflictError } from '../errors/http.errors';
export const idempotency = asyncWrapper(async (req: Request, res: Response, next: NextFunction) => {
  const header = req.headers['idempotency-key'];
  const key = Array.isArray(header) ? header[0] : header;
  if (!key) {
    next();
    return;
  }
  const userId = req.currentUser?.id?.toString() ?? 'anonymous';
  const requestHash = hashRequestPayload({ body: req.body, path: req.path, method: req.method });
  const existing = await IdempotencyStore.find(key, userId);
  if (existing) {
    if (existing.requestHash !== requestHash)
      throw BadRequestError('Idempotency key was already used with a different request');
    if (existing.status === IdempotencyStatus.COMPLETED && existing.responseBody !== undefined) {
      res.status(existing.statusCode ?? 200).json(existing.responseBody);
      return;
    }
    if (existing.status === IdempotencyStatus.PROCESSING)
      throw ConflictError('Request is still being processed. Retry after a moment.');
  }
  const record = {
    endpoint: req.path,
    method: req.method,
    requestHash,
    status: IdempotencyStatus.PROCESSING,
  };
  const locked = await IdempotencyStore.acquire(key, userId, record);
  if (!locked) throw ConflictError('Request is still being processed. Retry after a moment.');
  let settled = false;
  const originalJson = res.json.bind(res);
  res.json = (body: unknown) => {
    settled = true;
    void IdempotencyStore.complete(key, userId, {
      ...record,
      responseBody: body,
      statusCode: res.statusCode,
    }).catch(() => undefined);
    return originalJson(body);
  };
  res.on('finish', () => {
    if (!settled && res.statusCode >= 400) {
      void IdempotencyStore.fail(key, userId, record).catch(() => undefined);
    }
  });
  next();
});
