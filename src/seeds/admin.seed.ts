import { env } from '../config';
import { logger } from '../common/logging/logger';
import { UserStatus } from '../common/constants/app.constants';
import { RoleRepository } from '../modules/roles/role.repository';
import { UserRepository } from '../modules/users/user.repository';
import { prisma } from '../database/prisma';

export async function seedAdmin(): Promise<void> {
  if (!env.SEED_ADMIN_EMAIL || !env.SEED_ADMIN_PASSWORD) {
    logger.warn('Seed admin credentials missing');
    return;
  }

  const role = await RoleRepository.findByName('ADMIN');
  const region = await prisma.region.findUnique({ where: { code: 'AFRICA' } });
  if (!region || region.status !== 'active') {
    throw new Error('The AFRICA region must be seeded before the admin user.');
  }
  const existing = await UserRepository.findByEmail(env.SEED_ADMIN_EMAIL);
  if (existing) {
    if (!existing.regionId) {
      await prisma.user.update({
        where: { id: existing.id },
        data: { regionId: region.id },
      });
    }
    if (role) {
      await prisma.userRole.createMany({
        data: [{ userId: existing.id, roleId: role.id }],
        skipDuplicates: true,
      });
    }
    logger.info('Admin user already exists');
    return;
  }

  await UserRepository.create({
    firstName: env.SEED_ADMIN_FIRST_NAME ?? 'Pmeat',
    lastName: env.SEED_ADMIN_LAST_NAME ?? 'Admin',
    email: env.SEED_ADMIN_EMAIL,
    password: env.SEED_ADMIN_PASSWORD,
    roles: role ? [role.id] : [],
    regionId: region.id,
    status: UserStatus.ACTIVE,
  });
  logger.info('Admin user seeded');
}
