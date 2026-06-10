import { Router } from 'express';
import { RoleNames } from '../../common/constants/app.constants';
import { requireRoles } from '../../common/guards/role.guard';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { idempotency } from '../../common/middlewares/idempotency.middleware';
import { idParamSchema, validateRequest } from '../../common/middlewares/validate.middleware';
import { AssessmentAttemptController } from './assessment-attempt.controller';
import {
  answerAiFollowUpSchema,
  followUpParamSchema,
  listAssessmentAttemptsQuerySchema,
  saveAssessmentResponsesSchema,
  startAssessmentAttemptSchema,
  supervisorReviewSchema,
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
assessmentAttemptRoutes.patch(
  '/:id/follow-up-responses/:followUpId',
  authorize('assessmentAttempt.update'),
  validateRequest({ params: followUpParamSchema, body: answerAiFollowUpSchema }),
  AssessmentAttemptController.answerFollowUp,
);
assessmentAttemptRoutes.post(
  '/:id/submit',
  authorize('assessmentAttempt.submit'),
  validateRequest({ params: idParamSchema }),
  AssessmentAttemptController.submit,
);
assessmentAttemptRoutes.post(
  '/:id/review',
  authorize('assessmentAttempt.review'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ params: idParamSchema, body: supervisorReviewSchema }),
  AssessmentAttemptController.review,
);
assessmentAttemptRoutes.get(
  '/cycle/:id/aggregation',
  authorize('assessmentAttempt.aggregate'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ params: idParamSchema }),
  AssessmentAttemptController.aggregation,
);
assessmentAttemptRoutes.get(
  '/cycle/:id/progress',
  authorize('assessmentAttempt.progress'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ params: idParamSchema }),
  AssessmentAttemptController.progress,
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
