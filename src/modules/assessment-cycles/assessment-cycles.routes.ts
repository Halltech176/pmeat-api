import { Router } from 'express';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { idempotency } from '../../common/middlewares/idempotency.middleware';
import { idParamSchema, validateRequest } from '../../common/middlewares/validate.middleware';
import { AssessmentCycleController } from './assessment-cycles.controller';
import {
  createAssessmentCycleSchema,
  currentCycleQuerySchema,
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
  '/active/current',
  authorize('assessmentCycle.read'),
  validateRequest({ query: currentCycleQuerySchema }),
  AssessmentCycleController.currentActive,
);
assessmentCycleRoutes.get(
  '/review/current',
  authorize('assessmentCycle.read'),
  validateRequest({ query: currentCycleQuerySchema }),
  AssessmentCycleController.currentInReview,
);
assessmentCycleRoutes.post(
  '/',
  authorize('assessmentCycle.create'),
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
  validateRequest({ params: idParamSchema, body: updateAssessmentCycleSchema }),
  AssessmentCycleController.update,
);
assessmentCycleRoutes.delete(
  '/:id',
  authorize('assessmentCycle.delete'),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.remove,
);
assessmentCycleRoutes.patch(
  '/:id/activate',
  authorize('assessmentCycle.publish'),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.activate,
);
assessmentCycleRoutes.patch(
  '/:id/start-review',
  authorize('assessmentCycle.publish'),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.startReview,
);
assessmentCycleRoutes.patch(
  '/:id/close',
  authorize('assessmentCycle.close'),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.close,
);
assessmentCycleRoutes.patch(
  '/:id/cancel',
  authorize('assessmentCycle.cancel'),
  validateRequest({ params: idParamSchema }),
  AssessmentCycleController.cancel,
);
