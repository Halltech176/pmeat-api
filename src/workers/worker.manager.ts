import { Worker } from 'bullmq';
import { logger } from '../common/logging/logger';

export const queueWorkerNames = ['email', 'audit', 'notification', 'maintenance'] as const;

export interface StartedQueueWorkers {
  emailWorker: Worker;
  auditWorker: Worker;
  notificationWorker: Worker;
  maintenanceWorker: Worker;
}

export async function startQueueWorkers(): Promise<StartedQueueWorkers> {
  const [
    { ensureRecurringJobs },
    { createEmailWorker },
    { createAuditWorker },
    { createNotificationWorker },
    { createMaintenanceWorker },
  ] = await Promise.all([
    import('../jobs/recurring-jobs'),
    import('./email.worker'),
    import('./audit.worker'),
    import('./notification.worker'),
    import('./maintenance.worker'),
  ]);

  await ensureRecurringJobs();

  const workers = {
    emailWorker: createEmailWorker(),
    auditWorker: createAuditWorker(),
    notificationWorker: createNotificationWorker(),
    maintenanceWorker: createMaintenanceWorker(),
  };

  logger.info({ workers: queueWorkerNames }, 'Queue workers started');
  return workers;
}

export async function stopQueueWorkers(workers?: StartedQueueWorkers): Promise<void> {
  if (!workers) return;

  await Promise.all([
    workers.emailWorker.close(),
    workers.auditWorker.close(),
    workers.notificationWorker.close(),
    workers.maintenanceWorker.close(),
  ]);
  logger.info({ workers: queueWorkerNames }, 'Queue workers stopped');
}
