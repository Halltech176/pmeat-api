import { Job, Worker } from 'bullmq';
import { logger } from '../common/logging/logger';
import { AssessmentCycleService } from '../modules/assessment-cycles/assessment-cycles.service';
import { redisClient } from '../redis/client';
import { attachWorkerEvents } from './worker.events';

export const MaintenanceJobNames = {
  ASSESSMENT_REMINDERS: 'assessment-cycle-reminders',
  ASSESSMENT_STATUS_SYNC: 'assessment-cycle-status-sync',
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
        logger.warn({ jobId: job.id, name: job.name }, 'Unknown maintenance job ignored');
      },
      { connection: redisClient, concurrency: 1 },
    ),
    'maintenance',
  );
}
