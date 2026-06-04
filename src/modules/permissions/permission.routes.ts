import { Router } from 'express';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { idParamSchema, validateRequest } from '../../common/middlewares/validate.middleware';
import { createPermissionSchema, permissionQuerySchema } from './permission.dto';
import { PermissionController } from './permission.controller';
export const permissionRoutes = Router();

permissionRoutes.use(authenticate, authorize('permissions.manage'));
permissionRoutes.get(
  '/',
  validateRequest({ query: permissionQuerySchema }),
  PermissionController.list,
);
permissionRoutes.post(
  '/',
  validateRequest({ body: createPermissionSchema }),
  PermissionController.create,
);
permissionRoutes.get(
  '/:id',
  validateRequest({ params: idParamSchema }),
  PermissionController.getById,
);
