import { Router } from 'express';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { listQuerySchema, validateRequest } from '../../common/middlewares/validate.middleware';
import { AuditLogController } from './audit-log.controller';
export const auditLogRoutes = Router();
auditLogRoutes.get(
  '/',
  authenticate,
  authorize('audit.read'),
  validateRequest({ query: listQuerySchema }),
  AuditLogController.list,
);
