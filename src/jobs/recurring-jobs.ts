import { logger } from '../common/logging/logger';
import { maintenanceQueue } from '../queues';
import { MaintenanceJobNames } from '../workers/maintenance.worker';

const ASSESSMENT_REMINDER_REPEAT_JOB_ID = 'daily-assessment-cycle-reminders';

export async function ensureRecurringJobs(): Promise<void> {
  await maintenanceQueue.add(
    MaintenanceJobNames.ASSESSMENT_REMINDERS,
    {},
    {
      jobId: ASSESSMENT_REMINDER_REPEAT_JOB_ID,
      repeat: {
        pattern: '0 8 * * *',
        tz: 'Africa/Lagos',
      },
    },
  );

  logger.info('Recurring maintenance jobs registered');
}
