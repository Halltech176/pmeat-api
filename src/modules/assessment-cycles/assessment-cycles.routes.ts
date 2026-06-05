import { Router } from 'express';
import { RoleNames } from '../../common/constants/app.constants';
import { requireRoles } from '../../common/guards/role.guard';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { idempotency } from '../../common/middlewares/idempotency.middleware';
import { idParamSchema, validateRequest } from '../../common/middlewares/validate.middleware';
import { AssessmentCycleController } from './assessment-cycles.controller';
import {
  cancelAssessmentCycleSchema,
  createAssessmentCycleSchema,
  listAssessmentCyclesQuerySchema,
  updateAssessmentCycleSchema,
} from './assessment-cycles.dto';

export const assessmentCycleRoutes = Router();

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
assessmentCycleRoutes.delete(
  '/:id',
  authorize('assessmentCycle.delete'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.remove,
);
