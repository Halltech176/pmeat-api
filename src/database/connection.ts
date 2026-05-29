import { databaseConfig } from '../config';
import { logger } from '../common/logging/logger';
import { redactConnectionUrl } from '../common/utils/connection-url.util';
import { prisma } from './prisma';

export async function connectDatabase(): Promise<void> {
  await prisma.$connect();
  await prisma.$queryRaw`SELECT 1`;
  logger.info({ url: redactConnectionUrl(databaseConfig.url) }, 'Database connected');
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
  logger.info('Database disconnected cleanly');
}
