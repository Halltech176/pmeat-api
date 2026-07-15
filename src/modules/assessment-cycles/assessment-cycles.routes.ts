import { Router } from 'express';
import { z } from 'zod';
import { RoleNames } from '../../common/constants/app.constants';
import { requireRoles } from '../../common/guards/role.guard';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { idempotency } from '../../common/middlewares/idempotency.middleware';
import { idParamSchema, validateRequest } from '../../common/middlewares/validate.middleware';
import { AssessmentCycleController } from './assessment-cycles.controller';
import {
  cancelAssessmentCycleSchema,
  createAssessmentCycleQuestionsSchema,
  createAssessmentCycleSectionSchema,
  createAssessmentCycleSchema,
  importAssessmentCycleStructureSchema,
  listAssessmentCyclesQuerySchema,
  updateAssessmentCycleQuestionSchema,
  updateAssessmentCycleSectionSchema,
  updateAssessmentCycleSchema,
} from './assessment-cycles.dto';

export const assessmentCycleRoutes = Router();
export const publicAssessmentCycleRoutes = Router();

publicAssessmentCycleRoutes.get(
  '/:token',
  validateRequest({ params: z.object({ token: z.string().length(64) }) }),
  AssessmentCycleController.publicPreview,
);

assessmentCycleRoutes.use(authenticate);
assessmentCycleRoutes.get(
  '/',
  authorize('assessmentCycle.read'),
  validateRequest({ query: listAssessmentCyclesQuerySchema }),
  AssessmentCycleController.list,
);
assessmentCycleRoutes.get(
  '/active/me',
  authorize('assessmentCycle.read'),
  AssessmentCycleController.activeForMe,
);
assessmentCycleRoutes.get(
  '/trash',
  authorize('assessmentCycle.delete'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ query: listAssessmentCyclesQuerySchema }),
  AssessmentCycleController.trash,
);
assessmentCycleRoutes.get(
  '/trash/:id',
  authorize('assessmentCycle.delete'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.trashDetails,
);
assessmentCycleRoutes.post(
  '/trash/restore-all',
  authorize('assessmentCycle.delete'),
  requireRoles(RoleNames.ADMIN),
  AssessmentCycleController.restoreAll,
);
assessmentCycleRoutes.delete(
  '/trash',
  authorize('assessmentCycle.delete'),
  requireRoles(RoleNames.ADMIN),
  AssessmentCycleController.clearTrash,
);
assessmentCycleRoutes.get(
  '/:id/my-pms',
  authorize('assessmentCycle.read'),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.myPms,
);
assessmentCycleRoutes.post(
  '/',
  authorize('assessmentCycle.create'),
  requireRoles(RoleNames.ADMIN),
  idempotency,
  validateRequest({ body: createAssessmentCycleSchema }),
  AssessmentCycleController.create,
);
assessmentCycleRoutes.get(
  '/:id',
  authorize('assessmentCycle.read'),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.getById,
);
assessmentCycleRoutes.patch(
  '/:id',
  authorize('assessmentCycle.update'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema, body: updateAssessmentCycleSchema }),
  AssessmentCycleController.update,
);
assessmentCycleRoutes.post(
  '/:id/import-from-cycle',
  authorize('assessmentCycle.update'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema, body: importAssessmentCycleStructureSchema }),
  AssessmentCycleController.importFromCycle,
);
assessmentCycleRoutes.post(
  '/:id/withdraw',
  authorize('assessmentCycle.publish'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.withdraw,
);
assessmentCycleRoutes.post(
  '/:id/publish',
  authorize('assessmentCycle.publish'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.publish,
);
assessmentCycleRoutes.post(
  '/:id/cancel',
  authorize('assessmentCycle.cancel'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema, body: cancelAssessmentCycleSchema }),
  AssessmentCycleController.cancel,
);
assessmentCycleRoutes.post(
  '/:id/complete',
  authorize('assessmentCycle.complete'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.complete,
);
assessmentCycleRoutes.post(
  '/:id/review',
  authorize('assessmentCycle.complete'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.startReview,
);
assessmentCycleRoutes.post(
  '/:id/share',
  authorize('assessmentCycle.update'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.enablePublicShare,
);
assessmentCycleRoutes.delete(
  '/:id/share',
  authorize('assessmentCycle.update'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.revokePublicShare,
);
assessmentCycleRoutes.delete(
  '/:id',
  authorize('assessmentCycle.delete'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.remove,
);
assessmentCycleRoutes.post(
  '/:id/restore',
  authorize('assessmentCycle.delete'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.restore,
);
assessmentCycleRoutes.delete(
  '/:id/permanent',
  authorize('assessmentCycle.delete'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.permanentlyDelete,
);
assessmentCycleRoutes.post(
  '/:id/sections',
  authorize('assessmentCycle.update'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema, body: createAssessmentCycleSectionSchema }),
  AssessmentCycleController.addSection,
);
assessmentCycleRoutes.patch(
  '/sections/:id',
  authorize('assessmentCycle.update'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema, body: updateAssessmentCycleSectionSchema }),
  AssessmentCycleController.updateSection,
);
assessmentCycleRoutes.delete(
  '/sections/:id',
  authorize('assessmentCycle.update'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.deleteSection,
);
assessmentCycleRoutes.post(
  '/sections/:id/questions',
  authorize('assessmentCycle.update'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema, body: createAssessmentCycleQuestionsSchema }),
  AssessmentCycleController.addQuestion,
);
assessmentCycleRoutes.patch(
  '/questions/:id',
  authorize('assessmentCycle.update'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema, body: updateAssessmentCycleQuestionSchema }),
  AssessmentCycleController.updateQuestion,
);
assessmentCycleRoutes.delete(
  '/questions/:id',
  authorize('assessmentCycle.update'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.deleteQuestion,
);
