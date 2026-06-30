import express, { Application } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { appConfig } from './config';
import { httpLogger } from './common/logging/logger';
import { correlationIdMiddleware } from './common/middlewares/correlation-id.middleware';
import { notFoundMiddleware } from './common/middlewares/not-found.middleware';
import { globalErrorMiddleware } from './common/middlewares/global-error.middleware';
import { authRoutes } from './modules/auth/auth.routes';
import { userRoutes } from './modules/users/user.routes';
import { roleRoutes } from './modules/roles/role.routes';
import { permissionRoutes } from './modules/permissions/permission.routes';
import { regionRoutes } from './modules/regions/region.routes';
import { auditLogRoutes } from './modules/audit-logs/audit-log.routes';
import {
  assessmentCycleRoutes,
  publicAssessmentCycleRoutes,
} from './modules/assessment-cycles/assessment-cycles.routes';
import { assessmentTemplateRoutes } from './modules/assessment-templates/assessment-template.routes';
import { assessmentAttemptRoutes } from './modules/assessment-attempts/assessment-attempt.routes';
import { notificationRoutes } from './modules/notifications/notification.routes';
import { learningResourceRoutes, reportRoutes } from './modules/reports/report.routes';
import { exportRoutes } from './modules/reports/export.routes';
import { analyticsRoutes } from './modules/analytics/analytics.routes';
import { workspaceRoutes } from './modules/workspaces/workspace.routes';
import { fileRoutes } from './modules/files/file.routes';
// PLOP_ROUTE_IMPORT

function serviceInfo() {
  return {
    name: appConfig.name,
    version: appConfig.version,
    environment: appConfig.env,
    api: appConfig.apiPrefix,
    health: '/health',
  };
}

export function createApp(): Application {
  const app = express();
  // Trust one upstream proxy so tunneled/local reverse-proxy traffic keeps the
  // original client IP for rate limiting and audit logging.
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      // origin: appConfig.allowedOrigins,
      origin: true,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-Id', 'Idempotency-Key'],
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(correlationIdMiddleware);
  if (!appConfig.isTest) app.use(httpLogger);
  app.use(
    rateLimit({
      windowMs: appConfig.rateLimit.windowMs,
      max: appConfig.rateLimit.max,
      standardHeaders: true,
      legacyHeaders: false,
      message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests' } },
    }),
  );
  app.get('/health', (_req, res) => {
    res.json({
      success: true,
      message: 'OK',
      data: { name: appConfig.name, version: appConfig.version, env: appConfig.env },
    });
  });
  app.get('/', (_req, res) => {
    res.json({
      success: true,
      message: `Welcome to ${appConfig.name}`,
      data: serviceInfo(),
    });
  });
  const prefix = appConfig.apiPrefix;
  app.get(prefix, (_req, res) => {
    res.json({
      success: true,
      message: `${appConfig.name} API`,
      data: serviceInfo(),
    });
  });
  app.use(prefix + '/auth', authRoutes);
  app.use(prefix + '/users', userRoutes);
  app.use(prefix + '/roles', roleRoutes);
  app.use(prefix + '/permissions', permissionRoutes);
  app.use(prefix + '/regions', regionRoutes);
  app.use(prefix + '/audit-logs', auditLogRoutes);
  app.use(prefix + '/assessment-templates', assessmentTemplateRoutes);
  app.use(prefix + '/assessment-cycles', assessmentCycleRoutes);
  app.use(prefix + '/public/assessment-cycles', publicAssessmentCycleRoutes);
  app.use(prefix + '/assessment-attempts', assessmentAttemptRoutes);
  app.use(prefix + '/notifications', notificationRoutes);
  app.use(prefix + '/reports', reportRoutes);
  app.use(prefix + '/learning-resources', learningResourceRoutes);
  app.use(prefix + '/report-exports', exportRoutes);
  app.use(prefix + '/workspaces', workspaceRoutes);
  app.use(prefix + '/analytics', analyticsRoutes);
  app.use(prefix + '/files', fileRoutes);
  // PLOP_ROUTE_REGISTRATION
  app.use(notFoundMiddleware);
  app.use(globalErrorMiddleware);
  return app;
}
