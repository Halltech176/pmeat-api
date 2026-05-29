import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { databaseConfig } from '../config';

const adapter = new PrismaPg({ connectionString: databaseConfig.url });

export const prisma = new PrismaClient({ adapter });
