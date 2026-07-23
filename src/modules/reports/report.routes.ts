import { Router } from 'express';
import { RoleNames } from '../../common/constants/app.constants';
import { requireRoles } from '../../common/guards/role.guard';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { idempotency } from '../../common/middlewares/idempotency.middleware';
import {
  idParamSchema,
  validateRequest,
  uuidSchema,
} from '../../common/middlewares/validate.middleware';
import { z } from 'zod';
import {
  commentaryQuerySchema,
  bulkReportGenerationSchema,
  createLearningResourceSchema,
  learningResourceQuerySchema,
  reportGenerationSchema,
  reportQuerySchema,
  saveCommentarySchema,
  updateRecommendationSchema,
  updateRecommendedResourceSchema,
  updateLearningResourceSchema,
} from './report.dto';
import { ReportController } from './report.controller';

export const reportRoutes = Router();
reportRoutes.use(authenticate);

reportRoutes.get(
  '/',
  authorize('reports.read'),
  validateRequest({ query: reportQuerySchema }),
  ReportController.list,
);
reportRoutes.post(
  '/generate',
  authorize('reports.generate'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  idempotency,
  validateRequest({ body: reportGenerationSchema }),
  ReportController.generate,
);
reportRoutes.post(
  '/generate/bulk',
  authorize('reports.generate'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  idempotency,
  validateRequest({ body: bulkReportGenerationSchema }),
  ReportController.generateBulk,
);
reportRoutes.get(
  '/commentaries',
  authorize('commentary.read'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ query: commentaryQuerySchema }),
  ReportController.listCommentaries,
);
reportRoutes.patch(
  '/commentaries/:id',
  authorize('commentary.update'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ params: idParamSchema, body: saveCommentarySchema }),
  ReportController.saveCommentary,
);
reportRoutes.patch(
  '/risks/:id/acknowledge',
  authorize('risks.acknowledge'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR, RoleNames.PM),
  validateRequest({ params: idParamSchema }),
  ReportController.acknowledgeRisk,
);
reportRoutes.patch(
  '/:id/recommendations/:recommendationId',
  authorize('reports.generate'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({
    params: z.object({ id: uuidSchema, recommendationId: uuidSchema }),
    body: updateRecommendationSchema,
  }),
  ReportController.updateRecommendation,
);
reportRoutes.patch(
  '/:id/recommendations/:recommendationId/resources/:resourceId',
  authorize('reports.generate'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({
    params: z.object({
      id: uuidSchema,
      recommendationId: uuidSchema,
      resourceId: uuidSchema,
    }),
    body: updateRecommendedResourceSchema,
  }),
  ReportController.updateRecommendedResource,
);
reportRoutes.post(
  '/:id/approve',
  authorize('reports.generate'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  idempotency,
  validateRequest({ params: idParamSchema }),
  ReportController.approve,
);
reportRoutes.get(
  '/cycle/:cycleId/pm/:pmId',
  authorize('reports.read'),
  validateRequest({
    params: z.object({ cycleId: uuidSchema, pmId: uuidSchema }),
  }),
  ReportController.getByCycleAndPm,
);
reportRoutes.get(
  '/:id',
  authorize('reports.read'),
  validateRequest({ params: idParamSchema }),
  ReportController.getById,
);

export const learningResourceRoutes = Router();
learningResourceRoutes.use(authenticate);
learningResourceRoutes.get(
  '/metadata',
  authorize('learningResources.read'),
  ReportController.resourceMetadata,
);
learningResourceRoutes.get(
  '/',
  authorize('learningResources.read'),
  validateRequest({ query: learningResourceQuerySchema }),
  ReportController.listResources,
);
learningResourceRoutes.post(
  '/',
  authorize('learningResources.manage'),
  requireRoles(RoleNames.ADMIN),
  idempotency,
  validateRequest({ body: createLearningResourceSchema }),
  ReportController.createResource,
);
learningResourceRoutes.patch(
  '/:id',
  authorize('learningResources.manage'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({
    params: idParamSchema,
    body: updateLearningResourceSchema,
  }),
  ReportController.updateResource,
);
learningResourceRoutes.delete(
  '/:id',
  authorize('learningResources.manage'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  ReportController.deleteResource,
);
