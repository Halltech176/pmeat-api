import { Router } from 'express';
import { RoleNames } from '../../common/constants/app.constants';
import { requireRoles } from '../../common/guards/role.guard';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { idempotency } from '../../common/middlewares/idempotency.middleware';
import { idParamSchema, validateRequest } from '../../common/middlewares/validate.middleware';
import { AssessmentAttemptController } from './assessment-attempt.controller';
import {
  listAssessmentAttemptsQuerySchema,
  saveAssessmentResponsesSchema,
  startAssessmentAttemptSchema,
} from './assessment-attempt.dto';

export const assessmentAttemptRoutes = Router();

assessmentAttemptRoutes.use(authenticate);

assessmentAttemptRoutes.post(
  '/start',
  authorize('assessmentAttempt.create'),
  idempotency,
  validateRequest({ body: startAssessmentAttemptSchema }),
  AssessmentAttemptController.start,
);
assessmentAttemptRoutes.get(
  '/me',
  authorize('assessmentAttempt.read'),
  validateRequest({ query: listAssessmentAttemptsQuerySchema }),
  AssessmentAttemptController.myAttempts,
);
assessmentAttemptRoutes.get(
  '/me/:id',
  authorize('assessmentAttempt.read'),
  validateRequest({ params: idParamSchema }),
  AssessmentAttemptController.myAttemptById,
);
assessmentAttemptRoutes.patch(
  '/:id/responses',
  authorize('assessmentAttempt.update'),
  validateRequest({ params: idParamSchema, body: saveAssessmentResponsesSchema }),
  AssessmentAttemptController.saveResponses,
);
assessmentAttemptRoutes.post(
  '/:id/submit',
  authorize('assessmentAttempt.submit'),
  validateRequest({ params: idParamSchema }),
  AssessmentAttemptController.submit,
);
assessmentAttemptRoutes.get(
  '/',
  authorize('assessmentAttempt.read'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ query: listAssessmentAttemptsQuerySchema }),
  AssessmentAttemptController.list,
);
assessmentAttemptRoutes.get(
  '/:id',
  authorize('assessmentAttempt.read'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ params: idParamSchema }),
  AssessmentAttemptController.getById,
);
