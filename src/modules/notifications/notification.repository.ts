import { Prisma } from '@prisma/client';
import { QueryBuilder } from '../../common/query/query.builder';
import { toPrismaOrderBy } from '../../common/repositories/base.repository';
import { prisma } from '../../database/prisma';
import { INotification, NotificationSummary } from './notification.dto';

export type CreateNotificationData = {
  userId: string;
  actorId?: string | null;
  type: string;
  title: string;
  message: string;
  entityType?: string | null;
  entityId?: string | null;
  actionUrl?: string | null;
  metadata?: unknown;
};

function jsonValue(value: unknown): Prisma.InputJsonValue | undefined {
  return value === undefined ? undefined : (value as Prisma.InputJsonValue);
}

function buildWhere(
  userId: string,
  params: Record<string, unknown>,
): Prisma.NotificationWhereInput {
  const where: Prisma.NotificationWhereInput = { userId };
  const search = typeof params.search === 'string' ? params.search : params.q;
  if (typeof params.type === 'string') where.type = params.type;
  if (typeof params.entityType === 'string') where.entityType = params.entityType;
  if (typeof params.entityId === 'string') where.entityId = params.entityId;
  if (params.read === 'true') where.readAt = { not: null };
  if (params.read === 'false') where.readAt = null;
  if (typeof search === 'string' && search.trim()) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { message: { contains: search, mode: 'insensitive' } },
    ];
  }
  const createdAt: Prisma.DateTimeFilter = {};
  if (typeof params.from === 'string') createdAt.gte = new Date(params.from);
  if (typeof params.to === 'string') createdAt.lte = new Date(params.to);
  if (Object.keys(createdAt).length > 0) where.createdAt = createdAt;
  return where;
}

export const NotificationRepository = {
  create(data: CreateNotificationData) {
    return prisma.notification.create({
      data: {
        userId: data.userId,
        actorId: data.actorId,
        type: data.type,
        title: data.title,
        message: data.message,
        entityType: data.entityType,
        entityId: data.entityId,
        actionUrl: data.actionUrl,
        metadata: jsonValue(data.metadata),
      },
    }) as Promise<INotification>;
  },

  async findForUser(userId: string, params: Record<string, unknown>) {
    const query = QueryBuilder.build(params, {
      allowedFilterFields: ['type', 'entityType', 'entityId', 'read', 'createdAt'],
      allowedSortFields: ['createdAt', 'readAt', 'type'],
      searchableFields: ['title', 'message'],
      allowedSelectFields: [
        'id',
        'type',
        'title',
        'message',
        'entityType',
        'entityId',
        'actionUrl',
        'readAt',
        'createdAt',
      ],
      defaultSort: { field: 'createdAt', order: 'desc' },
    });
    const where = buildWhere(userId, params);
    const [data, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: toPrismaOrderBy(query.sort),
        skip: query.skip,
        take: query.limit,
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return {
      data: data as INotification[],
      meta: { ...QueryBuilder.withTotals(query.meta, total), unreadCount },
    };
  },

  markRead(userId: string, ids: string[]) {
    return prisma.notification.updateMany({
      where: { userId, id: { in: ids } },
      data: { readAt: new Date() },
    });
  },

  markAllRead(userId: string) {
    return prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  },

  async summaryForUser(userId: string): Promise<NotificationSummary> {
    const [totalCount, unreadCount] = await Promise.all([
      prisma.notification.count({ where: { userId } }),
      prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { totalCount, unreadCount };
  },

  deleteForUser(userId: string, id: string) {
    return prisma.notification.deleteMany({ where: { userId, id } });
  },
};
