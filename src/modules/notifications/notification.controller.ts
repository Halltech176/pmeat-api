import { Request, Response } from 'express';
import { ApiResponse } from '../../common/responses/api.response';
import { asyncWrapper } from '../../common/utils/app.utils';
import { NotificationService } from './notification.service';

function currentUserId(req: Request): string {
  return req.currentUser?.id ?? '';
}

export const NotificationController = {
  listMine: asyncWrapper(async (req: Request, res: Response) => {
    const result = await NotificationService.getMine(currentUserId(req), req.query);
    return ApiResponse.success(res, {
      data: result.data,
      meta: result.meta,
    });
  }),

  summary: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: await NotificationService.getSummary(
        req.query.userId as string | undefined,
        {
          actorId: currentUserId(req),
          actorRoles: req.currentUserRoleNames,
        },
      ),
    }),
  ),

  markRead: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: await NotificationService.markRead(currentUserId(req), req.body.ids as string[]),
    }),
  ),

  markAllRead: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: await NotificationService.markAllRead(currentUserId(req)),
    }),
  ),

  deleteMine: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: await NotificationService.deleteMine(currentUserId(req), req.params.id),
    }),
  ),
};
