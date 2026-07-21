import { RoleName, RoleNames, UserStatus } from '../../common/constants/app.constants';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../common/errors/http.errors';
import { DateUtil, TokenHashUtil } from '../../common/utils/app.utils';
import { jwtConfig } from '../../config';
import { RoleRepository } from '../roles/role.repository';
import { RegionService } from '../regions/region.service';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { JobEvents } from '../../jobs/job.types';
import { UserRepository } from './user.repository';
import { FileService } from '../files/file.service';
import {
  AssignPmDto,
  CreateUserDto,
  OnboardUserDto,
  OnboardUsersDto,
  ResendInviteDto,
  UpdateUserDto,
} from './user.dto';
import { UserAccessScope, UserPolicy } from './user.policy';
import { serializeUser } from './user.serializer';

const stakeholderRoles = new Set<string>([RoleNames.BA, RoleNames.LCI]);
type UserListResult = {
  data: ReturnType<typeof serializeUser>[];
  meta: Awaited<ReturnType<typeof UserRepository.findAll>>['meta'];
};
type UserRegionGroupResult = Awaited<ReturnType<typeof UserRepository.groupByRegion>>;

function scopedUserWhere(scope?: UserAccessScope) {
  const actorId = scope?.actorId;
  if (!actorId || UserPolicy.isAdmin(scope)) return {};

  if (UserPolicy.isSupervisor(scope)) {
    return {
      OR: [{ supervisorId: actorId }, { onboardedById: actorId }],
    };
  }

  if (UserPolicy.isPm(scope)) {
    return {
      OR: [{ onboardedById: actorId }, { assignedPmAssignments: { some: { pmId: actorId } } }],
    };
  }

  return {
    roles: { some: { role: { name: RoleNames.PM } } },
    pmAssignments: { some: { assigneeId: actorId } },
  };
}

function shouldIncludeSupervisor(_scope?: UserAccessScope) {
  return true;
}

async function assertActiveRegion(regionId: string): Promise<void> {
  const region = await RegionService.getRegionById(regionId);
  if (region.status !== 'active') throw NotFoundError('Region not found');
}

function serializePmAssignment(assignment: {
  id: string;
  pm: unknown;
  assignee: unknown;
  createdBy?: unknown;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: assignment.id,
    pm: serializeUser(assignment.pm),
    assignee: serializeUser(assignment.assignee),
    createdBy: assignment.createdBy ? serializeUser(assignment.createdBy) : null,
    createdAt: assignment.createdAt,
    updatedAt: assignment.updatedAt,
  };
}

async function assertPmAssignmentUsers(dto: AssignPmDto) {
  const [pm, assignee] = await Promise.all([
    UserRepository.findById(dto.pmId),
    UserRepository.findById(dto.assigneeId),
  ]);
  if (!pm) throw NotFoundError('PM not found');
  if (!assignee) throw NotFoundError('Assignee not found');
  UserPolicy.assertPmAssignmentUsers(dto, pm, assignee);
  return { pm, assignee };
}

function duplicateEmails(users: OnboardUserDto[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const user of users) {
    const email = user.email.toLowerCase();
    if (seen.has(email)) duplicates.add(email);
    seen.add(email);
  }
  return [...duplicates];
}

function inviteUrl(
  frontendUrl: string | undefined,
  token: string,
  email?: string,
): string | undefined {
  if (!frontendUrl) return undefined;
  const url = new URL(frontendUrl);
  url.searchParams.set('token', token);
  if (email) url.searchParams.set('email', email);
  return url.toString();
}

async function assertOnboardBatchValid(users: OnboardUserDto[]): Promise<void> {
  const duplicates = duplicateEmails(users);
  if (duplicates.length > 0) {
    throw BadRequestError('Duplicate emails in onboarding payload', { emails: duplicates });
  }

  const emails = users.map((user) => user.email);
  const existingUsers = await UserRepository.findByEmails(emails);
  if (existingUsers.length > 0) {
    throw ConflictError(
      users.length === 1 ? 'Email already registered' : 'One or more emails are already registered',
      {
        emails: existingUsers.map((user) => user.email),
      },
    );
  }

  const roleIds = [...new Set(users.map((user) => user.roleId))];
  const roleCount = await RoleRepository.countByIds(roleIds);
  if (roleCount !== roleIds.length) throw BadRequestError('One or more roles do not exist');
}

