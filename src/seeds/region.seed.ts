import { logger } from '../common/logging/logger';
import { prisma } from '../database/prisma';

export async function seedRegions(): Promise<void> {
  await prisma.region.upsert({
    where: { code: 'AFRICA' },
    update: { name: 'Africa', isDefault: true, status: 'active' },
    create: { name: 'Africa', code: 'AFRICA', isDefault: true, status: 'active' },
  });
  logger.info('Africa region seeded');
}
