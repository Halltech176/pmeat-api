import { Worker, Job } from 'bullmq';
import { redisClient } from '../redis/client';
import { logger } from '../common/logging/logger';
import { NotificationJobData } from '../jobs/job.types';
import { NotificationService } from '../modules/notifications/notification.service';
import { attachWorkerEvents } from './worker.events';
export function createNotificationWorker(): Worker {
  return attachWorkerEvents(
    new Worker<NotificationJobData>(
      'notification',
      async (job: Job<NotificationJobData>) => {
        await NotificationService.saveImmediate(job.data);
        logger.info(
          { jobId: job.id, name: job.name, userId: job.data.userId },
          'Notification saved',
        );
      },
      { connection: redisClient, concurrency: 5 },
    ),
    'notification',
  );
}
