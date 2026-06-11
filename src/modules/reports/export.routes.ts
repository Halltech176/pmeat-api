import { Router } from 'express';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { idempotency } from '../../common/middlewares/idempotency.middleware';
import { idParamSchema, validateRequest } from '../../common/middlewares/validate.middleware';
import { createExportSchema, exportQuerySchema } from './report.dto';
import { ExportController } from './export.controller';

export const exportRoutes = Router();
exportRoutes.use(authenticate);
exportRoutes.get(
  '/',
  authorize('reports.export'),
  validateRequest({ query: exportQuerySchema }),
  ExportController.list,
);
exportRoutes.post(
  '/',
  authorize('reports.export'),
  idempotency,
  validateRequest({ body: createExportSchema }),
  ExportController.create,
);
exportRoutes.get(
  '/:id/download',
  authorize('reports.export'),
  validateRequest({ params: idParamSchema }),
  ExportController.download,
);
exportRoutes.get(
  '/:id',
  authorize('reports.export'),
  validateRequest({ params: idParamSchema }),
  ExportController.get,
);
