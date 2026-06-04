import { logger } from '../common/logging/logger';
import { PermissionRepository } from '../modules/permissions/permission.repository';
import { DefaultRoles } from '../modules/roles/role.dto';
import { RoleRepository } from '../modules/roles/role.repository';
import { prisma } from '../database/prisma';
import { RoleNames } from '../common/constants/app.constants';

export async function seedRoles(): Promise<void> {
  for (const role of DefaultRoles) {
    const permissions: NonNullable<
      Awaited<ReturnType<typeof PermissionRepository.findByAction>>
    >[] = [];

    if (role.name === RoleNames.ADMIN) {
      permissions.push(...(await PermissionRepository.findAll()));
    } else {
      for (const action of role.permissions) {
        const permission = await PermissionRepository.findByAction(action);
        if (permission) permissions.push(permission);
      }
    }

    const existing = await RoleRepository.findByName(role.name);
    const saved = existing
      ? await RoleRepository.update(existing.id, {
          description: role.description,
          isSystem: true,
        } as never)
      : await RoleRepository.create({
          name: role.name,
          description: role.description,
          isSystem: true,
        });

    if (saved) {
      await prisma.rolePermission.deleteMany({ where: { roleId: saved.id } });
      await prisma.rolePermission.createMany({
        data: permissions.map((permission) => ({ roleId: saved.id, permissionId: permission.id })),
        skipDuplicates: true,
      });
    }
  }
  logger.info('Roles seeded');
}
