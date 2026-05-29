import { Router } from 'express';
import { RegionController } from './region.controller';
import { idParamSchema, validateRequest } from '../../common/middlewares/validate.middleware';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { createRegionSchema, updateRegionSchema } from './region.dto';
export const regionRoutes = Router();
regionRoutes.get('/', RegionController.list);
regionRoutes.get('/:id', validateRequest({ params: idParamSchema }), RegionController.getById);
regionRoutes.post(
  '/',
  authenticate,
  authorize('regions.manage'),
  validateRequest({ body: createRegionSchema }),
  RegionController.create,
);
regionRoutes.patch(
  '/:id',
  authenticate,
  authorize('regions.manage'),
  validateRequest({ params: idParamSchema, body: updateRegionSchema }),
  RegionController.update,
);
