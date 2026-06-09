export const RoleNames = {
  ADMIN: 'ADMIN',
  SUPERVISOR: 'SUPERVISOR',
  PM: 'PM',
  BA: 'BA',
  LCI: 'LCI',
} as const;
export type RoleName = (typeof RoleNames)[keyof typeof RoleNames];
export const UserStatus = {
  ACTIVE: 'active',
  PENDING: 'pending',
  INACTIVE: 'inactive',
  SUSPENDED: 'suspended',
  DELETED: 'deleted',
} as const;
export type UserStatusType = (typeof UserStatus)[keyof typeof UserStatus];
export const TokenType = {
  ACCESS: 'access',
  REFRESH: 'refresh',
  RESET: 'reset',
  INVITE: 'invite',
} as const;
export const IdempotencyStatus = {
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
} as const;
export type IdempotencyStatusType = (typeof IdempotencyStatus)[keyof typeof IdempotencyStatus];
