import { logger } from '../common/logging/logger';
import { maintenanceQueue } from '../queues';
import { MaintenanceJobNames } from '../workers/maintenance.worker';

const ASSESSMENT_REMINDER_REPEAT_JOB_ID = 'daily-assessment-cycle-reminders';
const ASSESSMENT_STATUS_SYNC_REPEAT_JOB_ID = 'assessment-cycle-status-sync';
const OUTBOX_PROCESS_REPEAT_JOB_ID = 'transactional-outbox-process';
const DRAFT_CYCLE_REMINDER_REPEAT_JOB_ID = 'daily-draft-cycle-overdue-reminders';
const ASSESSMENT_CYCLE_TRASH_PURGE_REPEAT_JOB_ID = 'daily-assessment-cycle-trash-purge';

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
  await maintenanceQueue.add(
    MaintenanceJobNames.DRAFT_CYCLE_REMINDERS,
    {},
    {
      jobId: DRAFT_CYCLE_REMINDER_REPEAT_JOB_ID,
      repeat: {
        pattern: '0 9 * * *',
        tz: 'Africa/Lagos',
      },
    },
  );
  await maintenanceQueue.add(
    MaintenanceJobNames.ASSESSMENT_STATUS_SYNC,
    {},
    {
      jobId: ASSESSMENT_STATUS_SYNC_REPEAT_JOB_ID,
      repeat: {
        every: 5 * 60 * 1000,
      },
    },
  );
  await maintenanceQueue.add(
    MaintenanceJobNames.ASSESSMENT_CYCLE_TRASH_PURGE,
    {},
    {
      jobId: ASSESSMENT_CYCLE_TRASH_PURGE_REPEAT_JOB_ID,
      repeat: {
        pattern: '0 2 * * *',
        tz: 'Africa/Lagos',
      },
    },
  );
  await maintenanceQueue.add(
    MaintenanceJobNames.OUTBOX_PROCESS,
    {},
    {
      jobId: OUTBOX_PROCESS_REPEAT_JOB_ID,
      repeat: {
        every: 30 * 1000,
      },
    },
  );

  logger.info('Recurring maintenance jobs registered');
}
