import { Router } from 'express';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { idParamSchema, validateRequest } from '../../common/middlewares/validate.middleware';
import {
  notificationIdsSchema,
  notificationQuerySchema,
  notificationSummaryQuerySchema,
} from './notification.dto';
import { NotificationController } from './notification.controller';

export const notificationRoutes = Router();

notificationRoutes.use(authenticate);

notificationRoutes.get(
  '/',
  authorize('notifications.read'),
  validateRequest({ query: notificationQuerySchema }),
  NotificationController.listMine,
);

notificationRoutes.get(
  '/summary',
  authorize('notifications.read'),
  validateRequest({ query: notificationSummaryQuerySchema }),
  NotificationController.summary,
);

notificationRoutes.patch(
  '/read',
  authorize('notifications.update'),
  validateRequest({ body: notificationIdsSchema }),
  NotificationController.markRead,
);

notificationRoutes.patch(
  '/read-all',
  authorize('notifications.update'),
  NotificationController.markAllRead,
);

notificationRoutes.delete(
  '/:id',
  authorize('notifications.update'),
  validateRequest({ params: idParamSchema }),
  NotificationController.deleteMine,
);
