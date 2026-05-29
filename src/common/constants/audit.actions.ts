export const AuditActions = {
  USER_REGISTERED: 'user.registered',
  USER_ONBOARDED: 'user.onboarded',
  USER_UPDATED: 'user.updated',
  INVITE_SENT: 'invite.sent',
  INVITE_ACCEPTED: 'invite.accepted',
  USER_LOGGED_IN: 'user.logged_in',
  USER_LOGGED_OUT: 'user.logged_out',
  PASSWORD_RESET_REQUESTED: 'password_reset.requested',
  PASSWORD_RESET_COMPLETED: 'password_reset.completed',
  ROLE_ASSIGNED: 'role.assigned',
  PERMISSION_CHANGED: 'permission.changed',
  USER_SUSPENDED: 'user.suspended',
  USER_REACTIVATED: 'user.reactivated',
  USER_DELETED: 'user.deleted',
  SENSITIVE_DATA_VIEWED: 'sensitive_data.viewed',
  TOKEN_REFRESHED: 'token.refreshed',
} as const;
export type AuditAction = (typeof AuditActions)[keyof typeof AuditActions];
