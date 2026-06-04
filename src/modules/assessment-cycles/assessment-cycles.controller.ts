import { Request, Response } from 'express';
import { UnprocessableError } from '../../common/errors/http.errors';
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

function resolveRegionId(req: Request): string {
  const regionId =
    typeof req.query.regionId === 'string' ? req.query.regionId : req.currentUser?.regionId;
  if (!regionId) throw UnprocessableError('regionId is required');
  return regionId;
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

  remove: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentCycle(
        await AssessmentCycleService.deleteAssessmentCycle(req.params.id, actorId(req)),
      ),
    }),
  ),

  activate: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentCycle(
        await AssessmentCycleService.activateAssessmentCycle(req.params.id, actorId(req)),
      ),
    }),
  ),

  startReview: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentCycle(
        await AssessmentCycleService.startAssessmentCycleReview(req.params.id, actorId(req)),
      ),
    }),
  ),

  close: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentCycle(
        await AssessmentCycleService.closeAssessmentCycle(req.params.id, actorId(req)),
      ),
    }),
  ),

  cancel: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentCycle(
        await AssessmentCycleService.cancelAssessmentCycle(req.params.id, actorId(req)),
      ),
    }),
  ),

  currentActive: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentCycle(
        await AssessmentCycleService.getCurrentActiveAssessmentCycle(resolveRegionId(req)),
      ),
    }),
  ),

  currentInReview: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentCycle(
        await AssessmentCycleService.getCurrentInReviewAssessmentCycle(resolveRegionId(req)),
      ),
    }),
  ),
};
