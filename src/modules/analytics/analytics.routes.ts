import { Router } from 'express';
import { RoleNames } from '../../common/constants/app.constants';
import { requireRoles } from '../../common/guards/role.guard';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { AnalyticsController } from './analytics.controller';

export const analyticsRoutes = Router();
analyticsRoutes.use(authenticate);
analyticsRoutes.get(
  '/pm/me',
  authorize('analytics.read'),
  requireRoles(RoleNames.PM),
  AnalyticsController.pmOverview,
);
analyticsRoutes.get(
  '/supervisor/portfolio',
  authorize('analytics.read'),
  requireRoles(RoleNames.SUPERVISOR),
  AnalyticsController.supervisorPortfolio,
);
analyticsRoutes.get(
  '/admin/overview',
  authorize('analytics.read'),
  requireRoles(RoleNames.ADMIN),
  AnalyticsController.adminOverview,
);
