import { Router } from 'express';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { idParamSchema, validateRequest } from '../../common/middlewares/validate.middleware';
import { RoleController } from './role.controller';
import { createRoleSchema, rolePermissionsSchema, updateRoleSchema } from './role.dto';
export const roleRoutes = Router();


roleRoutes.use(authenticate);
roleRoutes.get('/', RoleController.list);
roleRoutes.get('/:id', validateRequest({ params: idParamSchema }), RoleController.getById);
roleRoutes.post(
  '/',
  authorize('roles.manage'),
  validateRequest({ body: createRoleSchema }),
  RoleController.create,
);
roleRoutes.patch(
  '/:id',
  authorize('roles.manage'),
  validateRequest({ params: idParamSchema, body: updateRoleSchema }),
  RoleController.update,
);
roleRoutes.post(
  '/:id/permissions',
  authorize('roles.manage'),
  validateRequest({ params: idParamSchema, body: rolePermissionsSchema }),
  RoleController.addPermissions,
);
roleRoutes.delete(
  '/:id/permissions',
  authorize('roles.manage'),
  validateRequest({ params: idParamSchema, body: rolePermissionsSchema }),
  RoleController.removePermissions,
);
