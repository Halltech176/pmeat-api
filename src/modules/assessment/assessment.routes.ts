import { Router } from 'express';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import {
  idParamSchema,
  listQuerySchema,
  validateRequest,
} from '../../common/middlewares/validate.middleware';
import { idempotency } from '../../common/middlewares/idempotency.middleware';
import { AssessmentController } from './assessment.controller';
import { createAssessmentSchema, updateAssessmentSchema } from './assessment.dto';

export const assessmentRoutes = Router();

assessmentRoutes.use(authenticate);
assessmentRoutes.get(
  '/',
  authorize('assessment.read'),
  validateRequest({ query: listQuerySchema }),
  AssessmentController.list,
);
assessmentRoutes.get(
  '/:id',
  authorize('assessment.read'),
  validateRequest({ params: idParamSchema }),
  AssessmentController.getById,
);
assessmentRoutes.post(
  '/',
  authorize('assessment.create'),
  idempotency,
  validateRequest({ body: createAssessmentSchema }),
  AssessmentController.create,
);
assessmentRoutes.patch(
  '/:id',
  authorize('assessment.update'),
  validateRequest({ params: idParamSchema, body: updateAssessmentSchema }),
  AssessmentController.update,
);
assessmentRoutes.delete(
  '/:id',
  authorize('assessment.delete'),
  validateRequest({ params: idParamSchema }),
  AssessmentController.remove,
);
