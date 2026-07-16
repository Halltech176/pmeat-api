import { Request, Response } from 'express';
import { RoleNames } from '../../common/constants/app.constants';
import { asyncWrapper } from '../../common/utils/app.utils';
import { ApiResponse } from '../../common/responses/api.response';
import { UserService } from './user.service';
import { serializeUserProfile } from './user.serializer';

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
  me: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Your profile was retrieved successfully.',
      data: serializeUserProfile(
        await UserService.getMyProfile(req.currentUser?.id.toString() ?? ''),
      ),
    }),
  ),
  list: asyncWrapper(async (req: Request, res: Response) => {
    const result = await UserService.getScopedUsers(req.query, {
      actorId: req.currentUser?.id.toString(),
      actorRoles: req.currentUserRoleNames,
    });
    return ApiResponse.success(res, {
      message: 'Users retrieved successfully.',
      data: result.data,
      meta: result.meta,
    });
  }),
  listScoped: asyncWrapper(async (req: Request, res: Response) => {
    const result = await UserService.getScopedUsers(req.query, {
      actorId: req.currentUser?.id.toString(),
      actorRoles: req.currentUserRoleNames,
    });
    return ApiResponse.success(res, {
      message: 'Scoped users retrieved successfully.',
      data: result.data,
      meta: result.meta,
    });
  }),
  listStakeholders: asyncWrapper(async (req: Request, res: Response) => {
    const result = await UserService.getStakeholders(req.query, {
      actorId: req.currentUser?.id.toString(),
      actorRoles: req.currentUserRoleNames,
    });
    return ApiResponse.success(res, {
      message: 'Stakeholder users retrieved successfully.',
      data: result.data,
      meta: result.meta,
    });
  }),
  affiliations: asyncWrapper(async (req: Request, res: Response) => {
    const result = await UserService.getAffiliations(req.params.id, req.query, {
      actorId: req.currentUser?.id.toString(),
      actorRoles: req.currentUserRoleNames,
    });
    return ApiResponse.success(res, {
      message: 'User affiliations retrieved successfully.',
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
    const isBatch = Array.isArray(req.body);
    const users = await UserService.onboardUsers(req.body, {
      actorId: req.currentUser?.id.toString() ?? '',
      actorRole: req.currentUserRole ?? RoleNames.ADMIN,
      actorRoles: req.currentUserRoleNames,
      actorRegionId: req.currentUser?.regionId,
    });

    return ApiResponse.created(res, {
      message: isBatch
        ? `${users.length} user${users.length === 1 ? '' : 's'} invited successfully.`
        : onboardUserMessage(users[0]),
      data: isBatch ? users : users[0],
      ...(isBatch ? { meta: { total: users.length } } : {}),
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
      data: await UserService.updateUser(req.params.id, req.body, {
        actorId: req.currentUser?.id.toString(),
        actorRole: req.currentUserRole,
        actorRoles: req.currentUserRoleNames,
      }),
    }),
  ),
  suspend: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'User access has been marked inactive.',
      data: await UserService.suspendUser(req.params.id, {
        actorId: req.currentUser?.id.toString(),
        actorRole: req.currentUserRole,
        actorRoles: req.currentUserRoleNames,
      }),
    }),
  ),
  reactivate: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'User access has been restored.',
      data: await UserService.reactivateUser(req.params.id, {
        actorId: req.currentUser?.id.toString(),
        actorRole: req.currentUserRole,
        actorRoles: req.currentUserRoleNames,
      }),
    }),
  ),
  remove: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'User removed successfully.',
      data: await UserService.softDeleteUser(req.params.id, {
        actorId: req.currentUser?.id.toString(),
        actorRole: req.currentUserRole,
        actorRoles: req.currentUserRoleNames,
      }),
    }),
  ),
  assignRoles: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'User roles updated successfully.',
      data: await UserService.assignRolesToUser(req.params.id, req.body.roleIds as string[], {
        actorId: req.currentUser?.id.toString(),
        actorRole: req.currentUserRole,
        actorRoles: req.currentUserRoleNames,
      }),
    }),
  ),
  assignSupervisor: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Supervisor assigned successfully.',
      data: await UserService.assignSupervisorToUser(
        req.params.id,
        req.body.supervisorId as string,
        {
          actorId: req.currentUser?.id.toString(),
          actorRole: req.currentUserRole,
          actorRoles: req.currentUserRoleNames,
        },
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
      data: await UserService.unassignSupervisorFromUser(req.params.id, {
        actorId: req.currentUser?.id.toString(),
        actorRole: req.currentUserRole,
        actorRoles: req.currentUserRoleNames,
      }),
    }),
  ),
};
