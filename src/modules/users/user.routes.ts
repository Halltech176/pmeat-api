import { Router } from 'express';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { requireRoles } from '../../common/guards/role.guard';
import { RoleNames } from '../../common/constants/app.constants';
import { idParamSchema, validateRequest } from '../../common/middlewares/validate.middleware';
import { idempotency } from '../../common/middlewares/idempotency.middleware';
import { UserController } from './user.controller';
import {
  assignPmSchema,
  assignRolesSchema,
  assignSupervisorSchema,
  affiliationListQuerySchema,
  createUserSchema,
  onboardUsersSchema,
  resendInviteSchema,
  stakeholderListQuerySchema,
  updateUserSchema,
  userListQuerySchema,
} from './user.dto';
export const userRoutes = Router();

userRoutes.get('/me', authenticate, UserController.me);
userRoutes.get(
  '/',
  authenticate,
  authorize('users.read'),
  validateRequest({ query: userListQuerySchema }),
  UserController.list,
);
userRoutes.get(
  '/scoped',
  authenticate,
  authorize('users.read'),
  validateRequest({ query: userListQuerySchema }),
  UserController.listScoped,
);
userRoutes.get(
  '/stakeholders',
  authenticate,
  authorize('users.read'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ query: stakeholderListQuerySchema }),
  UserController.listStakeholders,
);
userRoutes.get(
  '/:id/affiliations',
  authenticate,
  authorize('users.read'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ params: idParamSchema, query: affiliationListQuerySchema }),
  UserController.affiliations,
);
userRoutes.get(
  '/:id',
  authenticate,
  authorize('users.read'),
  validateRequest({ params: idParamSchema }),
  UserController.getById,
);
userRoutes.post(
  '/',
  authenticate,
  authorize('users.create'),
  idempotency,
  validateRequest({ body: createUserSchema }),
  UserController.create,
);
userRoutes.post(
  '/onboard',
  authenticate,
  authorize('users.onboard'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR, RoleNames.PM),
  idempotency,
  validateRequest({ body: onboardUsersSchema }),
  UserController.onboard,
);
userRoutes.post(
  '/:id/resend-invite',
  authenticate,
  authorize('users.onboard'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR, RoleNames.PM),
  validateRequest({ params: idParamSchema, body: resendInviteSchema }),
  UserController.resendInvite,
);
userRoutes.patch(
  '/:id',
  authenticate,
  authorize('users.update'),
  validateRequest({ params: idParamSchema, body: updateUserSchema }),
  UserController.update,
);
userRoutes.patch(
  '/:id/suspend',
  authenticate,
  authorize('users.update'),
  validateRequest({ params: idParamSchema }),
  UserController.suspend,
);
userRoutes.patch(
  '/:id/reactivate',
  authenticate,
  authorize('users.update'),
  validateRequest({ params: idParamSchema }),
  UserController.reactivate,
);
userRoutes.post(
  '/pm-assignments',
  authenticate,
  authorize('users.assignPm'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ body: assignPmSchema }),
  UserController.assignPm,
);
userRoutes.delete(
  '/pm-assignments',
  authenticate,
  authorize('users.assignPm'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR),
  validateRequest({ body: assignPmSchema }),
  UserController.unassignPm,
);
userRoutes.delete(
  '/:id',
  authenticate,
  authorize('users.delete'),
  validateRequest({ params: idParamSchema }),
  UserController.remove,
);
userRoutes.get(
  '/:id/assigned-users',
  authenticate,
  authorize('users.read'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR, RoleNames.PM),
  validateRequest({ params: idParamSchema }),
  UserController.assignedUsers,
);
userRoutes.get(
  '/:id/assigned-pms',
  authenticate,
  authorize('users.read'),
  requireRoles(RoleNames.ADMIN, RoleNames.SUPERVISOR, RoleNames.PM),
  validateRequest({ params: idParamSchema }),
  UserController.assignedPms,
);
userRoutes.post(
  '/:id/roles',
  authenticate,
  authorize('roles.manage'),
  validateRequest({ params: idParamSchema, body: assignRolesSchema }),
  UserController.assignRoles,
);
userRoutes.patch(
  '/:id/supervisor',
  authenticate,
  authorize('users.assignSupervisor'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema, body: assignSupervisorSchema }),
  UserController.assignSupervisor,
);

userRoutes.delete(
  '/:id/supervisor',
  authenticate,
  authorize('users.assignSupervisor'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  UserController.unassignSupervisor,
);
