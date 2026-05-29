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
} satisfies Prisma.UserInclude;

const adminUserListInclude = {
  ...publicUserInclude,
  onboardedBy: { include: { roles: { include: { role: true } } } },
} satisfies Prisma.UserInclude;

type FindAllOptions = {
  includeOnboardedBy?: boolean;
};

type UserCreateData = CreateUserDto & {
  roles?: string[];
  regionId?: string | null;
  onboardedBy?: string;
  onboardedByRole?: string;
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
    status: dto.status,
    region: dto.regionId ? { connect: { id: dto.regionId } } : undefined,
    onboardedBy: dto.onboardedBy ? { connect: { id: dto.onboardedBy } } : undefined,
    onboardedByRole: dto.onboardedByRole,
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
  dto: Prisma.UserUpdateInput & { roles?: string[]; regionId?: string | null },
): Prisma.UserUpdateInput {
  const { roles, regionId, ...rest } = dto;
  return {
    ...rest,
    region:
      regionId === undefined
        ? undefined
        : regionId === null
          ? { disconnect: true }
          : { connect: { id: regionId } },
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

  async update(id: string, dto: Prisma.UserUpdateInput & { roles?: string[] }) {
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
    return this.update(id, { status: 'suspended' });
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
};
