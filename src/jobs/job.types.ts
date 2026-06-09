export const JobEvents = {
  USER_REGISTERED: 'USER_REGISTERED',
  USER_ONBOARDED: 'USER_ONBOARDED',
  USER_UPDATED: 'USER_UPDATED',
  INVITE_SENT: 'INVITE_SENT',
  INVITE_ACCEPTED: 'INVITE_ACCEPTED',
  USER_LOGGED_IN: 'USER_LOGGED_IN',
  USER_LOGGED_OUT: 'USER_LOGGED_OUT',
  PASSWORD_RESET_REQUESTED: 'PASSWORD_RESET_REQUESTED',
  PASSWORD_RESET_COMPLETED: 'PASSWORD_RESET_COMPLETED',
  ROLE_ASSIGNED: 'ROLE_ASSIGNED',
  USER_SUSPENDED: 'USER_SUSPENDED',
  USER_REACTIVATED: 'USER_REACTIVATED',
  USER_DELETED: 'USER_DELETED',
  ASSESSMENT_CYCLE_CREATED: 'ASSESSMENT_CYCLE_CREATED',
  ASSESSMENT_CYCLE_UPDATED: 'ASSESSMENT_CYCLE_UPDATED',
  ASSESSMENT_CYCLE_PUBLISHED: 'ASSESSMENT_CYCLE_PUBLISHED',
  ASSESSMENT_CYCLE_COMPLETED: 'ASSESSMENT_CYCLE_COMPLETED',
  ASSESSMENT_CYCLE_CANCELLED: 'ASSESSMENT_CYCLE_CANCELLED',
  ASSESSMENT_CYCLE_DELETED: 'ASSESSMENT_CYCLE_DELETED',
  ASSESSMENT_ATTEMPT_STARTED: 'ASSESSMENT_ATTEMPT_STARTED',
  ASSESSMENT_ATTEMPT_UPDATED: 'ASSESSMENT_ATTEMPT_UPDATED',
  ASSESSMENT_ATTEMPT_SUBMITTED: 'ASSESSMENT_ATTEMPT_SUBMITTED',
  ASSESSMENT_ATTEMPT_REVIEWED: 'ASSESSMENT_ATTEMPT_REVIEWED',
  TOKEN_REFRESHED: 'TOKEN_REFRESHED',
  AUDIT_LOG: 'AUDIT_LOG',
  SEND_EMAIL: 'SEND_EMAIL',
  SEND_NOTIFICATION: 'SEND_NOTIFICATION',
} as const;
export type JobEvent = (typeof JobEvents)[keyof typeof JobEvents];

export interface DomainEventData {
  actorId?: string;
  actorRole?: string;
  userId?: string;
  entityId?: string;
  email?: string;
  firstName?: string;
  token?: string;
  inviteUrl?: string;
  ipAddress?: string;
  userAgent?: string;
  oldValue?: unknown;
  newValue?: unknown;
  metadata?: Record<string, unknown>;
}

export interface EmailJobData {
  type:
    | 'welcome'
    | 'invite'
    | 'password_reset'
    | 'password_changed'
    | 'account_suspended'
    | 'account_reactivated'
    | 'assessment_assigned'
    | 'assessment_reminder'
    | 'assessment_started'
    | 'feedback_submitted'
    | 'feedback_reviewed';
  to: string;
  firstName: string;
  token?: string;
  resetUrl?: string;
  inviteUrl?: string;
  assessmentUrl?: string;
  cycleName?: string;
  startDate?: string;
  endDate?: string;
  assessmentKind?: string;
  roleLabel?: string;
  pmName?: string;
  reviewerName?: string;
  reviewStatus?: string;
}
export interface NotificationJobData {
  userId: string;
  actorId?: string | null;
  type: string;
  title: string;
  message: string;
  entityType?: string | null;
  entityId?: string | null;
  actionUrl?: string | null;
  metadata?: Record<string, unknown>;
}
export interface AuditJobData {
  actorId?: string;
  actorRole?: string;
  action: string;
  entityType: string;
  entityId?: string;
  oldValue?: unknown;
  newValue?: unknown;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
}