type OnboardingScope = {
  actorId: string;
  actorRole: string;
  actorRoles?: string[];
  actorRegionId?: string | null;
};

type UserMutationScope = {
  actorId?: string;
  actorRole?: string;
  actorRoles?: string[];
};

type RoleLike = { id: string; name: RoleName };

function roleNames(roles: RoleLike[]): RoleName[] {
  return roles.map((role) => role.name);
}

function invitationRoleLabel(roles: RoleLike[]): string {
  const assessableRoles = new Set<RoleName>([RoleNames.PM, RoleNames.BA, RoleNames.LCI]);
  const invitedRoles = roleNames(roles).filter((role) => assessableRoles.has(role));
  return invitedRoles.length > 0 ? invitedRoles.join(' / ') : roleNames(roles).join(' / ');
}

function hasOnboardRole(roles: RoleLike[], roleName: RoleName): boolean {
  return roles.some((role) => role.name === roleName);
}

function resolveOnboardingNames(
  dto: OnboardUserDto,
  roles: RoleLike[],
): { firstName: string; lastName: string } {
  const isLci = hasOnboardRole(roles, RoleNames.LCI);
  if (isLci && !dto.organizationName) {
    throw BadRequestError('organizationName is required when onboarding an LCI');
  }

  if (!isLci) {
    if (!dto.firstName) throw BadRequestError('firstName is required for this onboarding role');
    if (!dto.lastName) throw BadRequestError('lastName is required for this onboarding role');
    return { firstName: dto.firstName, lastName: dto.lastName };
  }

  return {
    firstName: dto.firstName ?? dto.organizationName!,
    lastName: dto.lastName ?? 'LCI',
  };
}

function isAdminActor(scope?: UserMutationScope): boolean {
  return Boolean(
    scope?.actorRole === RoleNames.ADMIN || scope?.actorRoles?.includes(RoleNames.ADMIN),
  );
}

async function assertAdminSelfMutationAllowed(
  targetUserId: string,
  scope: UserMutationScope | undefined,
  action: string,
): Promise<void> {
  if (!scope?.actorId || scope.actorId !== targetUserId || !isAdminActor(scope)) return;

  const actor = await UserRepository.findById(scope.actorId);
  if (actor && UserPolicy.hasRole(actor, RoleNames.ADMIN)) {
    throw ForbiddenError(`Admin users cannot ${action} themselves.`);
  }
}

function assertAdminInviteAllowed(roles: RoleLike[]): void {
  if (hasOnboardRole(roles, RoleNames.ADMIN)) {
    throw ForbiddenError('You are not allowed to perform this action.');
  }
}

function assertRoleSpecificOnboarding(
  dto: OnboardUserDto,
  roles: RoleLike[],
  scope: OnboardingScope,
): void {
  const names = new Set(roleNames(roles));
  const isAdmin =
    scope.actorRoles?.includes(RoleNames.ADMIN) || scope.actorRole === RoleNames.ADMIN;
  const isSupervisor =
    scope.actorRoles?.includes(RoleNames.SUPERVISOR) || scope.actorRole === RoleNames.SUPERVISOR;
  const isPm = scope.actorRoles?.includes(RoleNames.PM) || scope.actorRole === RoleNames.PM;

  if (isAdmin) return;

  if (isSupervisor) {
    if (names.has(RoleNames.ADMIN) || names.has(RoleNames.SUPERVISOR)) {
      throw ForbiddenError('Supervisors can only onboard PM, BA, or LCI users');
    }
    if (dto.regionId && scope.actorRegionId && dto.regionId !== scope.actorRegionId) {
      throw ForbiddenError('Supervisors can only onboard users in their region');
    }
    return;
  }

  if (isPm) {
    if (![...names].every((name) => stakeholderRoles.has(name))) {
      throw ForbiddenError('PMs can only invite BA or LCI stakeholders');
    }
    if (dto.regionId && scope.actorRegionId && dto.regionId !== scope.actorRegionId) {
      throw ForbiddenError('PMs can only invite stakeholders in their region');
    }
    return;
  }

  throw ForbiddenError('Onboarder role cannot onboard users');
}

function requiresRegionAssignment(roles: RoleLike[]): boolean {
  return !hasOnboardRole(roles, RoleNames.BA);
}

