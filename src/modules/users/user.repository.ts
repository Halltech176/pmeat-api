import { Prisma } from '@prisma/client';
import { RoleNames } from '../../common/constants/app.constants';
import { BadRequestError } from '../../common/errors/http.errors';
import { PasswordUtil } from '../../common/utils/app.utils';
import { toPrismaOrderBy, toPrismaWhere } from '../../common/repositories/base.repository';
import { QueryBuilder } from '../../common/query/query.builder';
import { prisma } from '../../database/prisma';
import {
  CreateUserDto,
  UserAllowedFilters,
  UserAllowedSortFields,
  UserQueryFieldPathMap,
  UserQueryListRelationFields,
  UserSearchableFields,
  UserSelectableFields,
} from './user.dto';

const relatedUserSummarySelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  phoneNumber: true,
  organizationName: true,
  location: true,
  status: true,
  regionId: true,
  roles: { include: { role: true } },
  region: {
    select: {
      id: true,
      name: true,
      code: true,
      status: true,
    },
  },
} satisfies Prisma.UserSelect;

const nestedSupervisorSummarySelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  status: true,
  roles: { include: { role: true } },
} satisfies Prisma.UserSelect;

const relatedPmSummarySelect = {
  ...relatedUserSummarySelect,
  supervisor: {
    select: nestedSupervisorSummarySelect,
  },
  pmAssignments: {
    include: {
      assignee: {
        select: relatedUserSummarySelect,
      },
    },
    orderBy: {
      createdAt: 'desc' as const,
    },
  },
} satisfies Prisma.UserSelect;

const affiliationInclude = {
  pmAssignments: {
    include: {
      assignee: {
        select: relatedUserSummarySelect,
      },
    },
    orderBy: {
      createdAt: 'desc' as const,
    },
  },
  assignedPmAssignments: {
    include: {
      pm: {
        select: relatedPmSummarySelect,
      },
    },
    orderBy: {
      createdAt: 'desc' as const,
    },
  },
  supervisees: {
    where: {
      deletedAt: null,
    },
    include: {
      roles: { include: { role: true } },
      region: true,
      pmAssignments: {
        include: {
          assignee: {
            select: relatedUserSummarySelect,
          },
        },
        orderBy: {
          createdAt: 'desc' as const,
        },
      },
    },
    orderBy: {
      createdAt: 'desc' as const,
    },
  },
} satisfies Prisma.UserInclude;

const publicUserInclude = {
  roles: { include: { role: true } },
  region: true,
  supervisor: { include: { roles: { include: { role: true } } } },
  ...affiliationInclude,
} satisfies Prisma.UserInclude;

const adminUserListInclude = {
  ...publicUserInclude,
  onboardedBy: { include: { roles: { include: { role: true } } } },
} satisfies Prisma.UserInclude;

const userProfileInclude = {
  region: true,
  supervisor: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      status: true,
    },
  },
  roles: { include: { role: true } },
  ...affiliationInclude,
} satisfies Prisma.UserInclude;

const pmAssignmentInclude = {
  pm: { include: publicUserInclude },
  assignee: { include: publicUserInclude },
  createdBy: { include: publicUserInclude },
} satisfies Prisma.PmAssignmentInclude;

type FindAllOptions = {
  includeOnboardedBy?: boolean;
};

type StakeholderScope = {
  actorId: string;
  actorRoles: string[];
};

export type UserAffiliationRelationship =
  | 'SUPERVISED_PM'
  | 'PM_STAKEHOLDER'
  | 'ASSIGNED_PM'
  | 'SHARED_PM'
  | 'LCI_BA';

export type UserAffiliationLink = {
  userId: string;
  type: UserAffiliationRelationship;
  viaPmIds: string[];
};

const stakeholderRoleNames = [RoleNames.BA, RoleNames.LCI] as const;

const stakeholderAllowedFilters = [
  'status',
  'assigned',
  'pmId',
  'regionId',
  'email',
  'createdAt',
  'roles.name',
] as const;

const stakeholderAllowedSortFields = [
  'createdAt',
  'firstName',
  'lastName',
  'email',
  'status',
  'regionName',
  'regionCode',
] as const;

const stakeholderSearchableFields = [
  'firstName',
  'lastName',
  'email',
  'phoneNumber',
  'organizationName',
  'location',
  'regionId.name',
  'regionId.code',
  'regionName',
  'regionCode',
] as const;

