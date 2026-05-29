import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './database/connection';
import { appConfig, databaseConfig, emailConfig, loggingConfig, redisConfig } from './config';
import { logger } from './common/logging/logger';
import { startQueueWorkers, StartedQueueWorkers, stopQueueWorkers } from './workers/worker.manager';
import { connectRedis, disconnectRedis } from './redis/client';
import { redactConnectionUrl } from './common/utils/connection-url.util';

function bootLog(event: string, meta: Record<string, string | number | boolean> = {}): void {
  const fields = Object.entries(meta)
    .map(([key, value]) => `${key}=${value}`)
    .join(' ');
  process.stdout.write(`[PMEAT] ${event}${fields ? ` ${fields}` : ''}\n`);
}

function bootError(message: string): void {
  process.stderr.write(`[PMEAT] ${message}\n`);
}

async function startServer(): Promise<void> {
  let queueWorkers: StartedQueueWorkers | undefined;

  bootLog('server.starting', {
    env: appConfig.env,
    port: appConfig.port,
    logs: loggingConfig.transports.join(','),
    email: emailConfig.provider,
    workers: appConfig.startWorkersWithApi ? 'embedded' : 'external',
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

  if (appConfig.startWorkersWithApi) {
    bootLog('workers.starting', { mode: 'embedded' });
    queueWorkers = await startQueueWorkers();
    bootLog('workers.ready', { mode: 'embedded' });
  }

  const app = createApp();
  const server = app.listen(appConfig.port, () => {
    bootLog('server.ready', {
      url: `http://localhost:${appConfig.port}${appConfig.apiPrefix}`,
      health: `http://localhost:${appConfig.port}/health`,
    });
    logger.info(
      { port: appConfig.port, env: appConfig.env, prefix: appConfig.apiPrefix },
      appConfig.name + ' server started',
    );
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      bootError(`server.error code=EADDRINUSE port=${appConfig.port}`);
    } else {
      bootError(`server.error message=${err.message}`);
    }

    logger.fatal({ err }, 'HTTP server failed');
    process.exit(1);
  });

  const shutdown = async (signal: string): Promise<void> => {
    bootLog('server.stopping', { signal });
    logger.info({ signal }, 'Shutdown signal received');
    server.close(() => {
      void stopQueueWorkers(queueWorkers)
        .then(() => disconnectRedis())
        .then(() => disconnectDatabase())
        .then(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 30000);
  };
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('unhandledRejection', (reason) => {
    logger.error({ reason }, 'Unhandled promise rejection');
    process.exit(1);
  });
  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'Uncaught exception');
    process.exit(1);
  });
}
startServer().catch((err) => {
  bootError(`server.start_failed message=${err instanceof Error ? err.message : String(err)}`);
  logger.fatal({ err }, 'Server startup failed');
  process.exit(1);
});
