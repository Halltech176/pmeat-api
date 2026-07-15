import { AuditActions } from '../common/constants/audit.actions';
import { appConfig } from '../config';
import { logger } from '../common/logging/logger';
import { OutboxRepository } from '../modules/outbox/outbox.repository';
import {
  AuditJobData,
  DomainEventData,
  EmailJobData,
  JobEvent,
  JobEvents,
  NotificationJobData,
} from './job.types';

interface DomainSideEffects {
  audit?: AuditJobData;
  email?: EmailJobData;
  notification?: NotificationJobData;
}

interface RecordedEvent {
  event: JobEvent;
  data: unknown;
  sideEffects: DomainSideEffects;
}

const recordedEvents: RecordedEvent[] = [];

function userEntity(data: DomainEventData): string | undefined {
  return data.entityId ?? data.userId ?? data.actorId;
}

function notificationFor(
  data: DomainEventData,
  input: Omit<NotificationJobData, 'userId'>,
): NotificationJobData | undefined {
  const userId = data.userId ?? data.actorId;
  if (!userId) return undefined;
  return { userId, actorId: data.actorId, ...input };
}

function valueRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function namedEntity(data: DomainEventData, fallback: string): string {
  const next = valueRecord(data.newValue);
  const previous = valueRecord(data.oldValue);
  const name = next.name ?? previous.name;
  return typeof name === 'string' && name.trim() ? name : fallback;
}

function cycleStatus(data: DomainEventData): string | undefined {
  const status = valueRecord(data.newValue).status ?? valueRecord(data.oldValue).status;
  return typeof status === 'string' ? status.toLowerCase().replace(/_/g, ' ') : undefined;
}

function cycleNotificationCopy(event: JobEvent, data: DomainEventData) {
  const cycleName = namedEntity(data, 'This assessment cycle');
  const status = cycleStatus(data);
  switch (event) {
    case JobEvents.ASSESSMENT_CYCLE_CREATED:
      return {
        title: 'Assessment cycle draft created',
        message: `${cycleName} was created as a draft. Complete the setup and publish it when participants should be notified.`,
      };
    case JobEvents.ASSESSMENT_CYCLE_UPDATED:
      return {
        title: 'Assessment cycle updated',
        message: status
          ? `${cycleName} was updated and is currently ${status}. Review the cycle details before the next step.`
          : `${cycleName} was updated. Review the cycle details before the next step.`,
      };
    case JobEvents.ASSESSMENT_CYCLE_PUBLISHED:
      return {
        title: 'Assessment cycle published',
        message:
          status === 'active'
            ? `${cycleName} is active. Eligible PMs, LCIs, and BAs are being notified to start their assessments.`
            : `${cycleName} was published and is ${status ?? 'scheduled'}. Eligible participants will be notified when it becomes active.`,
      };
    case JobEvents.ASSESSMENT_CYCLE_ACTIVATED:
      return {
        title: 'Assessment cycle activated',
        message: `${cycleName} is now active. Eligible participants are being notified to begin their assessments.`,
      };
    case JobEvents.ASSESSMENT_CYCLE_WITHDRAWN:
      return {
        title: 'Assessment cycle moved to draft',
        message: `${cycleName} was withdrawn and moved back to draft. Participant assessment data for this publication has been cleared.`,
      };
    case JobEvents.ASSESSMENT_CYCLE_COMPLETED:
      return {
        title: 'Assessment cycle completed',
        message: `${cycleName} is completed. Results, aggregation, and reporting are ready for permitted users.`,
      };
    case JobEvents.ASSESSMENT_CYCLE_CANCELLED:
      return {
        title: 'Assessment cycle cancelled',
        message: `${cycleName} was cancelled. Participants should no longer submit responses for this cycle.`,
      };
    case JobEvents.ASSESSMENT_CYCLE_DELETED:
      return {
        title: 'Assessment cycle deleted',
        message: `${cycleName} was deleted while still in draft, so participants were not notified.`,
      };
    default:
      return {
        title: 'Assessment cycle updated',
        message: `${cycleName} changed. Review the cycle details for the next action.`,
      };
  }
}

