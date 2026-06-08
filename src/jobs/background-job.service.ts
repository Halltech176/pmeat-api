import { AuditActions } from '../common/constants/audit.actions';
import { appConfig } from '../config';
import { logger } from '../common/logging/logger';
import { AuditJobData, DomainEventData, EmailJobData, JobEvent, JobEvents } from './job.types';

interface DomainSideEffects {
  audit?: AuditJobData;
  email?: EmailJobData;
  notification?: Record<string, unknown>;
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

function buildSideEffects(event: JobEvent, data: DomainEventData): DomainSideEffects {
  const entityId = userEntity(data);
  const assessmentCycleAudit = (action: string): DomainSideEffects => ({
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
    notification: {
      type: event,
      entityType: 'assessmentCycle',
      entityId,
      actorId: data.actorId,
      metadata: data.metadata,
    },
  });
  const assessmentAttemptAudit = (action: string): DomainSideEffects => ({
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
    notification: {
      type: event,
      entityType: 'assessmentAttempt',
      entityId,
      actorId: data.actorId,
      userId: data.userId,
      metadata: data.metadata,
    },
    email: data.metadata?.email as EmailJobData | undefined,
  });

  switch (event) {
    case JobEvents.AUDIT_LOG:
      return { audit: data as AuditJobData };

    case JobEvents.SEND_EMAIL:
      return { email: (data.metadata?.email ?? data) as EmailJobData };

    case JobEvents.SEND_NOTIFICATION:
      return { notification: data.metadata ?? { data } };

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
          ? { type: 'welcome', to: data.email, firstName: data.firstName ?? 'there' }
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
          ? { type: 'welcome', to: data.email, firstName: data.firstName ?? 'there' }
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
          ? { type: 'welcome', to: data.email, firstName: data.firstName ?? 'there' }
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
      return assessmentCycleAudit(AuditActions.ASSESSMENT_CYCLE_PUBLISHED);

    case JobEvents.ASSESSMENT_CYCLE_COMPLETED:
      return assessmentCycleAudit(AuditActions.ASSESSMENT_CYCLE_COMPLETED);

    case JobEvents.ASSESSMENT_CYCLE_CANCELLED:
      return assessmentCycleAudit(AuditActions.ASSESSMENT_CYCLE_CANCELLED);

    case JobEvents.ASSESSMENT_CYCLE_DELETED:
      return assessmentCycleAudit(AuditActions.ASSESSMENT_CYCLE_DELETED);

    case JobEvents.ASSESSMENT_ATTEMPT_STARTED:
      return assessmentAttemptAudit(AuditActions.ASSESSMENT_ATTEMPT_STARTED);

    case JobEvents.ASSESSMENT_ATTEMPT_UPDATED:
      return assessmentAttemptAudit(AuditActions.ASSESSMENT_ATTEMPT_UPDATED);

    case JobEvents.ASSESSMENT_ATTEMPT_SUBMITTED:
      return assessmentAttemptAudit(AuditActions.ASSESSMENT_ATTEMPT_SUBMITTED);

    case JobEvents.ASSESSMENT_ATTEMPT_REVIEWED:
      return assessmentAttemptAudit(AuditActions.ASSESSMENT_ATTEMPT_REVIEWED);

    default:
      return {};
  }
}

async function enqueueSideEffects(event: JobEvent, sideEffects: DomainSideEffects): Promise<void> {
  const { auditQueue, emailQueue, notificationQueue } = await import('../queues');

  if (sideEffects.audit) await auditQueue.add(event, sideEffects.audit);
  if (sideEffects.email) await emailQueue.add(event, sideEffects.email);
  if (sideEffects.notification) await notificationQueue.add(event, sideEffects.notification);
}

export class BackgroundJobService {
  static async dispatch(event: JobEvent, data: unknown): Promise<void> {
    await this.emit(event, data as DomainEventData);
  }

  static async emit(event: JobEvent, data: DomainEventData): Promise<void> {
    const sideEffects = buildSideEffects(event, data);
    if (appConfig.isTest) {
      recordedEvents.push({ event, data, sideEffects });
      return;
    }

    try {
      await enqueueSideEffects(event, sideEffects);
    } catch (err) {
      logger.error({ err, event }, 'Failed to dispatch domain event side effects');
    }
  }

  static recordedEvents(): RecordedEvent[] {
    return [...recordedEvents];
  }

  static clearRecordedEvents(): void {
    recordedEvents.length = 0;
  }
}