function buildUserQuery(params: Record<string, unknown>) {
  const query = QueryBuilder.build(params, {
    allowedFilterFields: [...UserAllowedFilters],
    allowedSortFields: [...UserAllowedSortFields],
    searchableFields: [...UserSearchableFields],
    allowedSelectFields: [...UserSelectableFields],
    sensitiveFields: ['password', 'resetPasswordToken', 'inviteToken'],
    defaultSort: { field: 'createdAt', order: 'desc' },
  });

  // Convert region filter to case-insensitive contains search on region name
  // so that ?region=africa matches "Africa", "africa", etc.
  if (query.filter.region && typeof query.filter.region === 'string') {
    query.filter.region = { contains: query.filter.region, mode: 'insensitive' };
  }

  const where = toPrismaWhere(query.filter, {
    fieldPathMap: UserQueryFieldPathMap,
    listRelationFields: [...UserQueryListRelationFields],
    enumFields: { 'roles.role.name': Object.values(RoleNames) },
  }) as Prisma.UserWhereInput;
  return { query, where };
}

function buildStakeholderQuery(params: Record<string, unknown>) {
  const query = QueryBuilder.build(params, {
    allowedFilterFields: [...stakeholderAllowedFilters],
    allowedSortFields: [...stakeholderAllowedSortFields],
    searchableFields: [...stakeholderSearchableFields],
    allowedSelectFields: [...UserSelectableFields],
    sensitiveFields: ['password', 'resetPasswordToken', 'inviteToken'],
    defaultSort: { field: 'createdAt', order: 'desc' },
  });
  const directUserFilters = { ...query.filter };
  delete directUserFilters.assigned;
  delete directUserFilters.pmId;
  const where = toPrismaWhere(directUserFilters, {
    fieldPathMap: UserQueryFieldPathMap,
    listRelationFields: [...UserQueryListRelationFields],
    enumFields: { 'roles.role.name': [...stakeholderRoleNames] },
  }) as Prisma.UserWhereInput;
  return { query, where };
}

function groupedQueryParams(params: Record<string, unknown>): Record<string, unknown> {
  const normalized = { ...params };
  for (const key of [
    'groupBy',
    '_groupBy',
    'sort',
    '_sort',
    'sortBy',
    '_sortBy',
    'order',
    '_order',
    'sortOrder',
    '_sortOrder',
  ]) {
    delete normalized[key];
  }
  return normalized;
}

type UserCreateData = Omit<CreateUserDto, 'regionId'> & {
  roles?: string[];
  regionId?: string | null;
  supervisorId?: string | null;
  onboardedBy?: string;
  onboardedByRole?: string;
  inviteToken?: string;
  inviteTokenExpiresAt?: Date;
};

function mapUser<T extends { id: string; firstName: string; lastName: string }>(user: T) {
  return { ...user, fullName: `${user.firstName} ${user.lastName}` };
}

async function toCreateInput(dto: UserCreateData): Promise<Prisma.UserCreateInput> {
  return {
    firstName: dto.firstName,
    lastName: dto.lastName,
    email: dto.email.toLowerCase(),
    password: dto.password ? await PasswordUtil.hash(dto.password) : undefined,
    phoneNumber: dto.phoneNumber,
    organizationName: dto.organizationName,
    location: dto.location,
    status: dto.status,
    region: dto.regionId ? { connect: { id: dto.regionId } } : undefined,
    supervisor: dto.supervisorId ? { connect: { id: dto.supervisorId } } : undefined,
    onboardedBy: dto.onboardedBy ? { connect: { id: dto.onboardedBy } } : undefined,
    onboardedByRole: dto.onboardedByRole,
    inviteToken: dto.inviteToken,
    inviteTokenExpiresAt: dto.inviteTokenExpiresAt,
    roles: dto.roles?.length
      ? {
          create: dto.roles.map((roleId) => ({
            role: { connect: { id: roleId } },
          })),
        }
      : undefined,
  };
}