function attemptNotificationCopy(event: JobEvent, data: DomainEventData) {
  const metadata = data.metadata ?? {};
  const email = metadata.email as EmailJobData | undefined;
  const cycleName = email?.cycleName ?? 'this assessment cycle';
  const pmName = email?.pmName ?? 'the PM';
  switch (event) {
    case JobEvents.ASSESSMENT_ATTEMPT_STARTED:
      return {
        title: 'Assessment attempt started',
        message: `${cycleName} has been started for ${pmName}. The attempt can continue until it is submitted.`,
      };
    case JobEvents.ASSESSMENT_ATTEMPT_UPDATED:
      return {
        title: 'Assessment response saved',
        message: `A response was saved for ${cycleName}. The respondent must answer any required AI follow-up before moving to the next question.`,
      };
    case JobEvents.ASSESSMENT_ATTEMPT_SUBMITTED:
      return {
        title: 'Assessment submitted',
        message: `${cycleName} was submitted for ${pmName}. Supervisor commentary can now be added while the cycle is still active.`,
      };
    default:
      return {
        title: 'Assessment activity updated',
        message: `${cycleName} changed for ${pmName}. Review the assessment details for the next action.`,
      };
  }
}

function buildSideEffects(event: JobEvent, data: DomainEventData): DomainSideEffects {
  const entityId = userEntity(data);
  const assessmentCycleAudit = (action: string, notify = false): DomainSideEffects => {
    const copy = notify ? cycleNotificationCopy(event, data) : null;
    return {
      audit: {
        actorId: data.actorId,
        actorRole: data.actorRole,
        action,
        entityType: 'assessmentCycle',
        entityId,
        oldValue: data.oldValue,
        newValue: data.newValue,
        metadata: data.metadata,
      },
      notification: copy
        ? notificationFor(data, {
            type: event,
            title: copy.title,
            message: copy.message,
            entityType: 'assessmentCycle',
            entityId,
            metadata: data.metadata,
          })
        : undefined,
    };
  };
  const assessmentAttemptAudit = (action: string): DomainSideEffects => {
    const copy = attemptNotificationCopy(event, data);
    return {
      audit: {
        actorId: data.actorId,
        actorRole: data.actorRole,
        action,
        entityType: 'assessmentAttempt',
        entityId,
        oldValue: data.oldValue,
        newValue: data.newValue,
        metadata: data.metadata,
      },
      notification: notificationFor(data, {
        type: event,
        title: copy.title,
        message: copy.message,
        entityType: 'assessmentAttempt',
        entityId,
        actionUrl: (data.metadata?.email as EmailJobData | undefined)?.assessmentUrl,
        metadata: data.metadata,
      }),
      email: data.metadata?.email as EmailJobData | undefined,
    };
  };

  switch (event) {
    case JobEvents.AUDIT_LOG:
      return { audit: data as AuditJobData };

    case JobEvents.SEND_EMAIL:
      return { email: (data.metadata?.email ?? data) as EmailJobData };

    case JobEvents.SEND_NOTIFICATION:
      return { notification: data.metadata as unknown as NotificationJobData };

    case JobEvents.USER_REGISTERED:
      return {
        audit: {
          actorId: entityId,
          action: AuditActions.USER_REGISTERED,
          entityType: 'User',
          entityId,
          ipAddress: data.ipAddress,
          userAgent: data.userAgent,
        },
        email: data.email
          ? {
              type: 'welcome',
              to: data.email,
              firstName: data.firstName ?? 'there',
              dashboardUrl: data.frontendUrl,
              roleLabel:
                typeof data.metadata?.roleLabel === 'string' ? data.metadata.roleLabel : undefined,
            }
          : undefined,
      };

    case JobEvents.USER_ONBOARDED:
      return {
        audit: {
          actorId: data.actorId,
          actorRole: data.actorRole,
          action: AuditActions.USER_ONBOARDED,
          entityType: 'User',
          entityId,
          newValue: data.newValue,
        },
        email: data.email
          ? {
              type: 'welcome',
              to: data.email,
              firstName: data.firstName ?? 'there',
              roleLabel:
                typeof data.metadata?.roleLabel === 'string' ? data.metadata.roleLabel : undefined,
            }
          : undefined,
      };

    case JobEvents.USER_UPDATED:
      return {
        audit: {
          actorId: data.actorId,
          actorRole: data.actorRole,
          action: AuditActions.USER_UPDATED,
          entityType: 'User',
          entityId,
          oldValue: data.oldValue,
          newValue: data.newValue,
        },
      };

    case JobEvents.INVITE_SENT:
      return {
        audit: {
          actorId: data.actorId,
          actorRole: data.actorRole,
          action: AuditActions.INVITE_SENT,
          entityType: 'User',
          entityId,
        },
        email: data.email
          ? {
              type: 'invite',
              to: data.email,
              firstName: data.firstName ?? 'there',
              token: data.token,
              inviteUrl: data.inviteUrl,
              frontendUrl: data.frontendUrl,
              roleLabel:
                typeof data.metadata?.roleLabel === 'string' ? data.metadata.roleLabel : undefined,
              expiryDate:
                typeof data.metadata?.expiryDate === 'string'
                  ? data.metadata.expiryDate
                  : undefined,
            }
          : undefined,
      };

    case JobEvents.INVITE_ACCEPTED:
      return {
        audit: {
          actorId: entityId,
          action: AuditActions.INVITE_ACCEPTED,
          entityType: 'User',
          entityId,
        },
        email: data.email
          ? {
              type: 'welcome',
              to: data.email,
              firstName: data.firstName ?? 'there',
              roleLabel:
                typeof data.metadata?.roleLabel === 'string' ? data.metadata.roleLabel : undefined,
            }
          : undefined,
      };

    case JobEvents.USER_LOGGED_IN:
      return {
        audit: {
          actorId: entityId,
          action: AuditActions.USER_LOGGED_IN,
          entityType: 'User',
          entityId,
          ipAddress: data.ipAddress,
          userAgent: data.userAgent,
        },
      };

    case JobEvents.USER_LOGGED_OUT:
      return {
        audit: {
          actorId: entityId,
          action: AuditActions.USER_LOGGED_OUT,
          entityType: 'User',
          entityId,
        },
      };

    case JobEvents.TOKEN_REFRESHED:
      return {
        audit: {
          actorId: entityId,
          action: AuditActions.TOKEN_REFRESHED,
          entityType: 'User',
          entityId,
        },
      };

    case JobEvents.PASSWORD_RESET_REQUESTED:
      return {
        audit: {
          actorId: entityId,
          action: AuditActions.PASSWORD_RESET_REQUESTED,
          entityType: 'User',
          entityId,
        },
        email: data.email
          ? {
              type: 'password_reset',
              to: data.email,
              firstName: data.firstName ?? 'there',
              token: data.token,
              frontendUrl: data.frontendUrl,
            }
          : undefined,
      };

    case JobEvents.PASSWORD_RESET_COMPLETED:
      return {
        audit: {
          actorId: entityId,
          action: AuditActions.PASSWORD_RESET_COMPLETED,
          entityType: 'User',
          entityId,
        },
        email: data.email
          ? { type: 'password_changed', to: data.email, firstName: data.firstName ?? 'there' }
          : undefined,
      };

    case JobEvents.ROLE_ASSIGNED:
      return {
        audit: {
          actorId: data.actorId,
          action: AuditActions.ROLE_ASSIGNED,
          entityType: 'User',
          entityId,
          newValue: data.newValue,
        },
      };

    case JobEvents.USER_SUSPENDED:
      return {
        audit: {
          actorId: data.actorId,
          action: AuditActions.USER_SUSPENDED,
          entityType: 'User',
          entityId,
        },
        email: data.email
          ? { type: 'account_suspended', to: data.email, firstName: data.firstName ?? 'there' }
          : undefined,
      };

    case JobEvents.USER_REACTIVATED:
      return {
        audit: {
          actorId: data.actorId,
          action: AuditActions.USER_REACTIVATED,
          entityType: 'User',
          entityId,
        },
        email: data.email
          ? { type: 'account_reactivated', to: data.email, firstName: data.firstName ?? 'there' }
          : undefined,
      };

    case JobEvents.USER_DELETED:
      return {
        audit: {
          actorId: data.actorId,
          action: AuditActions.USER_DELETED,
          entityType: 'User',
          entityId,
        },
      };

    case JobEvents.ASSESSMENT_CYCLE_CREATED:
      return assessmentCycleAudit(AuditActions.ASSESSMENT_CYCLE_CREATED);

    case JobEvents.ASSESSMENT_CYCLE_UPDATED:
      return assessmentCycleAudit(AuditActions.ASSESSMENT_CYCLE_UPDATED);

    case JobEvents.ASSESSMENT_CYCLE_PUBLISHED:
      return assessmentCycleAudit(AuditActions.ASSESSMENT_CYCLE_PUBLISHED, true);

    case JobEvents.ASSESSMENT_CYCLE_ACTIVATED:
      return assessmentCycleAudit(AuditActions.ASSESSMENT_CYCLE_ACTIVATED, true);

    case JobEvents.ASSESSMENT_CYCLE_WITHDRAWN:
      return assessmentCycleAudit(AuditActions.ASSESSMENT_CYCLE_WITHDRAWN, true);

    case JobEvents.ASSESSMENT_CYCLE_COMPLETED:
      return assessmentCycleAudit(AuditActions.ASSESSMENT_CYCLE_COMPLETED);

    case JobEvents.ASSESSMENT_CYCLE_CANCELLED:
      return assessmentCycleAudit(AuditActions.ASSESSMENT_CYCLE_CANCELLED, true);

    case JobEvents.ASSESSMENT_CYCLE_DELETED:
      return assessmentCycleAudit(AuditActions.ASSESSMENT_CYCLE_DELETED);

    case JobEvents.ASSESSMENT_CYCLE_RESTORED:
      return assessmentCycleAudit(AuditActions.ASSESSMENT_CYCLE_RESTORED);

    case JobEvents.ASSESSMENT_CYCLE_PERMANENTLY_DELETED:
      return assessmentCycleAudit(AuditActions.ASSESSMENT_CYCLE_PERMANENTLY_DELETED);

    case JobEvents.ASSESSMENT_CYCLE_EXPIRED_FROM_TRASH:
      return assessmentCycleAudit(AuditActions.ASSESSMENT_CYCLE_EXPIRED_FROM_TRASH);

    case JobEvents.ASSESSMENT_ATTEMPT_STARTED:
      return assessmentAttemptAudit(AuditActions.ASSESSMENT_ATTEMPT_STARTED);

    case JobEvents.ASSESSMENT_ATTEMPT_UPDATED:
      return assessmentAttemptAudit(AuditActions.ASSESSMENT_ATTEMPT_UPDATED);

    case JobEvents.ASSESSMENT_ATTEMPT_SUBMITTED:
      return assessmentAttemptAudit(AuditActions.ASSESSMENT_ATTEMPT_SUBMITTED);

    default:
      return {};
  }
}

