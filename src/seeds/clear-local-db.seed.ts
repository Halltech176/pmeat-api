import { appConfig, databaseConfig } from '../config';
import { logger } from '../common/logging/logger';
import { prisma } from '../database/prisma';
import { inspectLocalDatabaseTarget } from './local-database.guard';

function quoteIdentifier(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export async function clearLocalDatabase(): Promise<void> {
  const target = inspectLocalDatabaseTarget(databaseConfig.url, appConfig.env);

  if (!target.allowed) {
    throw new Error(`Refusing to clear database. ${target.reason}`);
  }

  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = ${target.schema}
      AND tablename <> '_prisma_migrations'
  `;

  if (tables.length === 0) {
    logger.warn({ schema: target.schema, database: target.database }, 'No tables found to clear');
    return;
  }

  const tableList = tables
    .map(({ tablename }) => `${quoteIdentifier(target.schema)}.${quoteIdentifier(tablename)}`)
    .join(', ');

  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tableList} RESTART IDENTITY CASCADE`);

  logger.warn(
    {
      host: target.host,
      database: target.database,
      schema: target.schema,
      tableCount: tables.length,
    },
    'Local database cleared',
  );
}