function toUpdateInput(
  dto: Prisma.UserUpdateInput & {
    roles?: string[];
    regionId?: string | null;
    supervisorId?: string | null;
  },
): Prisma.UserUpdateInput {
  const { roles, regionId, supervisorId, ...rest } = dto;
  return {
    ...rest,
    region:
      regionId === undefined
        ? undefined
        : regionId === null
          ? { disconnect: true }
          : { connect: { id: regionId } },
    supervisor:
      supervisorId === undefined
        ? undefined
        : supervisorId === null
          ? { disconnect: true }
          : { connect: { id: supervisorId } },
    roles: roles
      ? {
          deleteMany: {},
          create: roles.map((roleId) => ({
            role: { connect: { id: roleId } },
          })),
        }
      : undefined,
  };
}

export const UserRepository = {
  async findById(id: string) {
    const user = await prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: publicUserInclude,
    });
    return user ? mapUser(user) : null;
  },

  async findByEmail(email: string) {
    const user = await prisma.user.findFirst({
      where: { email: email.toLowerCase(), deletedAt: null },
      include: publicUserInclude,
    });
    return user ? mapUser(user) : null;
  },

  async findProfileById(id: string) {
    const user = await prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: userProfileInclude,
    });
    if (!user) return null;

    return {
      ...mapUser(user),
      roles: user.roles.map(({ role }) => role.name),
    };
  },

  async findByEmails(emails: string[]) {
    const users = await prisma.user.findMany({
      where: { email: { in: emails.map((email) => email.toLowerCase()) }, deletedAt: null },
      select: { email: true },
    });
    return users;
  },

  async findAll(params: Record<string, unknown>, options: FindAllOptions = {}) {
    return this.findAllByWhere(params, {}, options);
  },

  async findAllByWhere(
    params: Record<string, unknown>,
    scopeWhere: Prisma.UserWhereInput,
    options: FindAllOptions = {},
  ) {
    const { query, where } = buildUserQuery(params);
    const combinedWhere: Prisma.UserWhereInput =
      Object.keys(scopeWhere).length > 0 ? { AND: [where, scopeWhere] } : where;
    const total = await prisma.user.count({ where: combinedWhere });

    // Clamp page to last valid page when requested page exceeds total pages
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const clampedPage = Math.min(query.meta.page, totalPages);
    const clampedSkip = (clampedPage - 1) * query.limit;

    const data = await prisma.user.findMany({
      where: combinedWhere,
      include: options.includeOnboardedBy ? adminUserListInclude : publicUserInclude,
      orderBy: toPrismaOrderBy(query.sort, UserQueryFieldPathMap),
      skip: clampedSkip,
      take: query.limit,
    });

    return {
      data: data.map(mapUser),
      meta: QueryBuilder.withTotals({ ...query.meta, page: clampedPage, skip: clampedSkip }, total),
    };
  },

  async findStakeholders(params: Record<string, unknown>, scope: StakeholderScope) {
    const { query, where } = buildStakeholderQuery(params);
    const isAdmin = scope.actorRoles.includes(RoleNames.ADMIN);
    const hasAssignedFilter = typeof params.assigned === 'boolean';
    const assigned = params.assigned as boolean | undefined;
    const pmId = typeof params.pmId === 'string' ? params.pmId : undefined;

    const visibleAssignmentWhere: Prisma.PmAssignmentWhereInput = isAdmin
      ? {
          pm: {
            deletedAt: null,
            ...(pmId ? { id: pmId } : {}),
          },
        }
      : {
          pm: {
            deletedAt: null,
            supervisorId: scope.actorId,
            ...(pmId ? { id: pmId } : {}),
          },
        };

    const scopeWhere: Prisma.UserWhereInput = isAdmin
      ? {
          roles: { some: { role: { name: { in: [...stakeholderRoleNames] } } } },
          deletedAt: null,
        }
      : {
          roles: { some: { role: { name: { in: [...stakeholderRoleNames] } } } },
          deletedAt: null,
          OR: [
            { onboardedById: scope.actorId },
            { assignedPmAssignments: { some: { pm: { supervisorId: scope.actorId } } } },
          ],
        };

    const assignmentFilter: Prisma.UserWhereInput =
      hasAssignedFilter && assigned === true
        ? { assignedPmAssignments: { some: visibleAssignmentWhere } }
        : hasAssignedFilter && assigned === false
          ? { assignedPmAssignments: { none: visibleAssignmentWhere } }
          : pmId
            ? { assignedPmAssignments: { some: visibleAssignmentWhere } }
            : {};

    const stakeholderWhere: Prisma.UserWhereInput = {
      AND: [scopeWhere, where, assignmentFilter],
    };

    const stakeholderInclude = {
      roles: { include: { role: true } },
      region: true,
      supervisor: { include: { roles: { include: { role: true } } } },
      pmAssignments: {
        where: { pm: { deletedAt: null } },
        include: {
          assignee: {
            select: relatedUserSummarySelect,
          },
        },
        orderBy: {
          createdAt: 'desc' as const,
        },
      },
      assignedPmAssignments: {
        where: visibleAssignmentWhere,
        include: {
          pm: {
            select: relatedPmSummarySelect,
          },
        },
        orderBy: {
          createdAt: 'desc' as const,
        },
      },
      supervisees: {
        // Stakeholder listings do not need supervisor affiliation details.
        // Use a valid no-match predicate instead of a fake UUID sentinel.
        where: { deletedAt: { not: null } },
        include: {
          roles: { include: { role: true } },
          region: true,
          pmAssignments: {
            include: {
              assignee: {
                select: relatedUserSummarySelect,
              },
            },
            orderBy: {
              createdAt: 'desc' as const,
            },
          },
        },
        orderBy: {
          createdAt: 'desc' as const,
        },
      },
    } satisfies Prisma.UserInclude;

    const total = await prisma.user.count({ where: stakeholderWhere });

    // Clamp page to last valid page when requested page exceeds total pages
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const clampedPage = Math.min(query.meta.page, totalPages);
    const clampedSkip = (clampedPage - 1) * query.limit;

    const data = await prisma.user.findMany({
      where: stakeholderWhere,
      include: stakeholderInclude,
      orderBy: toPrismaOrderBy(query.sort, UserQueryFieldPathMap),
      skip: clampedSkip,
      take: query.limit,
    });

    return {
      data: data.map(mapUser),
      meta: QueryBuilder.withTotals({ ...query.meta, page: clampedPage, skip: clampedSkip }, total),
    };
  },

  async groupByRegion(params: Record<string, unknown>) {
    const { query, where } = buildUserQuery(groupedQueryParams(params));
    const groups = await prisma.user.groupBy({
      by: ['regionId'],
      where,
      _count: { _all: true },
    });
    const regionIds = groups
      .map((group) => group.regionId)
      .filter((regionId): regionId is string => Boolean(regionId));
    const regions = await prisma.region.findMany({
      where: { id: { in: regionIds } },
      select: { id: true, name: true, code: true, status: true },
    });
    const regionsById = new Map(regions.map((region) => [region.id, region]));
    const sortBy = String(
      params.sortBy ?? params._sortBy ?? params.sort ?? params._sort ?? 'count',
    );
    const requestedOrder = String(
      params.sortOrder ?? params._sortOrder ?? params.order ?? params._order ?? 'desc',
    );
    if (!['count', 'regionName', 'regionCode'].includes(sortBy)) {
      throw BadRequestError(`Sort field is not allowed for region grouping: ${sortBy}`);
    }
    if (!['asc', 'desc'].includes(requestedOrder)) {
      throw BadRequestError(`Invalid sort order: ${requestedOrder}`);
    }
    const sortOrder = requestedOrder === 'asc' ? 1 : -1;

    const data = groups
      .map((group) => ({
        region: group.regionId ? (regionsById.get(group.regionId) ?? null) : null,
        count: group._count._all,
      }))
      .sort((left, right) => {
        if (sortBy === 'count') return (left.count - right.count) * sortOrder;
        const field = sortBy === 'regionCode' ? 'code' : 'name';
        const leftValue = left.region?.[field] ?? 'Unassigned';
        const rightValue = right.region?.[field] ?? 'Unassigned';
        return leftValue.localeCompare(rightValue) * sortOrder;
      });
    const totalUsers = data.reduce((total, group) => total + group.count, 0);
    const paged = data.slice(query.skip, query.skip + query.limit);

    return {
      data: paged,
      meta: {
        ...QueryBuilder.withTotals(query.meta, data.length),
        totalUsers,
        groupBy: 'region',
      },
    };
  },

  async create(dto: UserCreateData) {
    const user = await prisma.user.create({
      data: await toCreateInput(dto),
      include: publicUserInclude,
    });
    return mapUser(user);
  },

  async createMany(dtos: UserCreateData[]) {
    const createdIds = await prisma.$transaction(async (tx) => {
      const createdIds: string[] = [];
      for (const dto of dtos) {
        const user = await tx.user.create({
          data: await toCreateInput(dto),
          select: { id: true },
        });
        createdIds.push(user.id);
      }
      return createdIds;
    });
    return (await Promise.all(createdIds.map((id) => UserRepository.findById(id)))).filter(Boolean);
  },

  async update(
    id: string,
    dto: Prisma.UserUpdateInput & { roles?: string[]; supervisorId?: string | null },
  ) {
    const existing = await prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!existing) return null;

    const user = await prisma.user.update({
      where: { id },
      data: toUpdateInput(dto),
      include: publicUserInclude,
    });
    return mapUser(user);
  },

  softDelete(id: string) {
    return this.update(id, { status: 'deleted', deletedAt: new Date() });
  },

  suspend(id: string) {
    return this.update(id, { status: 'inactive' });
  },

  reactivate(id: string) {
    return this.update(id, { status: 'active' });
  },

  countByFilters(filters: Record<string, unknown>) {
    return prisma.user.count({
      where: toPrismaWhere(filters, {
        fieldPathMap: UserQueryFieldPathMap,
        listRelationFields: [...UserQueryListRelationFields],
        enumFields: { 'roles.role.name': Object.values(RoleNames) },
      }),
    });
  },

  findPmAssignment(pmId: string, assigneeId: string) {
    return prisma.pmAssignment.findUnique({
      where: { pmId_assigneeId: { pmId, assigneeId } },
      include: pmAssignmentInclude,
    });
  },

  createPmAssignment(pmId: string, assigneeId: string, createdById?: string) {
    return prisma.pmAssignment.create({
      data: {
        pm: { connect: { id: pmId } },
        assignee: { connect: { id: assigneeId } },
        createdBy: createdById ? { connect: { id: createdById } } : undefined,
      },
      include: pmAssignmentInclude,
    });
  },

  async deletePmAssignment(pmId: string, assigneeId: string) {
    const existing = await prisma.pmAssignment.findUnique({
      where: { pmId_assigneeId: { pmId, assigneeId } },
      include: pmAssignmentInclude,
    });
    if (!existing) return null;
    await prisma.pmAssignment.delete({ where: { id: existing.id } });
    return existing;
  },

  findLciBaAssignment(lciId: string, baId: string) {
    return prisma.lciBaAssignment.findUnique({
      where: { lciId_baId: { lciId, baId } },
    });
  },

  createLciBaAssignment(lciId: string, baId: string, createdById?: string) {
    return prisma.lciBaAssignment.create({
      data: {
        lci: { connect: { id: lciId } },
        ba: { connect: { id: baId } },
        createdBy: createdById ? { connect: { id: createdById } } : undefined,
      },
    });
  },

  async findAssignedUsersForPm(pmId: string) {
    const assignments = await prisma.pmAssignment.findMany({
      where: { pmId, assignee: { deletedAt: null } },
      include: { assignee: { include: publicUserInclude } },
      orderBy: { createdAt: 'desc' },
    });
    return assignments.map((assignment) => mapUser(assignment.assignee));
  },

  async findPmsForAssignee(assigneeId: string) {
    const assignments = await prisma.pmAssignment.findMany({
      where: { assigneeId, pm: { deletedAt: null } },
      include: { pm: { include: publicUserInclude } },
      orderBy: { createdAt: 'desc' },
    });
    return assignments.map((assignment) => mapUser(assignment.pm));
  },

  async findAffiliationLinks(
    subjectId: string,
    subjectRole: 'SUPERVISOR' | 'PM' | 'BA' | 'LCI',
    supervisorScopeId?: string,
  ): Promise<UserAffiliationLink[]> {
    const links = new Map<string, UserAffiliationLink>();
    const addLink = (userId: string, type: UserAffiliationRelationship, viaPmId?: string) => {
      if (userId === subjectId) return;
      const existing = links.get(userId);
      if (!existing) {
        links.set(userId, {
          userId,
          type,
          viaPmIds: viaPmId ? [viaPmId] : [],
        });
        return;
      }
      if (viaPmId && !existing.viaPmIds.includes(viaPmId)) existing.viaPmIds.push(viaPmId);
    };

    if (subjectRole === RoleNames.SUPERVISOR) {
      const supervisedPms = await prisma.user.findMany({
        where: {
          supervisorId: subjectId,
          deletedAt: null,
          roles: { some: { role: { name: RoleNames.PM } } },
        },
        select: { id: true },
      });
      const pmIds = supervisedPms.map((pm) => pm.id);
      pmIds.forEach((pmId) => addLink(pmId, 'SUPERVISED_PM'));

      const assignments = await prisma.pmAssignment.findMany({
        where: {
          pmId: { in: pmIds },
          assignee: {
            deletedAt: null,
            roles: { some: { role: { name: { in: [RoleNames.BA, RoleNames.LCI] } } } },
          },
        },
        select: { pmId: true, assigneeId: true },
      });
      assignments.forEach(({ pmId, assigneeId }) => addLink(assigneeId, 'PM_STAKEHOLDER', pmId));
      return [...links.values()];
    }

    if (subjectRole === RoleNames.PM) {
      const assignments = await prisma.pmAssignment.findMany({
        where: {
          pmId: subjectId,
          ...(supervisorScopeId ? { pm: { supervisorId: supervisorScopeId } } : {}),
          assignee: {
            deletedAt: null,
            roles: { some: { role: { name: { in: [RoleNames.BA, RoleNames.LCI] } } } },
          },
        },
        select: { pmId: true, assigneeId: true },
      });
      assignments.forEach(({ pmId, assigneeId }) => addLink(assigneeId, 'PM_STAKEHOLDER', pmId));
      return [...links.values()];
    }

    const assignedPms = await prisma.pmAssignment.findMany({
      where: {
        assigneeId: subjectId,
        pm: {
          deletedAt: null,
          ...(supervisorScopeId ? { supervisorId: supervisorScopeId } : {}),
          roles: { some: { role: { name: RoleNames.PM } } },
        },
      },
      select: { pmId: true },
    });
    const pmIds = assignedPms.map(({ pmId }) => pmId);
    pmIds.forEach((pmId) => addLink(pmId, 'ASSIGNED_PM', pmId));

    const peerRole = subjectRole === RoleNames.BA ? RoleNames.LCI : RoleNames.BA;
    const peers = await prisma.pmAssignment.findMany({
      where: {
        pmId: { in: pmIds },
        assigneeId: { not: subjectId },
        assignee: {
          deletedAt: null,
          roles: { some: { role: { name: peerRole } } },
        },
      },
      select: { pmId: true, assigneeId: true },
    });
    peers.forEach(({ pmId, assigneeId }) => addLink(assigneeId, 'SHARED_PM', pmId));

    if (subjectRole === RoleNames.LCI) {
      const directBas = await prisma.lciBaAssignment.findMany({
        where: {
          lciId: subjectId,
          ba: { deletedAt: null, roles: { some: { role: { name: RoleNames.BA } } } },
        },
        select: { baId: true },
      });
      directBas.forEach(({ baId }) => addLink(baId, 'LCI_BA'));
    } else {
      const directLcis = await prisma.lciBaAssignment.findMany({
        where: {
          baId: subjectId,
          lci: { deletedAt: null, roles: { some: { role: { name: RoleNames.LCI } } } },
        },
        select: { lciId: true },
      });
      directLcis.forEach(({ lciId }) => addLink(lciId, 'LCI_BA'));
    }
    return [...links.values()];
  },

  async countAffiliationRoles(userIds: string[]) {
    const users = await prisma.user.findMany({
      where: { id: { in: userIds }, deletedAt: null },
      select: { roles: { select: { role: { select: { name: true } } } } },
    });
    const hasRole = (user: (typeof users)[number], role: string) =>
      user.roles.some(({ role: assignedRole }) => assignedRole.name === role);

    return {
      total: users.length,
      supervisors: users.filter((user) => hasRole(user, RoleNames.SUPERVISOR)).length,
      pms: users.filter((user) => hasRole(user, RoleNames.PM)).length,
      bas: users.filter((user) => hasRole(user, RoleNames.BA)).length,
      lcis: users.filter((user) => hasRole(user, RoleNames.LCI)).length,
    };
  },
};
