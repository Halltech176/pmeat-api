import { SanitizeUtil } from '../../common/utils/app.utils';

type IdLike = string | { toString(): string };
type RoleLike = string | { name?: string } | { role?: { name?: string } };
type RelatedAssignmentLike = {
  assignee?: Record<string, unknown> | null;
  pm?: Record<string, unknown> | null;
};
type SuperviseeLike = Record<string, unknown> & {
  pmAssignments?: unknown;
};
type AffiliationMode = 'none' | 'counts' | 'details';
type SerializeUserOptions = {
  affiliations?: AffiliationMode;
  includeSupervisor?: boolean;
};

export interface SerializedUser {
  id: IdLike;
  roles: string[];
  [key: string]: unknown;
}

interface UserLike extends Record<string, unknown> {
  id: IdLike;
  roles?: unknown;
  pmAssignments?: unknown;
  assignedPmAssignments?: unknown;
  supervisees?: unknown;
}

const hiddenUserResponseFields = [
  'onboardedBy',
  'onboardedById',
  'onboardedByRole',
  'pmAssignments',
  'assignedPmAssignments',
  'supervisees',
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

function serializeRelatedUserSummary(user: Record<string, unknown> | null | undefined) {
  if (!user) return null;

  const roles = Array.isArray(user.roles) ? user.roles : [];
  const supervisor = user.supervisor as Record<string, unknown> | null | undefined;
  const pmAssignments = Array.isArray(user.pmAssignments) ? user.pmAssignments : [];
  const assignedUsers = dedupeUsers(
    pmAssignments
      .map((assignment) =>
        serializeRelatedUserSummary((assignment as RelatedAssignmentLike).assignee ?? null),
      )
      .filter(Boolean) as Array<Record<string, unknown>>,
  );
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    fullName: [user.firstName, user.lastName].filter(Boolean).join(' '),
    email: user.email,
    phoneNumber: user.phoneNumber ?? null,
    organizationName: user.organizationName ?? null,
    location: user.location ?? null,
    status: user.status,
    regionId: user.regionId ?? null,
    region: user.region ?? null,
    roles: roles.map((role) => roleNameFrom(role as RoleLike)),
    ...(supervisor
      ? {
          supervisor: {
            id: supervisor.id,
            firstName: supervisor.firstName,
            lastName: supervisor.lastName,
            email: supervisor.email,
            status: supervisor.status,
            roles: Array.isArray(supervisor.roles)
              ? supervisor.roles.map((role) => roleNameFrom(role as RoleLike))
              : [],
          },
        }
      : {}),
    ...(assignedUsers.length > 0 ? { assignedUsers } : {}),
  };
}

function dedupeUsers(users: Array<Record<string, unknown>>) {
  const byId = new Map<string, Record<string, unknown>>();
  for (const user of users) {
    const id = user.id;
    if (typeof id === 'string' && !byId.has(id)) byId.set(id, user);
  }
  return [...byId.values()];
}

function affiliationCounts(
  roles: string[],
  assignedUsers: Array<Record<string, unknown>>,
  assignedPms: Array<Record<string, unknown>>,
  supervisedPms: Array<Record<string, unknown>>,
) {
  const userRoles = new Set(roles);
  const countByRole = (users: Array<Record<string, unknown>>, roleName: string) =>
    users.filter((user) => Array.isArray(user.roles) && user.roles.includes(roleName)).length;

  if (userRoles.has('PM')) {
    return {
      total: assignedUsers.length,
      lcis: countByRole(assignedUsers, 'LCI'),
      bas: countByRole(assignedUsers, 'BA'),
    };
  }

  if (userRoles.has('SUPERVISOR')) {
    const supervisedStakeholders = dedupeUsers(
      supervisedPms.flatMap((pm) =>
        Array.isArray(pm.assignedUsers) ? (pm.assignedUsers as Array<Record<string, unknown>>) : [],
      ),
    );

    return {
      total: supervisedPms.length + supervisedStakeholders.length,
      pms: countByRole(supervisedPms, 'PM'),
      lcis: countByRole(supervisedStakeholders, 'LCI'),
      bas: countByRole(supervisedStakeholders, 'BA'),
    };
  }

  if (userRoles.has('LCI') || userRoles.has('BA')) {
    return {
      total: assignedPms.length,
      pms: countByRole(assignedPms, 'PM'),
    };
  }

  return {
    total: assignedUsers.length + assignedPms.length,
  };
}