async function resolveOnboardRegionId(
  dto: OnboardUserDto,
  roles: RoleLike[],
  scope: OnboardingScope,
): Promise<string | undefined> {
  const isAdmin =
    scope.actorRole === RoleNames.ADMIN || scope.actorRoles?.includes(RoleNames.ADMIN);
  const actorScopedRegionId = !isAdmin ? (scope.actorRegionId ?? undefined) : undefined;
  const resolvedRegionId = dto.regionId ?? actorScopedRegionId;

  if (dto.regionId && actorScopedRegionId && dto.regionId !== actorScopedRegionId) {
    throw ForbiddenError('You can only onboard users in your region');
  }
  if (!resolvedRegionId) {
    if (requiresRegionAssignment(roles)) {
      throw BadRequestError('regionId is required for this onboarding role');
    }
    return undefined;
  }

  await assertActiveRegion(resolvedRegionId);
  return resolvedRegionId;
}

async function resolveOnboardSupervisorId(
  dto: OnboardUserDto,
  roles: RoleLike[],
  scope: OnboardingScope,
): Promise<string | undefined> {
  const names = new Set(roleNames(roles));
  if (!names.has(RoleNames.PM)) return dto.supervisorId;

  const isAdmin =
    scope.actorRoles?.includes(RoleNames.ADMIN) || scope.actorRole === RoleNames.ADMIN;
  const isSupervisor =
    scope.actorRoles?.includes(RoleNames.SUPERVISOR) || scope.actorRole === RoleNames.SUPERVISOR;
  const supervisorId = isSupervisor && !isAdmin ? scope.actorId : dto.supervisorId;
  if (!supervisorId) throw BadRequestError('supervisorId is required when onboarding a PM');

  const supervisor = await UserRepository.findById(supervisorId);
  if (!supervisor) throw NotFoundError('Supervisor not found');
  UserPolicy.assertCanAssignSupervisor({ id: 'new-pm', roles }, supervisor);

  return supervisorId;
}

async function resolveInitialLciAssignments(
  dto: OnboardUserDto,
  roles: RoleLike[],
  regionId?: string,
) {
  const isPmOnboard = hasOnboardRole(roles, RoleNames.PM);
  const lciIds = [...new Set(dto.lciIds ?? [])];

  if (!isPmOnboard) {
    if (lciIds.length > 0)
      throw BadRequestError('lciIds can only be provided when onboarding a PM');
    return [];
  }

  if (lciIds.length === 0) {
    throw BadRequestError('At least one LCI is required when onboarding a PM');
  }
  if (!regionId) {
    throw BadRequestError('regionId is required when onboarding a PM');
  }

  const lcis = await Promise.all(lciIds.map((id) => UserRepository.findById(id)));
  if (lcis.some((lci) => !lci)) throw NotFoundError('LCI not found');

  for (const lci of lcis) {
    if (!UserPolicy.hasRole(lci!, RoleNames.LCI)) {
      throw BadRequestError('lciIds must belong to LCI users');
    }
    if (lci!.regionId !== regionId) {
      throw BadRequestError('LCI users must belong to the PM region');
    }
  }

  return lcis.map((lci) => ({ id: lci!.id }));
}

async function resolveInitialBaAssignments(
  dto: OnboardUserDto,
  roles: RoleLike[],
  regionId?: string,
) {
  const isLciOnboard = hasOnboardRole(roles, RoleNames.LCI);
  const baIds = [...new Set(dto.baIds ?? [])];

  if (!isLciOnboard) {
    if (baIds.length > 0) {
      throw BadRequestError('baIds can only be provided when onboarding an LCI');
    }
    return [];
  }

  if (baIds.length === 0) {
    throw BadRequestError('At least one BA is required when onboarding an LCI');
  }

  const bas = await Promise.all(baIds.map((id) => UserRepository.findById(id)));
  if (bas.some((ba) => !ba)) throw NotFoundError('BA not found');

  for (const ba of bas) {
    if (!UserPolicy.hasRole(ba!, RoleNames.BA)) {
      throw BadRequestError('baIds must belong to BA users');
    }
    if (ba!.regionId && regionId && ba!.regionId !== regionId) {
      throw BadRequestError('BA users must belong to the LCI region');
    }
  }

  return bas.map((ba) => ({ id: ba!.id }));
}

