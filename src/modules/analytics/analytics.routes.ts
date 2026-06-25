import { Router } from 'express';
import { RoleNames } from '../../common/constants/app.constants';
import { requireRoles } from '../../common/guards/role.guard';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { validateRequest } from '../../common/middlewares/validate.middleware';
import { AnalyticsController } from './analytics.controller';
import {
  assessmentFlowAnalyticsQuerySchema,
  insightAnalyticsQuerySchema,
  selfAssessmentParamsSchema,
  userAnalyticsQuerySchema,
} from './analytics.dto';

export const analyticsRoutes = Router();
analyticsRoutes.use(authenticate);
analyticsRoutes.get(
  '/pm/me',
  authorize('analytics.read'),
  requireRoles(RoleNames.PM),
  AnalyticsController.pmOverview,
);
analyticsRoutes.get(
  '/pm/self-assessment/:cycleId',
  authorize('analytics.read'),
  requireRoles(RoleNames.PM),
  validateRequest({ params: selfAssessmentParamsSchema }),
  AnalyticsController.pmSelfAssessment,
);
analyticsRoutes.get(
  '/supervisor/portfolio',
  authorize('analytics.read'),
  requireRoles(RoleNames.SUPERVISOR),
  AnalyticsController.supervisorPortfolio,
);
analyticsRoutes.get(
  '/users/me',
  authorize('analytics.read'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR, RoleNames.PM, RoleNames.BA, RoleNames.LCI),
  validateRequest({ query: userAnalyticsQuerySchema }),
  AnalyticsController.myUserStatistics,
);
analyticsRoutes.get(
  '/admin/overview',
  authorize('analytics.read'),
  requireRoles(RoleNames.ADMIN),
  AnalyticsController.adminOverview,
);
analyticsRoutes.get(
  '/admin/users',
  authorize('analytics.read'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ query: userAnalyticsQuerySchema }),
  AnalyticsController.userStatistics,
);
analyticsRoutes.get(
  '/assessment-flows',
  authorize('analytics.read'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR, RoleNames.PM, RoleNames.BA, RoleNames.LCI),
  validateRequest({ query: assessmentFlowAnalyticsQuerySchema }),
  AnalyticsController.assessmentFlowOverview,
);
analyticsRoutes.get(
  '/insights',
  authorize('analytics.read'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR, RoleNames.PM, RoleNames.BA, RoleNames.LCI),
  validateRequest({ query: insightAnalyticsQuerySchema }),
  AnalyticsController.insightOverview,
);
