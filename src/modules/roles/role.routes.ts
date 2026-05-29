import { Router } from 'express';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { idParamSchema, validateRequest } from '../../common/middlewares/validate.middleware';
import { RoleController } from './role.controller';
import { createRoleSchema, rolePermissionsSchema, updateRoleSchema } from './role.dto';
export const roleRoutes = Router();
roleRoutes.use(authenticate, authorize('roles.manage'));
roleRoutes.get('/', RoleController.list);
roleRoutes.get('/:id', validateRequest({ params: idParamSchema }), RoleController.getById);
roleRoutes.post('/', validateRequest({ body: createRoleSchema }), RoleController.create);
roleRoutes.patch(
  '/:id',
  validateRequest({ params: idParamSchema, body: updateRoleSchema }),
  RoleController.update,
);
roleRoutes.post(
  '/:id/permissions',
  validateRequest({ params: idParamSchema, body: rolePermissionsSchema }),
  RoleController.addPermissions,
);
roleRoutes.delete(
  '/:id/permissions',
  validateRequest({ params: idParamSchema, body: rolePermissionsSchema }),
  RoleController.removePermissions,
);
