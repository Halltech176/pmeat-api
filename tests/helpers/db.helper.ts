import { prisma } from '../../src/database/prisma';

export async function clearDatabase(): Promise<void> {
  const tables = (
    await prisma.$queryRawUnsafe<Array<{ tablename: string }>>(
      `SELECT tablename
     FROM pg_tables
     WHERE schemaname = 'public'
       AND tablename <> '_prisma_migrations'`,
    )
  )
    .map(({ tablename }) => `"${tablename}"`)
    .join(', ');

  if (!tables) return;

  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
}

export function seedTestRegion() {
  return prisma.region.upsert({
    where: { code: 'AFRICA' },
    update: { name: 'Africa', isDefault: true, status: 'active' },
    create: {
      name: 'Africa',
      code: 'AFRICA',
      isDefault: true,
      status: 'active',
    },
  });
}
