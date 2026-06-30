import { prisma } from '../../database/prisma';
import { CreatePermissionDto, IPermission, PermissionDefinition } from './permission.dto';

const permissionIncludeRoles = {
  roles: { include: { role: true } },
};

function permissionData(item: CreatePermissionDto) {
  const { roleIds, ...data } = item;
  void roleIds;
  return data;
}

export const PermissionRepository = {
  async findById(id: string): Promise<IPermission | null> {
    const permission = await prisma.permission.findUnique({ where: { id } });
    return permission;
  },

  async findByAction(action: string): Promise<IPermission | null> {
    const permission = await prisma.permission.findUnique({ where: { action } });
    return permission;
  },

  async findAll(): Promise<IPermission[]> {
    const permissions = await prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { action: 'asc' }],
    });
    return permissions;
  },

  async findByModule(module: string): Promise<IPermission[]> {
    const permissions = await prisma.permission.findMany({
      where: { module },
      orderBy: { action: 'asc' },
    });
    return permissions;
  },

  countByIds(ids: string[]): Promise<number> {
    return prisma.permission.count({ where: { id: { in: ids } } });
  },

  async createMany(items: PermissionDefinition[]): Promise<IPermission[]> {
    // Use upsert for each item to ensure they exist and return their IDs
    const results: IPermission[] = [];
    for (const item of items) {
      const permission = await prisma.permission.upsert({
        where: { action: item.action },
        update: { module: item.module, description: item.description },
        create: item,
      });
      results.push(permission);
    }
    return results;
  },

  create(item: CreatePermissionDto): Promise<IPermission> {
    const data = permissionData(item);
    return prisma.permission.upsert({
      where: { action: data.action },
      update: {
        description: data.description,
        module: data.module,
      },
      create: data,
    });
  },

  createWithRoles(item: CreatePermissionDto, roleIds: string[]) {
    const data = permissionData(item);
    return prisma.permission.create({
      data: {
        ...data,
        roles: roleIds.length
          ? {
              createMany: {
                data: roleIds.map((roleId) => ({ roleId })),
                skipDuplicates: true,
              },
            }
          : undefined,
      },
      include: permissionIncludeRoles,
    });
  },

  upsertByAction(item: PermissionDefinition) {
    return prisma.permission.upsert({
      where: { action: item.action },
      update: item,
      create: item,
    });
  },
};
