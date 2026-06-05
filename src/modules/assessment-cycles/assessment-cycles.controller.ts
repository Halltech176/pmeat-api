import { Request, Response } from 'express';
import { ApiResponse } from '../../common/responses/api.response';
import { asyncWrapper } from '../../common/utils/app.utils';
import {
  serializeAssessmentCycle,
  serializeAssessmentCycles,
} from './assessment-cycles.serializer';
import { AssessmentCycleService } from './assessment-cycles.service';

function actorId(req: Request): string {
  return req.currentUser?.id ?? '';
}

export const AssessmentCycleController = {
  list: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentCycleService.getAssessmentCycles(req.query);
    return ApiResponse.success(res, {
      data: serializeAssessmentCycles(result.data),
      meta: result.meta,
    });
  }),

  getById: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentCycle(
        await AssessmentCycleService.getAssessmentCycleById(req.params.id),
      ),
    }),
  ),

  activeForMe: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentCycleService.getActiveAssessmentCyclesForUser({
      actorId: actorId(req),
      actorRoles: req.currentUserRoleNames,
      regionId: req.currentUser?.regionId,
    });
    return ApiResponse.success(res, {
      data: serializeAssessmentCycles(result.data),
      meta: result.meta,
    });
  }),

  create: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      data: serializeAssessmentCycle(
        await AssessmentCycleService.createAssessmentCycle(req.body, actorId(req)),
      ),
    }),
  ),

  update: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentCycle(
        await AssessmentCycleService.updateAssessmentCycle(req.params.id, req.body, actorId(req)),
      ),
    }),
  ),

  publish: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentCycle(
        await AssessmentCycleService.publishAssessmentCycle(req.params.id, actorId(req)),
      ),
    }),
  ),

  cancel: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentCycle(
        await AssessmentCycleService.cancelAssessmentCycle(req.params.id, req.body, actorId(req)),
      ),
    }),
  ),

  complete: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentCycle(
        await AssessmentCycleService.completeAssessmentCycle(req.params.id, actorId(req)),
      ),
    }),
  ),

  remove: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentCycle(
        await AssessmentCycleService.deleteAssessmentCycle(req.params.id, actorId(req)),
      ),
    }),
  ),
};
