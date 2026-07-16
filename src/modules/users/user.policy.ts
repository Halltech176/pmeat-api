import { RoleNames } from '../../common/constants/app.constants';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../common/errors/http.errors';
import { AssignPmDto } from './user.dto';

export type UserAccessScope = {
  actorId?: string;
  actorRoles?: string[];
};

type RoleLike = string | { name?: string } | { role?: { name?: string } };
type RelatedAssignmentLike = {
  assignee?: { id?: string | null } | null;
  pm?: {
    id?: string | null;
    supervisor?: { id?: string | null } | null;
  } | null;
};
type UserWithRoles = {
  id: string;
  roles?: unknown[];
  supervisorId?: string | null;
  onboardedById?: string | null;
  pmAssignments?: unknown[];
  assignedPmAssignments?: unknown[];
};

const supervisorAssignableRoles = new Set<string>([RoleNames.PM]);
const pmAssignableRoles = new Set<string>([RoleNames.BA, RoleNames.LCI]);

function roleNameFrom(role: RoleLike): string {
  if (typeof role === 'string') return role;
  if (typeof role === 'object' && 'name' in role && typeof role.name === 'string') {
    return role.name;
  }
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

export const UserPolicy = {
  hasRole(user: { roles?: unknown[] }, roleName: string): boolean {
    return (user.roles ?? []).some((role) => roleNameFrom(role as RoleLike) === roleName);
  },

  hasAnyRole(user: { roles?: unknown[] }, roleNames: Set<string>): boolean {
    return [...roleNames].some((roleName) => this.hasRole(user, roleName));
  },

  isAdmin(scope?: UserAccessScope): boolean {
    return Boolean(scope?.actorRoles?.includes(RoleNames.ADMIN));
  },

  isSupervisor(scope?: UserAccessScope): boolean {
    return Boolean(scope?.actorRoles?.includes(RoleNames.SUPERVISOR));
  },

  isPm(scope?: UserAccessScope): boolean {
    return Boolean(scope?.actorRoles?.includes(RoleNames.PM));
  },

  canOnboard(onboardedByRole: string): boolean {
    return [RoleNames.ADMIN, RoleNames.SUPERVISOR, RoleNames.PM].includes(onboardedByRole as never);
  },

  assertCanOnboard(onboardedByRole: string): void {
    if (!this.canOnboard(onboardedByRole)) {
      throw ForbiddenError('Onboarder role cannot onboard users');
    }
  },

  scopeUserQuery(
    params: Record<string, unknown>,
    _scope?: UserAccessScope,
  ): Record<string, unknown> {
    return params;
  },

  includeOnboardedBy(scope?: UserAccessScope): boolean {
    return this.isAdmin(scope);
  },

  canReadUser(user: UserWithRoles, scope?: UserAccessScope): boolean {
    if (this.isAdmin(scope)) return true;
    if (scope?.actorId === user.id) return true;
    const actorId = scope?.actorId;
    if (!actorId) return false;

    if (this.isSupervisor(scope)) {
      return user.supervisorId === actorId || user.onboardedById === actorId;
    }

    if (this.isPm(scope)) {
      return (
        user.onboardedById === actorId ||
        (user.assignedPmAssignments ?? []).some(
          (assignment) => (assignment as RelatedAssignmentLike).pm?.id === actorId,
        )
      );
    }

    return (user.pmAssignments ?? []).some(
      (assignment) => (assignment as RelatedAssignmentLike).assignee?.id === actorId,
    );
  },

  assertCanReadUser(user: UserWithRoles, scope?: UserAccessScope): void {
    if (!this.canReadUser(user, scope)) throw NotFoundError('User not found');
  },

  assertCanAssignSupervisor(user: UserWithRoles, supervisor: UserWithRoles): void {
    if (!this.hasRole(supervisor, RoleNames.SUPERVISOR)) {
      throw BadRequestError('supervisorId must belong to a SUPERVISOR user');
    }
    if (!this.hasAnyRole(user, supervisorAssignableRoles)) {
      throw BadRequestError('Only PM users can be assigned to a supervisor');
    }
  },

  assertPmAssignmentUsers(dto: AssignPmDto, pm: UserWithRoles, assignee: UserWithRoles): void {
    if (dto.pmId === dto.assigneeId) throw BadRequestError('A PM cannot be assigned to themselves');
    if (!this.hasRole(pm, RoleNames.PM)) throw BadRequestError('pmId must belong to a PM user');
    if (!this.hasAnyRole(assignee, pmAssignableRoles)) {
      throw BadRequestError('assigneeId must belong to a BA or LCI user');
    }
  },

  canManagePm(pm: { id: string; supervisorId?: string | null }, scope?: UserAccessScope): boolean {
    if (this.isAdmin(scope)) return true;
    const actorId = scope?.actorId;
    if (this.isPm(scope) && actorId === pm.id) return true;
    return this.isSupervisor(scope) && Boolean(actorId) && pm.supervisorId === actorId;
  },

  assertCanManagePm(
    pm: { id: string; supervisorId?: string | null },
    scope?: UserAccessScope,
  ): void {
    if (!this.canManagePm(pm, scope)) {
      throw ForbiddenError('Supervisors can only assign users to PMs they supervise');
    }
  },

  canReadPmAssignments(
    pm: { id: string; supervisorId?: string | null },
    scope?: UserAccessScope,
  ): boolean {
    if (this.canManagePm(pm, scope)) return true;
    return this.isPm(scope) && scope?.actorId === pm.id;
  },

  assertCanReadPmAssignments(
    pm: { id: string; supervisorId?: string | null },
    scope?: UserAccessScope,
  ): void {
    if (!this.canReadPmAssignments(pm, scope)) {
      throw ForbiddenError('Cannot access these PM assignments');
    }
  },

  canReadStakeholders(scope?: UserAccessScope): boolean {
    return this.isAdmin(scope) || this.isSupervisor(scope);
  },

  assertCanReadStakeholders(scope?: UserAccessScope): void {
    if (!this.canReadStakeholders(scope)) {
      throw ForbiddenError('Cannot access stakeholder users');
    }
  },

  canReadAffiliations(user: UserWithRoles, scope?: UserAccessScope): boolean {
    if (this.isAdmin(scope)) return true;
    if (!this.isSupervisor(scope) || !scope?.actorId) return false;
    if (user.id === scope.actorId) return true;
    if (user.supervisorId === scope.actorId || user.onboardedById === scope.actorId) return true;

    return (user.assignedPmAssignments ?? []).some(
      (assignment) => (assignment as RelatedAssignmentLike).pm?.supervisor?.id === scope.actorId,
    );
  },

  assertCanReadAffiliations(user: UserWithRoles, scope?: UserAccessScope): void {
    if (!this.canReadAffiliations(user, scope)) {
      throw ForbiddenError('Cannot access these user affiliations');
    }
  },

  assertIsPm(user: UserWithRoles, message = 'id must belong to a PM user'): void {
    if (!this.hasRole(user, RoleNames.PM)) throw BadRequestError(message);
  },

  assertIsPmAssignee(user: UserWithRoles, message = 'id must belong to a BA or LCI user'): void {
    if (!this.hasAnyRole(user, pmAssignableRoles)) throw BadRequestError(message);
  },

  filterReadablePmsForAssignee<T extends { id: string; supervisorId?: string | null }>(
    pms: T[],
    scope?: UserAccessScope,
  ): T[] {
    if (this.isAdmin(scope)) return pms;
    if (this.isSupervisor(scope)) {
      return pms.filter((pm) => scope?.actorId && pm.supervisorId === scope.actorId);
    }
    if (this.isPm(scope)) return pms.filter((pm) => pm.id === scope?.actorId);
    throw ForbiddenError('Cannot access these PM assignments');
  },
};
