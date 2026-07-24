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
  assessmentCycleReportQuerySchema,
  followUpParamSchema,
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
assessmentAttemptRoutes.get(
  '/reports/stats',
  authorize('assessmentAttempt.progress'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ query: assessmentCycleReportQuerySchema }),
  AssessmentAttemptController.cycleReportStats,
);
assessmentAttemptRoutes.get(
  '/reports/:id/stats',
  authorize('assessmentAttempt.progress'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ params: idParamSchema, query: listAssessmentAttemptsQuerySchema }),
  AssessmentAttemptController.cycleReportDetailsStats,
);
assessmentAttemptRoutes.get(
  '/reports/:id',
  authorize('assessmentAttempt.progress'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ params: idParamSchema, query: listAssessmentAttemptsQuerySchema }),
  AssessmentAttemptController.cycleReportDetails,
);
assessmentAttemptRoutes.get(
  '/reports',
  authorize('assessmentAttempt.progress'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ query: assessmentCycleReportQuerySchema }),
  AssessmentAttemptController.cycleReports,
);
assessmentAttemptRoutes.get(
  '/cycle/:id/summary',
  authorize('assessmentAttempt.progress'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ params: idParamSchema, query: listAssessmentAttemptsQuerySchema }),
  AssessmentAttemptController.summary,
);
assessmentAttemptRoutes.get(
  '/cycle/:id',
  authorize('assessmentAttempt.progress'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ params: idParamSchema, query: listAssessmentAttemptsQuerySchema }),
  AssessmentAttemptController.cycleRoster,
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
  validateRequest({ query: listAssessmentAttemptsQuerySchema }),
  AssessmentAttemptController.list,
);
assessmentAttemptRoutes.get(
  '/:id',
  authorize('assessmentAttempt.read'),
  validateRequest({ params: idParamSchema }),
  AssessmentAttemptController.getById,
);
assessmentAttemptRoutes.get(
  '/:id/result-breakdown',
  authorize('assessmentAttempt.read'),
  validateRequest({ params: idParamSchema }),
  AssessmentAttemptController.resultBreakdown,
);
