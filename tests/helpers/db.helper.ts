import { prisma } from '../../src/database/prisma';

export async function clearDatabase(): Promise<void> {
  await prisma.refreshToken.deleteMany();
  await prisma.userRole.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.user.deleteMany();
  await prisma.role.deleteMany();
  await prisma.permission.deleteMany();
  await prisma.region.deleteMany();
}

export function seedTestRegion() {
  return prisma.region.create({
    data: { name: 'Africa', code: 'AFRICA', isDefault: true, status: 'active' },
  });
}
