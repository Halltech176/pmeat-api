import Redis from 'ioredis';
import { redisConfig } from '../config';
import { logger } from '../common/logging/logger';
import { redactConnectionUrl } from '../common/utils/connection-url.util';

const REDIS_CONNECT_TIMEOUT_MS = 10000;

export const redisClient = new Redis(redisConfig.url, {
  maxRetriesPerRequest: redisConfig.maxRetriesPerRequest,
  enableReadyCheck: redisConfig.enableReadyCheck,
  lazyConnect: true,
});

let redisConnectionPromise: Promise<void> | undefined;

redisClient.on('connect', () => logger.info('Redis connected'));
redisClient.on('ready', () => logger.info('Redis ready'));
redisClient.on('error', (err) => logger.error({ err }, 'Redis error'));
redisClient.on('close', () => logger.warn('Redis connection closed'));
redisClient.on('reconnecting', () => logger.info('Redis reconnecting'));

function waitForRedisReady(timeoutMs = REDIS_CONNECT_TIMEOUT_MS): Promise<void> {
  if (redisClient.status === 'ready') return Promise.resolve();

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error(`Redis did not become ready within ${timeoutMs}ms`));
    }, timeoutMs);

    const onReady = () => {
      cleanup();
      resolve();
    };
    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      clearTimeout(timeout);
      redisClient.off('ready', onReady);
      redisClient.off('error', onError);
    };

    redisClient.once('ready', onReady);
    redisClient.once('error', onError);
  });
}

export async function connectRedis(): Promise<void> {
  if (!redisConnectionPromise) {
    redisConnectionPromise = (async () => {
      if (redisClient.status === 'wait' || redisClient.status === 'end') {
        await redisClient.connect();
      } else {
        await waitForRedisReady();
      }

      await redisClient.ping();
      logger.info({ url: redactConnectionUrl(redisConfig.url) }, 'Redis ping succeeded');
    })().finally(() => {
      redisConnectionPromise = undefined;
    });
  }

  await redisConnectionPromise;
}

export async function disconnectRedis(): Promise<void> {
  if (redisClient.status === 'end') return;

  await redisClient.quit();
  logger.info('Redis disconnected cleanly');
}
