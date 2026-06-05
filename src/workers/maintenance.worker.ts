import { Job, Worker } from 'bullmq';
import { logger } from '../common/logging/logger';
import { AssessmentCycleService } from '../modules/assessment-cycles/assessment-cycles.service';
import { redisClient } from '../redis/client';
import { attachWorkerEvents } from './worker.events';

export const MaintenanceJobNames = {
  ASSESSMENT_REMINDERS: 'assessment-cycle-reminders',
} as const;

type MaintenanceJobData = Record<string, never>;

export function createMaintenanceWorker(): Worker {
  return attachWorkerEvents(
    new Worker<MaintenanceJobData>(
      'maintenance',
      async (job: Job<MaintenanceJobData>) => {
        if (job.name !== MaintenanceJobNames.ASSESSMENT_REMINDERS) {
          logger.warn({ jobId: job.id, name: job.name }, 'Unknown maintenance job ignored');
          return;
        }

        const result = await AssessmentCycleService.sendPendingAssessmentReminders();
        logger.info({ jobId: job.id, ...result }, 'Assessment reminder job completed');
      },
      { connection: redisClient, concurrency: 1 },
    ),
    'maintenance',
  );
}
