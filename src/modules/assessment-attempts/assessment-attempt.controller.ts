import { Request, Response } from 'express';
import { ApiResponse } from '../../common/responses/api.response';
import { asyncWrapper } from '../../common/utils/app.utils';
import {
  serializeAssessmentAttempt,
  serializeAssessmentAttempts,
} from './assessment-attempt.serializer';
import { AssessmentAttemptService } from './assessment-attempt.service';

function scope(req: Request) {
  return {
    actorId: req.currentUser?.id ?? '',
    actorRoles: req.currentUserRoleNames,
    regionId: req.currentUser?.regionId,
  };
}

export const AssessmentAttemptController = {
  start: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      data: serializeAssessmentAttempt(
        await AssessmentAttemptService.startAssessmentAttempt(req.body, scope(req)),
      ),
    }),
  ),

  myAttempts: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentAttemptService.getMyAttempts(req.query, scope(req));
    return ApiResponse.success(res, {
      data: serializeAssessmentAttempts(result.data),
      meta: result.meta,
    });
  }),

  myAttemptById: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentAttempt(
        await AssessmentAttemptService.getMyAttemptById(req.params.id, scope(req)),
      ),
    }),
  ),

  saveResponses: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentAttempt(
        await AssessmentAttemptService.saveResponses(req.params.id, req.body, scope(req)),
      ),
    }),
  ),

  submit: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentAttempt(
        await AssessmentAttemptService.submitAttempt(req.params.id, scope(req)),
      ),
    }),
  ),
  review: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentAttempt(
        await AssessmentAttemptService.reviewAssessmentAttempt(req.params.id, req.body, scope(req)),
      ),
    }),
  ),
  aggregation: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: await AssessmentAttemptService.getFeedbackAggregation(req.params.id, scope(req)),
    }),
  ),
  progress: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: await AssessmentAttemptService.getCycleProgress(req.params.id, scope(req)),
    }),
  ),

  list: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentAttemptService.getAssessmentAttempts(req.query, scope(req));
    return ApiResponse.success(res, {
      data: serializeAssessmentAttempts(result.data),
      meta: result.meta,
    });
  }),

  getById: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: serializeAssessmentAttempt(
        await AssessmentAttemptService.getAssessmentAttemptById(req.params.id, scope(req)),
      ),
    }),
  ),
};
