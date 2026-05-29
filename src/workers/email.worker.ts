import { Worker, Job } from 'bullmq';
import { redisClient } from '../redis/client';
import { EmailJobData } from '../jobs/job.types';
import { logger } from '../common/logging/logger';
import { EmailService } from '../email/email.service';
import { attachWorkerEvents } from './worker.events';

export function createEmailWorker(): Worker {
  return attachWorkerEvents(
    new Worker<EmailJobData>(
      'email',
      async (job: Job<EmailJobData>) => {
        logger.info(
          { jobId: job.id, type: job.data.type, to: job.data.to },
          'Processing email job',
        );
        await EmailService.send(job.data);
      },
      { connection: redisClient, concurrency: 5 },
    ),
    'email',
  );
}
