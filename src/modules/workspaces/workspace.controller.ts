import { Request, Response } from 'express';
import { ApiResponse } from '../../common/responses/api.response';
import { asyncWrapper } from '../../common/utils/app.utils';
import { WorkspaceService } from './workspace.service';

export const WorkspaceController = {
  me: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Your work queue retrieved successfully.',
      data: await WorkspaceService.getForMe({
        actorId: req.currentUser?.id ?? '',
        actorRoles: req.currentUserRoleNames,
        regionId: req.currentUser?.regionId,
      }),
    }),
  ),
};
