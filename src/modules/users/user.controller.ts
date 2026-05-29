import { Request, Response } from 'express';
import { RoleNames } from '../../common/constants/app.constants';
import { asyncWrapper } from '../../common/utils/app.utils';
import { ApiResponse } from '../../common/responses/api.response';
import { UserService } from './user.service';

type UserResponse = {
  firstName?: string;
  lastName?: string;
  roles?: string[];
};

const internalRoles = new Set<string>([RoleNames.ADMIN, RoleNames.SUPERVISOR, RoleNames.PM]);
const externalRoles = new Set<string>([RoleNames.PARTNER, RoleNames.LCI, 'BA']);

function fullName(user: UserResponse): string {
  return [user.firstName, user.lastName].filter(Boolean).join(' ') || 'The user';
}

function createUserMessage(user: UserResponse): string {
  return `${fullName(user)} has been added successfully.`;
}

function onboardUserMessage(user: UserResponse): string {
  const roles = user.roles ?? [];
  const hasInternalRole = roles.some((role) => internalRoles.has(role));
  const hasExternalRole = roles.some((role) => externalRoles.has(role));

  if (hasInternalRole && !hasExternalRole) {
    return `${fullName(user)} has been invited to join your internal PMEAT workspace.`;
  }

  if (hasExternalRole && !hasInternalRole) {
    return `${fullName(user)} has been invited to share partner feedback with your PMEAT team.`;
  }

  return `${fullName(user)} has been invited to PMEAT.`;
}

export const UserController = {
  list: asyncWrapper(async (req: Request, res: Response) => {
    const result = await UserService.getUsers(
      req.query,
      req.currentUserRoleNames?.includes(RoleNames.ADMIN) ? RoleNames.ADMIN : req.currentUserRole,
    );
    return ApiResponse.success(res, {
      message: 'Users retrieved successfully.',
      data: result.data,
      meta: result.meta,
    });
  }),
  getById: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'User details retrieved successfully.',
      data: await UserService.getUserById(req.params.id),
    }),
  ),
  create: asyncWrapper(async (req: Request, res: Response) => {
    const user = await UserService.createUser(
      req.body,
      req.currentUser?.id.toString(),
      req.currentUserRole,
    );

    return ApiResponse.created(res, {
      message: createUserMessage(user),
      data: user,
    });
  }),
  onboard: asyncWrapper(async (req: Request, res: Response) => {
    const user = await UserService.onboardUser(
      req.body,
      req.currentUser?.id.toString() ?? '',
      req.currentUserRole ?? RoleNames.ADMIN,
    );

    return ApiResponse.created(res, {
      message: onboardUserMessage(user),
      data: user,
    });
  }),
  update: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'User updated successfully.',
      data: await UserService.updateUser(req.params.id, req.body),
    }),
  ),
  suspend: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'User access has been suspended.',
      data: await UserService.suspendUser(req.params.id, req.currentUser?.id.toString()),
    }),
  ),
  reactivate: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'User access has been restored.',
      data: await UserService.reactivateUser(req.params.id, req.currentUser?.id.toString()),
    }),
  ),
  remove: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'User removed successfully.',
      data: await UserService.softDeleteUser(req.params.id, req.currentUser?.id.toString()),
    }),
  ),
  assignRoles: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'User roles updated successfully.',
      data: await UserService.assignRolesToUser(
        req.params.id,
        req.body.roleIds as string[],
        req.currentUser?.id.toString(),
      ),
    }),
  ),
};
