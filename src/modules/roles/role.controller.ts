import { Request, Response } from 'express';
import { asyncWrapper } from '../../common/utils/app.utils';
import { ApiResponse } from '../../common/responses/api.response';
import { RoleService } from './role.service';
export const RoleController = {
  list: asyncWrapper(async (_req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Roles retrieved successfully.',
      data: await RoleService.getRoles(),
    }),
  ),
  getById: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Role details retrieved successfully.',
      data: await RoleService.getRoleById(req.params.id),
    }),
  ),
  create: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message: 'Role created successfully.',
      data: await RoleService.createRole(req.body),
    }),
  ),
  update: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Role updated successfully.',
      data: await RoleService.updateRole(req.params.id, req.body),
    }),
  ),
  addPermissions: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Permissions added to the role successfully.',
      data: await RoleService.assignPermissionsToRole(
        req.params.id,
        req.body.permissionIds as string[],
      ),
    }),
  ),
  removePermissions: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Permissions removed from the role successfully.',
      data: await RoleService.removePermissionsFromRole(
        req.params.id,
        req.body.permissionIds as string[],
      ),
    }),
  ),
};
