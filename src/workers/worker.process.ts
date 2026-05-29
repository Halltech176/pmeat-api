import '../config';
import { connectDatabase, disconnectDatabase } from '../database/connection';
import { logger } from '../common/logging/logger';
import { appConfig, databaseConfig, loggingConfig, redisConfig } from '../config';
import { queueWorkerNames, startQueueWorkers, stopQueueWorkers } from './worker.manager';
import { connectRedis, disconnectRedis } from '../redis/client';
import { redactConnectionUrl } from '../common/utils/connection-url.util';

function bootLog(event: string, meta: Record<string, string | number | boolean> = {}): void {
  const fields = Object.entries(meta)
    .map(([key, value]) => `${key}=${value}`)
    .join(' ');
  process.stdout.write(`[PMEAT:workers] ${event}${fields ? ` ${fields}` : ''}\n`);
}

function bootError(message: string): void {
  process.stderr.write(`[PMEAT:workers] ${message}\n`);
}

async function startWorkers(): Promise<void> {
  bootLog('workers.starting', {
    env: appConfig.env,
    logs: loggingConfig.transports.join(','),
    redis: redactConnectionUrl(redisConfig.url),
  });
  bootLog('database.connecting', {
    url: redactConnectionUrl(databaseConfig.url),
  });
  await connectDatabase();
  bootLog('database.connected');
  bootLog('redis.connecting', {
    url: redactConnectionUrl(redisConfig.url),
  });
  await connectRedis();
  bootLog('redis.connected');

  const workers = await startQueueWorkers();
  bootLog('workers.ready', { queues: queueWorkerNames.join(',') });
  const shutdown = async (): Promise<void> => {
    bootLog('workers.stopping');
    logger.info('Shutting down workers...');
    await stopQueueWorkers(workers);
    await disconnectRedis();
    await disconnectDatabase();
    process.exit(0);
  };
  process.on('SIGTERM', () => {
    void shutdown();
  });
  process.on('SIGINT', () => {
    void shutdown();
  });
}
startWorkers().catch((err) => {
  bootError(`Worker startup failed: ${err instanceof Error ? err.message : String(err)}`);
  logger.error({ err }, 'Worker startup failed');
  process.exit(1);
});
