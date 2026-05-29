import { Request, Response } from 'express';
import { asyncWrapper } from '../../common/utils/app.utils';
import { ApiResponse } from '../../common/responses/api.response';
import { PermissionService } from './permission.service';
export const PermissionController = {
  list: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: req.query.module
        ? 'Module permissions retrieved successfully.'
        : 'Permissions retrieved successfully.',
      data: req.query.module
        ? await PermissionService.getPermissionsByModule(String(req.query.module))
        : await PermissionService.getAllPermissions(),
    }),
  ),
  getById: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Permission details retrieved successfully.',
      data: await PermissionService.getPermissionById(req.params.id),
    }),
  ),
  create: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message: 'Permission created successfully.',
      data: await PermissionService.createPermission(req.body),
    }),
  ),
};
