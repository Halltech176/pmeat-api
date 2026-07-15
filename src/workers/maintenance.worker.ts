import { Job, Worker } from 'bullmq';
import { logger } from '../common/logging/logger';
import { dispatchOutboxEvent } from '../jobs/outbox.dispatcher';
import { AssessmentCycleService } from '../modules/assessment-cycles/assessment-cycles.service';
import { OutboxService } from '../modules/outbox/outbox.service';
import { redisClient } from '../redis/client';
import { attachWorkerEvents } from './worker.events';

export const MaintenanceJobNames = {
  ASSESSMENT_REMINDERS: 'assessment-cycle-reminders',
  ASSESSMENT_STATUS_SYNC: 'assessment-cycle-status-sync',
  DRAFT_CYCLE_REMINDERS: 'draft-cycle-overdue-reminders',
  ASSESSMENT_CYCLE_TRASH_PURGE: 'assessment-cycle-trash-purge',
  OUTBOX_PROCESS: 'transactional-outbox-process',
} as const;

type MaintenanceJobData = Record<string, never>;

export function createMaintenanceWorker(): Worker {
  return attachWorkerEvents(
    new Worker<MaintenanceJobData>(
      'maintenance',
      async (job: Job<MaintenanceJobData>) => {
        if (job.name === MaintenanceJobNames.ASSESSMENT_REMINDERS) {
          const result = await AssessmentCycleService.sendPendingAssessmentReminders();
          logger.info({ jobId: job.id, ...result }, 'Assessment reminder job completed');
          return;
        }
        if (job.name === MaintenanceJobNames.ASSESSMENT_STATUS_SYNC) {
          const result = await AssessmentCycleService.synchronizeAssessmentCycleStatuses();
          logger.info({ jobId: job.id, ...result }, 'Assessment cycle status sync completed');
          return;
        }
        if (job.name === MaintenanceJobNames.DRAFT_CYCLE_REMINDERS) {
          const result = await AssessmentCycleService.sendOverdueDraftCycleReminders();
          logger.info({ jobId: job.id, ...result }, 'Draft cycle reminder job completed');
          return;
        }
        if (job.name === MaintenanceJobNames.ASSESSMENT_CYCLE_TRASH_PURGE) {
          const result = await AssessmentCycleService.purgeExpiredAssessmentCycleTrash();
          logger.info({ jobId: job.id, ...result }, 'Assessment cycle trash purge completed');
          return;
        }
        if (job.name === MaintenanceJobNames.OUTBOX_PROCESS) {
          const result = await OutboxService.processPending(dispatchOutboxEvent);
          logger.info({ jobId: job.id, ...result }, 'Transactional outbox job completed');
          return;
        }
        logger.warn({ jobId: job.id, name: job.name }, 'Unknown maintenance job ignored');
      },
      { connection: redisClient, concurrency: 1 },
    ),
    'maintenance',
  );
}
