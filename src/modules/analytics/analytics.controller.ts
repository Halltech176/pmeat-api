import { Request, Response } from 'express';
import { ApiResponse } from '../../common/responses/api.response';
import { asyncWrapper } from '../../common/utils/app.utils';
import { AnalyticsService } from './analytics.service';

function scope(req: Request) {
  return {
    actorId: req.currentUser?.id ?? '',
    actorRoles: req.currentUserRoleNames,
    regionId: req.currentUser?.regionId,
  };
}

export const AnalyticsController = {
  pmOverview: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'PM analytics retrieved successfully.',
      data: await AnalyticsService.getPmOverview(scope(req)),
    }),
  ),
  pmSelfAssessment: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Self-assessment summary retrieved successfully.',
      data: await AnalyticsService.getPmSelfAssessment(req.params.cycleId, scope(req)),
    }),
  ),
  supervisorPortfolio: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Supervisor portfolio analytics retrieved successfully.',
      data: await AnalyticsService.getSupervisorPortfolio(scope(req)),
    }),
  ),
  adminOverview: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Administrative analytics retrieved successfully.',
      data: await AnalyticsService.getAdminOverview(scope(req)),
    }),
  ),
  userStatistics: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'User statistics retrieved successfully.',
      data: await AnalyticsService.getUserStatistics(req.query),
    }),
  ),
  myUserStatistics: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'My user statistics retrieved successfully.',
      data: await AnalyticsService.getMyUserStatistics(scope(req), req.query),
    }),
  ),
  assessmentFlowOverview: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment flow analytics retrieved successfully.',
      data: await AnalyticsService.getAssessmentFlowOverview(req.query),
    }),
  ),
  insightOverview: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Insight analytics retrieved successfully.',
      data: await AnalyticsService.getInsightOverview(req.query),
    }),
  ),
};
