import { NextFunction, Request, Response } from 'express';
import { IdempotencyStatus } from '../constants/app.constants';
import { hashRequestPayload, IdempotencyStore } from '../services/idempotency.store';
import { idempotency } from './idempotency.middleware';

function request(key = 'request-key') {
  return {
    headers: { 'idempotency-key': key },
    currentUser: { id: 'user-id' },
    body: { value: 1 },
    path: '/resource',
    method: 'POST',
  } as unknown as Request;
}

function response() {
  const listeners = new Map<string, () => void>();
  const status = jest.fn(function status(this: Response, code: number) {
    this.statusCode = code;
    return this;
  });
  const res = {
    statusCode: 200,
    status,
    json: jest.fn(function json(this: Response) {
      return this;
    }),
    on(event: string, listener: () => void) {
      listeners.set(event, listener);
      return this;
    },
  } as unknown as Response;
  return { res, status, finish: () => listeners.get('finish')?.() };
}

describe('idempotency middleware', () => {
  const requestHash = hashRequestPayload({
    body: { value: 1 },
    path: '/resource',
    method: 'POST',
  });

  it('replays the original status code and body', async () => {
    jest.spyOn(IdempotencyStore, 'find').mockResolvedValue({
      endpoint: '/resource',
      method: 'POST',
      requestHash,
      status: IdempotencyStatus.COMPLETED,
      statusCode: 201,
      responseBody: { success: true },
    });
    const { res, status } = response();
    const next = jest.fn() as NextFunction;

    idempotency(request(), res, next);
    await new Promise((resolve) => setImmediate(resolve));

    expect(status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ success: true });
    expect(next).not.toHaveBeenCalled();
  });

  it('allows a failed key to be acquired again and stores the response status', async () => {
    jest.spyOn(IdempotencyStore, 'find').mockResolvedValue({
      endpoint: '/resource',
      method: 'POST',
      requestHash,
      status: IdempotencyStatus.FAILED,
    });
    jest.spyOn(IdempotencyStore, 'acquire').mockResolvedValue(true);
    const complete = jest.spyOn(IdempotencyStore, 'complete').mockResolvedValue();
    const { res } = response();
    const next = jest.fn() as NextFunction;

    idempotency(request(), res, next);
    await new Promise((resolve) => setImmediate(resolve));
    res.status(201).json({ success: true });
    await new Promise((resolve) => setImmediate(resolve));

    expect(next).toHaveBeenCalled();
    expect(complete).toHaveBeenCalledWith(
      'request-key',
      'user-id',
      expect.objectContaining({ statusCode: 201, responseBody: { success: true } }),
    );
  });
});
