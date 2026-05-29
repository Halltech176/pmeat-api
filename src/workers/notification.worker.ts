import { Worker, Job } from 'bullmq';
import { redisClient } from '../redis/client';
import { logger } from '../common/logging/logger';
import { attachWorkerEvents } from './worker.events';
export function createNotificationWorker(): Worker {
  return attachWorkerEvents(
    new Worker<Record<string, unknown>>(
      'notification',
      async (job: Job<Record<string, unknown>>) => {
        logger.info(
          { jobId: job.id, name: job.name, keys: Object.keys(job.data) },
          'Notification job accepted',
        );
      },
      { connection: redisClient, concurrency: 5 },
    ),
    'notification',
  );
}
