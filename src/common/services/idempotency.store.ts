import crypto from 'crypto';
import { IdempotencyStatus } from '../constants/app.constants';
import { redisClient } from '../../redis/client';

const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

export interface IdempotencyRecord {
  endpoint: string;
  method: string;
  requestHash: string;
  responseBody?: unknown;
  statusCode?: number;
  status: (typeof IdempotencyStatus)[keyof typeof IdempotencyStatus];
}

function redisKey(key: string, userId: string): string {
  return `idempotency:${userId}:${key}`;
}

export function hashRequestPayload(value: unknown): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(value ?? null))
    .digest('hex');
}

export const IdempotencyStore = {
  async find(key: string, userId: string): Promise<IdempotencyRecord | null> {
    const stored = await redisClient.get(redisKey(key, userId));
    return stored ? (JSON.parse(stored) as IdempotencyRecord) : null;
  },

  async acquire(
    key: string,
    userId: string,
    record: Pick<IdempotencyRecord, 'endpoint' | 'method' | 'requestHash'>,
  ): Promise<boolean> {
    const result = await redisClient.eval(
      `
        local current = redis.call('GET', KEYS[1])
        if not current then
          redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
          return 1
        end
        local decoded = cjson.decode(current)
        if decoded.status == 'failed' then
          redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
          return 1
        end
        return 0
      `,
      1,
      redisKey(key, userId),
      JSON.stringify({ ...record, status: IdempotencyStatus.PROCESSING }),
      String(IDEMPOTENCY_TTL_SECONDS),
    );

    return result === 1;
  },

  async complete(key: string, userId: string, record: IdempotencyRecord): Promise<void> {
    await redisClient.set(
      redisKey(key, userId),
      JSON.stringify({ ...record, status: IdempotencyStatus.COMPLETED }),
      'EX',
      IDEMPOTENCY_TTL_SECONDS,
    );
  },

  async fail(key: string, userId: string, record: IdempotencyRecord): Promise<void> {
    await redisClient.set(
      redisKey(key, userId),
      JSON.stringify({ ...record, status: IdempotencyStatus.FAILED }),
      'EX',
      IDEMPOTENCY_TTL_SECONDS,
    );
  },
};
