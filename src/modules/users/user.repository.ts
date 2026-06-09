import { Prisma } from '@prisma/client';
import { RoleNames } from '../../common/constants/app.constants';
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

const publicUserInclude = {
  roles: { include: { role: true } },
  region: true,
  supervisor: { include: { roles: { include: { role: true } } } },
} satisfies Prisma.UserInclude;

const adminUserListInclude = {
  ...publicUserInclude,
  onboardedBy: { include: { roles: { include: { role: true } } } },
} satisfies Prisma.UserInclude;

const pmAssignmentInclude = {
  pm: { include: publicUserInclude },
  assignee: { include: publicUserInclude },
  createdBy: { include: publicUserInclude },
} satisfies Prisma.PmAssignmentInclude;

type FindAllOptions = {
  includeOnboardedBy?: boolean;
};

type UserCreateData = CreateUserDto & {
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

  async findByEmails(emails: string[]) {
    const users = await prisma.user.findMany({
      where: { email: { in: emails.map((email) => email.toLowerCase()) }, deletedAt: null },
      select: { email: true },
    });
    return users;
  },

  async findAll(params: Record<string, unknown>, options: FindAllOptions = {}) {
    const query = QueryBuilder.build(params, {
      allowedFilterFields: [...UserAllowedFilters],
      allowedSortFields: [...UserAllowedSortFields],
      searchableFields: [...UserSearchableFields],
      allowedSelectFields: [...UserSelectableFields],
      sensitiveFields: ['password', 'resetPasswordToken', 'inviteToken'],
      defaultSort: { field: 'createdAt', order: 'desc' },
    });

    const where = toPrismaWhere(query.filter, {
      fieldPathMap: UserQueryFieldPathMap,
      listRelationFields: [...UserQueryListRelationFields],
      enumFields: { 'roles.role.name': Object.values(RoleNames) },
    });
    const [data, total] = await Promise.all([
      prisma.user.findMany({
        where,
        include: options.includeOnboardedBy ? adminUserListInclude : publicUserInclude,
        orderBy: toPrismaOrderBy(query.sort, UserQueryFieldPathMap),
        skip: query.skip,
        take: query.limit,
      }),
      prisma.user.count({ where }),
    ]);

    return {
      data: data.map(mapUser),
      meta: QueryBuilder.withTotals(query.meta, total),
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
    const users = await prisma.$transaction(async (tx) => {
      const created = [];
      for (const dto of dtos) {
        created.push(
          await tx.user.create({
            data: await toCreateInput(dto),
            include: publicUserInclude,
          }),
        );
      }
      return created;
    });
    return users.map(mapUser);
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
};
