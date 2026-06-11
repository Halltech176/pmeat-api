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
};
