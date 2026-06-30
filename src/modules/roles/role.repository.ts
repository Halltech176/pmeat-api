import { Prisma } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { RoleName } from '../../common/constants/app.constants';
import { IRole } from './role.dto';

type RoleWithPermissions = Prisma.RoleGetPayload<{
  include: { permissions: { include: { permission: true } } };
}>;

type RoleWithPermissionCount = Prisma.RoleGetPayload<{
  include: { _count: { select: { permissions: true } } };
}>;

function mapRole(role: RoleWithPermissions) {
  return {
    ...role,
    permissions: role.permissions.map((item) => item.permission),
  };
}

function mapRoleSummary(role: RoleWithPermissionCount) {
  const { _count, ...rest } = role;
  return {
    ...rest,
    permissionsCount: _count.permissions,
  };
}

export const RoleRepository = {
  async findById(id: string) {
    const role = await prisma.role.findUnique({
      where: { id },
      include: { permissions: { include: { permission: true } } },
    });
    return role ? mapRole(role) : null;
  },

  async findByName(name: RoleName) {
    const role = await prisma.role.findUnique({
      where: { name },
      include: { permissions: { include: { permission: true } } },
    });
    return role ? mapRole(role) : null;
  },

  async findAll() {
    const roles = await prisma.role.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { permissions: true } } },
    });
    return roles.map(mapRoleSummary);
  },

  countByIds(ids: string[]): Promise<number> {
    return prisma.role.count({ where: { id: { in: ids } } });
  },

  async create(data: {
    name: RoleName;
    description?: string;
    permissions?: string[];
    isSystem?: boolean;
  }) {
    const role = await prisma.$transaction(async (tx) => {
      const persisted = await tx.role.upsert({
        where: { name: data.name },
        update: {
          description: data.description,
          isSystem: data.isSystem ?? false,
        },
        create: {
          name: data.name,
          description: data.description,
          isSystem: data.isSystem ?? false,
        },
        select: { id: true },
      });

      if (data.permissions?.length) {
        // First verify all permission IDs exist before trying to create relations
        const existingPermissions = await tx.permission.findMany({
          where: { id: { in: data.permissions } },
          select: { id: true },
        });
        const existingIds = new Set(existingPermissions.map((p) => p.id));
        const validPermissionIds = data.permissions.filter((id) => existingIds.has(id));

        if (validPermissionIds.length) {
          await tx.rolePermission.createMany({
            data: validPermissionIds.map((permissionId) => ({
              roleId: persisted.id,
              permissionId,
            })),
            skipDuplicates: true,
          });
        }
      }

      return tx.role.findUniqueOrThrow({
        where: { id: persisted.id },
        include: { permissions: { include: { permission: true } } },
      });
    });

    return mapRole(role);
  },

  async update(id: string, data: Partial<IRole>) {
    const role = await prisma.role.update({
      where: { id },
      data: {
        description: data.description,
        isSystem: data.isSystem,
      },
      include: { permissions: { include: { permission: true } } },
    });
    return mapRole(role);
  },

  async addPermissions(id: string, permissionIds: string[]) {
    const role = await prisma.role.update({
      where: { id },
      data: {
        permissions: {
          createMany: {
            data: permissionIds.map((permissionId) => ({ permissionId })),
            skipDuplicates: true,
          },
        },
      },
      include: { permissions: { include: { permission: true } } },
    });
    return mapRole(role);
  },

  async removePermissions(id: string, permissionIds: string[]) {
    const role = await prisma.role.update({
      where: { id },
      data: { permissions: { deleteMany: { permissionId: { in: permissionIds } } } },
      include: { permissions: { include: { permission: true } } },
    });
    return mapRole(role);
  },

  findWithPermissions(id: string) {
    return this.findById(id);
  },
};
