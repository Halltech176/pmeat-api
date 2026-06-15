import { Prisma } from '@prisma/client';
import { BaseRepository } from '../../common/repositories/base.repository';
import { QueryBuilder } from '../../common/query/query.builder';
import { prisma } from '../../database/prisma';
import { AuditJobData } from '../../jobs/job.types';
import {
  AuditLogAllowedFilters,
  AuditLogAllowedSortFields,
  AuditLogSearchableFields,
  IAuditLog,
} from './audit-log.dto';

const baseRepository = new BaseRepository<IAuditLog>('auditLog');

function jsonValue(value: unknown): Prisma.InputJsonValue | undefined {
  return value === undefined ? undefined : (value as Prisma.InputJsonValue);
}

export const AuditLogRepository = {
  findActorsByIds(ids: string[]) {
    return prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, firstName: true, lastName: true, email: true },
    });
  },

  async create(data: AuditJobData) {
    const auditLog = await prisma.auditLog.create({
      data: {
        actorId: data.actorId,
        actorRole: data.actorRole,
        action: data.action,
        entityType: data.entityType,
        entityId: data.entityId,
        oldValue: jsonValue(data.oldValue),
        newValue: jsonValue(data.newValue),
        metadata: jsonValue(data.metadata),
        requestId: data.requestId,
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
      },
    });
    return auditLog;
  },

  findPaginated(params: Record<string, unknown>) {
    return baseRepository.findMany(
      QueryBuilder.build(params, {
        allowedFilterFields: [...AuditLogAllowedFilters],
        allowedSortFields: [...AuditLogAllowedSortFields],
        searchableFields: [...AuditLogSearchableFields],
        allowedSelectFields: [
          'id',
          'actorId',
          'actorRole',
          'action',
          'entityType',
          'entityId',
          'requestId',
          'ipAddress',
          'userAgent',
          'createdAt',
        ],
        defaultSort: { field: 'createdAt', order: 'desc' },
      }),
      { includeDeleted: true, jsonFields: ['metadata'] },
    );
  },
};
