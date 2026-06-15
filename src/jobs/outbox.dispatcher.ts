import { OutboxEvent } from '@prisma/client';
import { deliverReportOutboxEvent } from '../modules/reports/report-delivery.handler';
import { deliverBackgroundSideEffects } from './background-side-effects.handler';

type OutboxHandler = (event: OutboxEvent) => Promise<void>;

const handlers: Record<string, OutboxHandler> = {
  AUDIT_LOG_DELIVERY: deliverBackgroundSideEffects,
  EMAIL_DELIVERY: deliverBackgroundSideEffects,
  NOTIFICATION_DELIVERY: deliverBackgroundSideEffects,
  REPORT_READY_EMAIL: deliverReportOutboxEvent,
  REPORT_READY_NOTIFICATION: deliverReportOutboxEvent,
  REPORT_SUPERVISOR_CONFIRMATION: deliverReportOutboxEvent,
};

export async function dispatchOutboxEvent(event: OutboxEvent): Promise<void> {
  const handler = handlers[event.type];
  if (!handler) throw new Error(`No outbox handler is registered for ${event.type}.`);
  await handler(event);
}