function uuidOrNull(value: string | undefined): string | null {
  return value &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? value
    : null;
}

export class BackgroundJobService {
  static async dispatch(event: JobEvent, data: unknown): Promise<void> {
    await this.emit(event, data as DomainEventData);
  }

  static async emit(event: JobEvent, data: DomainEventData): Promise<void> {
    const sideEffects = buildSideEffects(event, data);
    if (appConfig.isTest) {
      logger.debug(
        {
          event: 'background_side_effects_recorded_for_test',
          jobEvent: event,
          hasAudit: Boolean(sideEffects.audit),
          hasEmail: Boolean(sideEffects.email),
          hasNotification: Boolean(sideEffects.notification),
          emailType: sideEffects.email?.type,
          emailTo: sideEffects.email?.to,
          notificationType: sideEffects.notification?.type,
          notificationUserId: sideEffects.notification?.userId,
        },
        'Recorded background side effects in test mode',
      );
      recordedEvents.push({ event, data, sideEffects });
      return;
    }

    const aggregateId = uuidOrNull(userEntity(data));
    const events = [
      sideEffects.audit
        ? {
            type: 'AUDIT_LOG_DELIVERY',
            aggregateType: event,
            aggregateId,
            payload: sideEffects.audit as never,
          }
        : null,
      sideEffects.email
        ? {
            type: 'EMAIL_DELIVERY',
            aggregateType: event,
            aggregateId,
            payload: sideEffects.email as never,
          }
        : null,
      sideEffects.notification
        ? {
            type: 'NOTIFICATION_DELIVERY',
            aggregateType: event,
            aggregateId,
            payload: sideEffects.notification as never,
          }
        : null,
    ].filter((item): item is NonNullable<typeof item> => Boolean(item));
    if (!events.length) return;
    await OutboxRepository.enqueueMany(events);
    logger.info(
      {
        event: 'background_side_effects_persisted',
        jobEvent: event,
        hasAudit: Boolean(sideEffects.audit),
        hasEmail: Boolean(sideEffects.email),
        hasNotification: Boolean(sideEffects.notification),
      },
      'Background side effects persisted to transactional outbox',
    );
  }

  static recordedEvents(): RecordedEvent[] {
    return [...recordedEvents];
  }

  static clearRecordedEvents(): void {
    recordedEvents.length = 0;
  }
}
