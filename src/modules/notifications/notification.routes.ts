import { Router } from 'express';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { idParamSchema, validateRequest } from '../../common/middlewares/validate.middleware';
import {
  notificationIdsSchema,
  notificationQuerySchema,
} from './notification.dto';
import { NotificationController } from './notification.controller';

export const notificationRoutes = Router();

notificationRoutes.use(authenticate);

notificationRoutes.get(
  '/',
  validateRequest({ query: notificationQuerySchema }),
  NotificationController.listMine,
);

notificationRoutes.patch(
  '/read',
  validateRequest({ body: notificationIdsSchema }),
  NotificationController.markRead,
);

notificationRoutes.patch('/read-all', NotificationController.markAllRead);

notificationRoutes.delete(
  '/:id',
  validateRequest({ params: idParamSchema }),
  NotificationController.deleteMine,
);
