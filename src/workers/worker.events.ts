import { Worker } from 'bullmq';
import { logger } from '../common/logging/logger';

export function attachWorkerEvents(worker: Worker, queueName: string): Worker {
  worker.on('completed', (job) => {
    logger.debug({ queueName, jobId: job.id, jobName: job.name }, 'Worker job completed');
  });

  worker.on('failed', (job, err) => {
    logger.error(
      {
        queueName,
        jobId: job?.id,
        jobName: job?.name,
        attemptsMade: job?.attemptsMade,
        err,
      },
      'Worker job failed',
    );
  });

  worker.on('error', (err) => {
    logger.error({ queueName, err }, 'Worker error');
  });

  return worker;
}
