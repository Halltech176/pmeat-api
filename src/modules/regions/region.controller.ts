import { Request, Response } from 'express';
import { asyncWrapper } from '../../common/utils/app.utils';
import { ApiResponse } from '../../common/responses/api.response';
import { RegionService } from './region.service';
export const RegionController = {
  list: asyncWrapper(async (_req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Regions retrieved successfully.',
      data: await RegionService.getRegions(),
    }),
  ),
  getById: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Region details retrieved successfully.',
      data: await RegionService.getRegionById(req.params.id),
    }),
  ),
  create: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message: 'Region created successfully.',
      data: await RegionService.createRegion(req.body as { name: string; code: string }),
    }),
  ),
  update: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Region updated successfully.',
      data: await RegionService.updateRegion(
        req.params.id,
        req.body as { name?: string; code?: string },
      ),
    }),
  ),
};