type PreparedOnboarding = {
  dto: OnboardUserDto;
  roles: RoleLike[];
  regionId?: string;
  supervisorId?: string;
  initialLcis: Array<{ id: string }>;
  initialBas: Array<{ id: string }>;
  pmId?: string;
};

async function prepareOnboarding(
  dto: OnboardUserDto,
  scope: OnboardingScope,
): Promise<PreparedOnboarding> {
  const role = await RoleRepository.findById(dto.roleId);
  if (!role) {
    throw BadRequestError('One or more roles do not exist');
  }
  const roles = [role] as RoleLike[];
  assertAdminInviteAllowed(roles);
  assertRoleSpecificOnboarding(dto, roles, scope);
  resolveOnboardingNames(dto, roles);

  const regionId = await resolveOnboardRegionId(dto, roles, scope);
  const supervisorId = await resolveOnboardSupervisorId(dto, roles, scope);
  const initialLcis = await resolveInitialLciAssignments(dto, roles, regionId);
  const initialBas = await resolveInitialBaAssignments(dto, roles, regionId);
  const pmId = scope.actorRole === RoleNames.PM ? scope.actorId : dto.pmId;
  if (pmId && roles.some((role) => stakeholderRoles.has(role.name))) {
    const pm = await UserRepository.findById(pmId);
    if (!pm) throw NotFoundError('PM not found');
    UserPolicy.assertIsPm(pm);
    UserPolicy.assertCanManagePm(pm, {
      actorId: scope.actorId,
      actorRoles: scope.actorRoles ?? [scope.actorRole],
    });
  }

  return { dto, roles, regionId, supervisorId, initialLcis, initialBas, pmId };
}

async function createOnboardedUser(prepared: PreparedOnboarding, scope: OnboardingScope) {
  const { dto, roles, regionId, supervisorId, initialLcis, initialBas, pmId } = prepared;
  const token = TokenHashUtil.generate();
  const inviteTokenExpiresAt = DateUtil.addDuration(jwtConfig.inviteExpiresIn);
  const { frontendUrl, ...userDto } = dto;
  const identity = resolveOnboardingNames(dto, roles);
  const user = await UserRepository.create({
    ...userDto,
    ...identity,
    roles: [dto.roleId],
    status: UserStatus.PENDING,
    regionId,
    supervisorId,
    onboardedBy: scope.actorId,
    onboardedByRole: scope.actorRole,
  });
  await UserRepository.update(user.id, {
    inviteToken: token.hashed,
    inviteTokenExpiresAt,
  });

  if (pmId && roles.some((role) => stakeholderRoles.has(role.name))) {
    await UserRepository.createPmAssignment(pmId, user.id, scope.actorId);
  }
  for (const lci of initialLcis) {
    await UserRepository.createPmAssignment(user.id, lci.id, scope.actorId);
  }
  for (const ba of initialBas) {
    await UserRepository.createLciBaAssignment(user.id, ba.id, scope.actorId);
  }

  await BackgroundJobService.emit(JobEvents.INVITE_SENT, {
    actorId: scope.actorId,
    actorRole: scope.actorRole,
    userId: user.id,
    email: user.email,
    firstName: user.firstName,
    token: token.raw,
    inviteUrl: inviteUrl(frontendUrl, token.raw, user.email),
    metadata: {
      roleLabel: invitationRoleLabel(roles),
      expiryDate: inviteTokenExpiresAt.toISOString(),
    },
  });

  const onboarded = await UserRepository.findById(user.id);
  return serializeUser(onboarded ?? user);
}