function buildAffiliations(
  pmAssignments: unknown[],
  assignedPmAssignments: unknown[],
  supervisees: unknown[],
) {
  const assignedUsers = pmAssignments
    .map((assignment) =>
      serializeRelatedUserSummary((assignment as RelatedAssignmentLike).assignee ?? null),
    )
    .filter(Boolean) as Array<Record<string, unknown>>;
  const assignedPms = assignedPmAssignments
    .map((assignment) =>
      serializeRelatedUserSummary((assignment as RelatedAssignmentLike).pm ?? null),
    )
    .filter(Boolean) as Array<Record<string, unknown>>;
  const supervisedPms = supervisees
    .map((supervisee) => {
      const serialized = serializeRelatedUserSummary(supervisee as Record<string, unknown>);
      if (!serialized) return null;

      const assignedUsersForPm = Array.isArray((supervisee as SuperviseeLike).pmAssignments)
        ? ((supervisee as SuperviseeLike).pmAssignments as Array<RelatedAssignmentLike>)
            .map((assignment) => serializeRelatedUserSummary(assignment.assignee ?? null))
            .filter(Boolean)
        : [];

      return {
        ...serialized,
        assignedUsers: dedupeUsers(assignedUsersForPm as Array<Record<string, unknown>>),
      };
    })
    .filter(Boolean) as Array<Record<string, unknown>>;

  return {
    assignedUsers: dedupeUsers(assignedUsers),
    assignedPms: dedupeUsers(assignedPms),
    supervisedPms,
  };
}

export function serializeUser(user: unknown, options: SerializeUserOptions = {}): SerializedUser {
  const source = user as UserLike;
  const roles = Array.isArray(source.roles) ? source.roles : [];
  const pmAssignments = Array.isArray(source.pmAssignments) ? source.pmAssignments : [];
  const assignedPmAssignments = Array.isArray(source.assignedPmAssignments)
    ? source.assignedPmAssignments
    : [];
  const supervisees = Array.isArray(source.supervisees) ? source.supervisees : [];
  const serializedRoles = roles.map((role) => roleNameFrom(role as RoleLike));
  const sanitized = SanitizeUtil.removeSensitiveFieldsDeep(source, [
    ...SanitizeUtil.sensitiveFields,
    ...hiddenUserResponseFields,
  ]) as UserLike;

  const supervisor = sanitized.supervisor as Record<string, unknown> | null | undefined;
  const includeSupervisor = options.includeSupervisor ?? true;
  const base = {
    ...sanitized,
    roles: serializedRoles,
    ...(includeSupervisor
      ? {
          supervisor: supervisor
            ? {
                id: supervisor.id,
                firstName: supervisor.firstName,
                lastName: supervisor.lastName,
                email: supervisor.email,
                status: supervisor.status,
                roles: Array.isArray(supervisor.roles)
                  ? supervisor.roles.map((role) => roleNameFrom(role as RoleLike))
                  : [],
              }
            : null,
        }
      : {}),
  } as SerializedUser;

  if (!includeSupervisor) {
    delete (base as Record<string, unknown>).supervisor;
    delete (base as Record<string, unknown>).supervisorId;
  }

  const affiliationMode = options.affiliations ?? 'counts';
  if (affiliationMode === 'none') return base;

  const affiliations = buildAffiliations(pmAssignments, assignedPmAssignments, supervisees);
  const counts = affiliationCounts(
    serializedRoles,
    affiliations.assignedUsers,
    affiliations.assignedPms,
    affiliations.supervisedPms,
  );

  if (affiliationMode === 'details') {
    return {
      ...base,
      affiliationCounts: counts,
      affiliations,
    };
  }

  return {
    ...base,
    affiliationCounts: counts,
  };
}

export function serializeUserProfile(profile: unknown): SerializedUser {
  return serializeUser(profile, { affiliations: 'details' });
}
