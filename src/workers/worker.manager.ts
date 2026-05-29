import { Worker } from 'bullmq';
import { logger } from '../common/logging/logger';

export const queueWorkerNames = ['email', 'audit', 'notification'] as const;

export interface StartedQueueWorkers {
  emailWorker: Worker;
  auditWorker: Worker;
  notificationWorker: Worker;
}

export async function startQueueWorkers(): Promise<StartedQueueWorkers> {
  const [{ createEmailWorker }, { createAuditWorker }, { createNotificationWorker }] =
    await Promise.all([
      import('./email.worker'),
      import('./audit.worker'),
      import('./notification.worker'),
    ]);

  const workers = {
    emailWorker: createEmailWorker(),
    auditWorker: createAuditWorker(),
    notificationWorker: createNotificationWorker(),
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
  ]);
  logger.info({ workers: queueWorkerNames }, 'Queue workers stopped');
}
