import { z } from 'zod';
import { uuidSchema } from '../../common/middlewares/validate.middleware';

export const notificationQuerySchema = z
  .object({
    page: z.string().regex(/^\d+$/).optional(),
    limit: z.string().regex(/^\d+$/).optional(),
    sort: z.string().optional(),
    sortBy: z.string().optional(),
    order: z.enum(['asc', 'desc']).optional(),
    search: z.string().optional(),
    q: z.string().optional(),
    type: z.string().trim().min(2).max(120).optional(),
    entityType: z.string().trim().min(2).max(120).optional(),
    entityId: z.string().trim().min(1).max(120).optional(),
    read: z.enum(['true', 'false']).optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
  })
  .passthrough();

export const notificationSummaryQuerySchema = z
  .object({
    userId: uuidSchema.optional(),
  })
  .passthrough();

export const notificationIdsSchema = z.object({
  ids: z.array(uuidSchema).min(1).max(100),
});

export interface NotificationSummary {
  totalCount: number;
  unreadCount: number;
}

export interface INotification {
  id: string;
  userId: string;
  actorId?: string | null;
  type: string;
  title: string;
  message: string;
  entityType?: string | null;
  entityId?: string | null;
  actionUrl?: string | null;
  metadata?: unknown;
  readAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NotificationQueryDto = z.infer<typeof notificationQuerySchema>;
export type NotificationSummaryQueryDto = z.infer<typeof notificationSummaryQuerySchema>;
