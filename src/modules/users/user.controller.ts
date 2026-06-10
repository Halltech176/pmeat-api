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
const externalRoles = new Set<string>([RoleNames.LCI, RoleNames.BA]);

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
    return `${fullName(user)} has been invited to share assessment feedback with your PMEAT team.`;
  }

  return `${fullName(user)} has been invited to PMEAT.`;
}

export const UserController = {
  list: asyncWrapper(async (req: Request, res: Response) => {
    const result = await UserService.getUsers(req.query, {
      actorId: req.currentUser?.id.toString(),
      actorRoles: req.currentUserRoleNames,
    });
    return ApiResponse.success(res, {
      message: 'Users retrieved successfully.',
      data: result.data,
      meta: result.meta,
    });
  }),
  getById: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'User details retrieved successfully.',
      data: await UserService.getUserById(req.params.id, {
        actorId: req.currentUser?.id.toString(),
        actorRoles: req.currentUserRoleNames,
      }),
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
      {
        actorId: req.currentUser?.id.toString() ?? '',
        actorRole: req.currentUserRole ?? RoleNames.ADMIN,
        actorRoles: req.currentUserRoleNames,
        actorRegionId: req.currentUser?.regionId,
      },
    );

    return ApiResponse.created(res, {
      message: onboardUserMessage(user),
      data: user,
    });
  }),
  bulkOnboard: asyncWrapper(async (req: Request, res: Response) => {
    const users = await UserService.bulkOnboardUsers(
      req.body,
      {
        actorId: req.currentUser?.id.toString() ?? '',
        actorRole: req.currentUserRole ?? RoleNames.ADMIN,
        actorRoles: req.currentUserRoleNames,
        actorRegionId: req.currentUser?.regionId,
      },
    );

    return ApiResponse.created(res, {
      message: `${users.length} user${users.length === 1 ? '' : 's'} invited successfully.`,
      data: users,
      meta: { total: users.length },
    });
  }),
  resendInvite: asyncWrapper(async (req: Request, res: Response) => {
    const user = await UserService.resendInvite(req.params.id, req.body, {
      actorId: req.currentUser?.id.toString() ?? '',
      actorRole: req.currentUserRole ?? RoleNames.ADMIN,
      actorRoles: req.currentUserRoleNames,
      actorRegionId: req.currentUser?.regionId,
    });

    return ApiResponse.success(res, {
      message: `Invitation link resent to ${fullName(user)} successfully.`,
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
      message: 'User access has been marked inactive.',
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
  assignSupervisor: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Supervisor assigned successfully.',
      data: await UserService.assignSupervisorToUser(
        req.params.id,
        req.body.supervisorId as string,
        req.currentUser?.id.toString(),
      ),
    }),
  ),
  assignPm: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message: 'User assigned to PM successfully.',
      data: await UserService.assignUserToPm(req.body, {
        actorId: req.currentUser?.id.toString(),
        actorRoles: req.currentUserRoleNames,
      }),
    }),
  ),
  unassignPm: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'PM assignment removed successfully.',
      data: await UserService.unassignUserFromPm(req.body, {
        actorId: req.currentUser?.id.toString(),
        actorRoles: req.currentUserRoleNames,
      }),
    }),
  ),
  assignedUsers: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assigned users retrieved successfully.',
      data: await UserService.getAssignedUsersForPm(req.params.id, {
        actorId: req.currentUser?.id.toString(),
        actorRoles: req.currentUserRoleNames,
      }),
    }),
  ),
  assignedPms: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assigned PMs retrieved successfully.',
      data: await UserService.getPmsForAssignedUser(req.params.id, {
        actorId: req.currentUser?.id.toString(),
        actorRoles: req.currentUserRoleNames,
      }),
    }),
  ),
  unassignSupervisor: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Supervisor assignment removed successfully.',
      data: await UserService.unassignSupervisorFromUser(
        req.params.id,
        req.currentUser?.id.toString(),
      ),
    }),
  ),
};