export const UserService = {
  async createUser(dto: CreateUserDto, actorId?: string, actorRole?: string) {
    if (await UserRepository.findByEmail(dto.email))
      throw ConflictError('Email already registered');
    await assertActiveRegion(dto.regionId);
    if (dto.roles?.length) {
      const existingRoles = await Promise.all(dto.roles.map((id) => RoleRepository.findById(id)));
      if (existingRoles.some((role) => !role))
        throw BadRequestError('One or more roles do not exist');
    }
    const user = await UserRepository.create({
      ...dto,
      status: dto.status ?? UserStatus.ACTIVE,
      regionId: dto.regionId,
    });

    const userRoleName = dto.roles?.length
      ? (await RoleRepository.findById(dto.roles[0]))?.name
      : undefined;

    await BackgroundJobService.emit(JobEvents.USER_ONBOARDED, {
      actorId,
      actorRole,
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      newValue: { email: user.email },
      metadata: userRoleName ? { roleLabel: userRoleName } : undefined,
    });

    const created = await UserRepository.findById(user.id);
    return serializeUser(created ?? user);
  },

  async onboardUser(dto: OnboardUserDto, scope: OnboardingScope) {
    const users = await this.onboardUsers(dto, scope);
    return users[0];
  },

  async onboardUsers(input: OnboardUsersDto, scope: OnboardingScope) {
    UserPolicy.assertCanOnboard(scope.actorRole);
    const users = Array.isArray(input) ? input : [input];
    await assertOnboardBatchValid(users);
    const preparedUsers = [];
    for (const user of users) {
      preparedUsers.push(await prepareOnboarding(user, scope));
    }

    const createdUsers = [];
    for (const prepared of preparedUsers) {
      createdUsers.push(await createOnboardedUser(prepared, scope));
    }
    return createdUsers;
  },

  async resendInvite(id: string, dto: ResendInviteDto, scope: OnboardingScope) {
    UserPolicy.assertCanOnboard(scope.actorRole);
    const user = await UserRepository.findById(id);
    if (!user) throw NotFoundError('User not found');
    if (user.status !== UserStatus.PENDING) {
      throw BadRequestError('Invitation can only be resent to pending users');
    }
    assertAdminInviteAllowed(
      (user.roles ?? []).map((assignment) => ({
        id: assignment.role.id,
        name: assignment.role.name,
      })),
    );

    const token = TokenHashUtil.generate();
    const inviteTokenExpiresAt = DateUtil.addDuration(jwtConfig.inviteExpiresIn);
    const updated = await UserRepository.update(id, {
      inviteToken: token.hashed,
      inviteTokenExpiresAt,
    });
    if (!updated) throw NotFoundError('User not found');

    await BackgroundJobService.emit(JobEvents.INVITE_SENT, {
      actorId: scope.actorId,
      actorRole: scope.actorRole,
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      token: token.raw,
      inviteUrl: inviteUrl(dto.frontendUrl, token.raw, user.email),
      newValue: { resent: true },
      metadata: {
        roleLabel: invitationRoleLabel(
          (user.roles ?? []).map((assignment) => ({
            id: assignment.role.id,
            name: assignment.role.name,
          })),
        ),
        expiryDate: inviteTokenExpiresAt.toISOString(),
      },
    });

    return serializeUser(updated);
  },

  async getUserById(id: string, scope?: UserAccessScope) {
    const user = await UserRepository.findById(id);
    if (!user) throw NotFoundError('User not found');
    UserPolicy.assertCanReadUser(user, scope);

    return serializeUser(user);
  },

  async getMyProfile(userId: string) {
    const profile = await UserRepository.findProfileById(userId);
    if (!profile) throw NotFoundError('User not found');
    return profile;
  },

  async getUsers<T extends Record<string, unknown>>(
    params: T,
    scope?: UserAccessScope,
  ): Promise<T extends { groupBy: 'region' } ? UserRegionGroupResult : UserListResult> {
    const scopedParams = UserPolicy.scopeUserQuery(params, scope);
    if (params.groupBy === 'region') {
      return UserRepository.groupByRegion(scopedParams) as Promise<
        T extends { groupBy: 'region' } ? UserRegionGroupResult : UserListResult
      >;
    }

    const result = await UserRepository.findAllByWhere(scopedParams, scopedUserWhere(scope), {
      includeOnboardedBy: UserPolicy.includeOnboardedBy(scope),
    });
    return {
      ...result,
      data: result.data.map((user) =>
        serializeUser(user, {
          affiliations: 'details',
          includeSupervisor: shouldIncludeSupervisor(scope),
        }),
      ),
    } as T extends { groupBy: 'region' } ? UserRegionGroupResult : UserListResult;
  },

  async getStakeholders(params: Record<string, unknown>, scope?: UserAccessScope) {
    UserPolicy.assertCanReadStakeholders(scope);
    const actorId = scope?.actorId;
    if (!actorId) throw ForbiddenError('Cannot access stakeholder users');

    const result = await UserRepository.findStakeholders(params, {
      actorId,
      actorRoles: scope?.actorRoles ?? [],
    });

    return {
      ...result,
      data: result.data.map((user) => serializeUser(user)),
    };
  },

  async getAffiliations(userId: string, params: Record<string, unknown>, scope?: UserAccessScope) {
    const subject = await UserRepository.findById(userId);
    if (!subject) throw NotFoundError('User not found');
    UserPolicy.assertCanReadAffiliations(subject, scope);

    const supportedRoles = [
      RoleNames.SUPERVISOR,
      RoleNames.PM,
      RoleNames.BA,
      RoleNames.LCI,
    ] as const;
    const subjectRole = supportedRoles.find((role) => UserPolicy.hasRole(subject, role));
    if (!subjectRole) {
      throw BadRequestError('Affiliations are only available for SUPERVISOR, PM, BA, or LCI users');
    }

    const supervisorScopeId =
      !UserPolicy.isAdmin(scope) && UserPolicy.isSupervisor(scope) ? scope?.actorId : undefined;
    const links = await UserRepository.findAffiliationLinks(userId, subjectRole, supervisorScopeId);
    const relationshipByUserId = new Map(links.map((link) => [link.userId, link]));
    const userIds = links.map((link) => link.userId);
    const [result, summary] = await Promise.all([
      UserRepository.findAllByWhere(params, { id: { in: userIds }, deletedAt: null }),
      UserRepository.countAffiliationRoles(userIds),
    ]);

    return {
      data: {
        subject: serializeUser(subject, { affiliations: 'none' }),
        summary,
        affiliations: result.data.map((user) => ({
          ...serializeUser(user, { affiliations: 'none' }),
          relationship: relationshipByUserId.get(user.id),
        })),
      },
      meta: result.meta,
    };
  },

  async getScopedUsers(params: Record<string, unknown>, scope?: UserAccessScope) {
    return this.getUsers(params, scope);
  },

  async updateUser(id: string, dto: UpdateUserDto, scope?: UserMutationScope) {
    await assertAdminSelfMutationAllowed(id, scope, 'update');
    const { avatarFileId, ...rest } = dto;
    const resolvedUpdate = { ...rest } as Record<string, unknown>;

    if (avatarFileId) {
      const file = await FileService.getFileById(avatarFileId);
      if (file.category !== 'avatar') {
        throw BadRequestError('avatarFileId must belong to an avatar upload');
      }
      resolvedUpdate.avatar = file.url;
    }

    const user = await UserRepository.update(id, resolvedUpdate as never);
    if (!user) throw NotFoundError('User not found');

    await BackgroundJobService.emit(JobEvents.USER_UPDATED, {
      userId: id,
      newValue: resolvedUpdate,
    });

    return serializeUser(user);
  },

  async suspendUser(id: string, scope?: UserMutationScope) {
    await assertAdminSelfMutationAllowed(id, scope, 'deactivate');
    const user = await UserRepository.suspend(id);
    if (!user) throw NotFoundError('User not found');

    await BackgroundJobService.emit(JobEvents.USER_SUSPENDED, {
      actorId: scope?.actorId,
      userId: id,
      email: user.email,
      firstName: user.firstName,
    });

    return serializeUser(user);
  },

  async reactivateUser(id: string, scope?: UserMutationScope) {
    const user = await UserRepository.reactivate(id);
    if (!user) throw NotFoundError('User not found');

    await BackgroundJobService.emit(JobEvents.USER_REACTIVATED, {
      actorId: scope?.actorId,
      userId: id,
      email: user.email,
      firstName: user.firstName,
    });

    return serializeUser(user);
  },

  async softDeleteUser(id: string, scope?: UserMutationScope) {
    await assertAdminSelfMutationAllowed(id, scope, 'delete');
    const user = await UserRepository.softDelete(id);
    if (!user) throw NotFoundError('User not found');

    await BackgroundJobService.emit(JobEvents.USER_DELETED, {
      actorId: scope?.actorId,
      userId: id,
    });

    return serializeUser(user);
  },

  async assignRolesToUser(userId: string, roleIds: string[], scope?: UserMutationScope) {
    await assertAdminSelfMutationAllowed(userId, scope, 'change roles for');
    const existingRoles = await Promise.all(roleIds.map((id) => RoleRepository.findById(id)));
    if (existingRoles.some((role) => !role))
      throw BadRequestError('One or more roles do not exist');

    const user = await UserRepository.update(userId, {
      roles: roleIds,
    });
    if (!user) throw NotFoundError('User not found');

    await BackgroundJobService.emit(JobEvents.ROLE_ASSIGNED, {
      actorId: scope?.actorId,
      userId,
      newValue: { roleIds },
    });

    return serializeUser(user);
  },

  async assignSupervisorToUser(userId: string, supervisorId: string, scope?: UserMutationScope) {
    await assertAdminSelfMutationAllowed(userId, scope, 'change the supervisor for');
    if (userId === supervisorId) throw BadRequestError('A user cannot supervise themselves');

    const [user, supervisor] = await Promise.all([
      UserRepository.findById(userId),
      UserRepository.findById(supervisorId),
    ]);
    if (!user) throw NotFoundError('User not found');
    if (!supervisor) throw NotFoundError('Supervisor not found');
    UserPolicy.assertCanAssignSupervisor(user, supervisor);

    const updated = await UserRepository.update(userId, { supervisorId });
    if (!updated) throw NotFoundError('User not found');

    await BackgroundJobService.emit(JobEvents.USER_UPDATED, {
      actorId: scope?.actorId,
      userId,
      newValue: { supervisorId },
    });

    return serializeUser(updated);
  },

  async unassignSupervisorFromUser(userId: string, scope?: UserMutationScope) {
    await assertAdminSelfMutationAllowed(userId, scope, 'remove the supervisor for');
    const user = await UserRepository.findById(userId);
    if (!user) throw NotFoundError('User not found');
    if (UserPolicy.hasRole(user, RoleNames.PM)) {
      throw ConflictError(
        'A PM must always have a supervisor. Assign a replacement supervisor instead of removing the current supervisor.',
      );
    }

    const updated = await UserRepository.update(userId, { supervisorId: null });
    if (!updated) throw NotFoundError('User not found');

    await BackgroundJobService.emit(JobEvents.USER_UPDATED, {
      actorId: scope?.actorId,
      userId,
      newValue: { supervisorId: null },
    });

    return serializeUser(updated);
  },

  async assignUserToPm(dto: AssignPmDto, scope?: UserAccessScope) {
    const { pm } = await assertPmAssignmentUsers(dto);
    UserPolicy.assertCanManagePm(pm, scope);

    if (await UserRepository.findPmAssignment(dto.pmId, dto.assigneeId)) {
      throw ConflictError('User is already assigned to this PM');
    }

    const assignment = await UserRepository.createPmAssignment(
      dto.pmId,
      dto.assigneeId,
      scope?.actorId,
    );
    await BackgroundJobService.emit(JobEvents.USER_UPDATED, {
      actorId: scope?.actorId,
      userId: dto.assigneeId,
      newValue: { pmId: dto.pmId },
    });

    return serializePmAssignment(assignment);
  },

  async unassignUserFromPm(dto: AssignPmDto, scope?: UserAccessScope) {
    const { pm } = await assertPmAssignmentUsers(dto);
    UserPolicy.assertCanManagePm(pm, scope);

    const assignment = await UserRepository.deletePmAssignment(dto.pmId, dto.assigneeId);
    if (!assignment) throw NotFoundError('PM assignment not found');

    await BackgroundJobService.emit(JobEvents.USER_UPDATED, {
      actorId: scope?.actorId,
      userId: dto.assigneeId,
      newValue: { pmId: null },
    });

    return serializePmAssignment(assignment);
  },

  async getAssignedUsersForPm(pmId: string, scope?: UserAccessScope) {
    const pm = await UserRepository.findById(pmId);
    if (!pm) throw NotFoundError('PM not found');
    UserPolicy.assertIsPm(pm);
    UserPolicy.assertCanReadPmAssignments(pm, scope);

    const users = await UserRepository.findAssignedUsersForPm(pmId);
    return users.map((user) =>
      serializeUser(user, { includeSupervisor: shouldIncludeSupervisor(scope) }),
    );
  },

  async getPmsForAssignedUser(assigneeId: string, scope?: UserAccessScope) {
    const assignee = await UserRepository.findById(assigneeId);
    if (!assignee) throw NotFoundError('Assignee not found');
    UserPolicy.assertIsPmAssignee(assignee);

    const pms = await UserRepository.findPmsForAssignee(assigneeId);
    return UserPolicy.filterReadablePmsForAssignee(pms, scope).map((user) =>
      serializeUser(user, { includeSupervisor: shouldIncludeSupervisor(scope) }),
    );
  },
};
