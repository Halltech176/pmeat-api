import { prisma } from '../../database/prisma';
import { CreatePermissionDto, IPermission, PermissionDefinition } from './permission.dto';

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
    await prisma.permission.createMany({ data: items, skipDuplicates: true });
    return this.findAll();
  },

  create(item: CreatePermissionDto): Promise<IPermission> {
    return prisma.permission.create({ data: item });
  },

  upsertByAction(item: PermissionDefinition) {
    return prisma.permission.upsert({
      where: { action: item.action },
      update: item,
      create: item,
    });
  },
};
