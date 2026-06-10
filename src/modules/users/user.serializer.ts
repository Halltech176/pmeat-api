import { SanitizeUtil } from '../../common/utils/app.utils';

type IdLike = string | { toString(): string };
type RoleLike = string | { name?: string } | { role?: { name?: string } };

export interface SerializedUser {
  id: IdLike;
  roles: string[];
  [key: string]: unknown;
}

interface UserLike extends Record<string, unknown> {
  id: IdLike;
  roles?: unknown;
}

const hiddenUserResponseFields = [
  'regionId',
  'region',
  'supervisor',
  'supervisorId',
  'onboardedBy',
  'onboardedById',
  'onboardedByRole',
  'failedLoginAttempts',
  'lockedUntil',
  'lastFailedLoginAt',
  'socialAuthProvider',
  'deletedAt',
  'inviteTokenExpiresAt',
  'resetPasswordTokenExpiresAt',
];

function roleNameFrom(role: RoleLike): string {
  if (typeof role === 'string') return role;
  if (typeof role === 'object' && 'name' in role && typeof role.name === 'string') return role.name;
  if (
    typeof role === 'object' &&
    'role' in role &&
    role.role &&
    typeof role.role.name === 'string'
  ) {
    return role.role.name;
  }
  return '';
}

export function serializeUser(user: unknown): SerializedUser {
  const source = user as UserLike;
  const roles = Array.isArray(source.roles) ? source.roles : [];
  const sanitized = SanitizeUtil.removeSensitiveFieldsDeep(source, [
    ...SanitizeUtil.sensitiveFields,
    ...hiddenUserResponseFields,
  ]) as UserLike;

  return {
    ...sanitized,
    roles: roles.map((role) => roleNameFrom(role as RoleLike)),
  };
}
