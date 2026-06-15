import { OutboxEvent } from '@prisma/client';
import { EmailService } from '../email/email.service';
import { AuditLogService } from '../modules/audit-logs/audit-log.service';
import { NotificationService } from '../modules/notifications/notification.service';
import { AuditJobData, EmailJobData, NotificationJobData } from './job.types';

export async function deliverBackgroundSideEffects(event: OutboxEvent): Promise<void> {
  if (event.type === 'AUDIT_LOG_DELIVERY') {
    await AuditLogService.saveImmediate(event.payload as unknown as AuditJobData);
    return;
  }
  if (event.type === 'EMAIL_DELIVERY') {
    await EmailService.send(event.payload as unknown as EmailJobData);
    return;
  }
  if (event.type === 'NOTIFICATION_DELIVERY') {
    await NotificationService.saveImmediate(event.payload as unknown as NotificationJobData);
    return;
  }
  throw new Error(`Unsupported background side-effect event type: ${event.type}`);
}
