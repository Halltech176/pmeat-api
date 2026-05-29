import { Worker, Job } from 'bullmq';
import { redisClient } from '../redis/client';
import { AuditJobData } from '../jobs/job.types';
import { AuditLogRepository } from '../modules/audit-logs/audit-log.repository';
import { logger } from '../common/logging/logger';
import { attachWorkerEvents } from './worker.events';
export function createAuditWorker(): Worker {
  return attachWorkerEvents(
    new Worker<AuditJobData>(
      'audit',
      async (job: Job<AuditJobData>) => {
        await AuditLogRepository.create(job.data);
        logger.debug(
          {
            jobId: job.id,
            action: job.data.action,
            entityType: job.data.entityType,
            entityId: job.data.entityId,
          },
          'Audit log saved',
        );
      },
      { connection: redisClient, concurrency: 10 },
    ),
    'audit',
  );
}
