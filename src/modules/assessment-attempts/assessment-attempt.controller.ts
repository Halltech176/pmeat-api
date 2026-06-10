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
      message: 'Assessment attempt started successfully.',
      data: serializeAssessmentAttempt(
        await AssessmentAttemptService.startAssessmentAttempt(req.body, scope(req)),
      ),
    }),
  ),

  myAttempts: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentAttemptService.getMyAttempts(req.query, scope(req));
    return ApiResponse.success(res, {
      message: 'Your assessment attempts retrieved successfully.',
      data: serializeAssessmentAttempts(result.data),
      meta: result.meta,
    });
  }),

  myAttemptById: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Your assessment attempt details retrieved successfully.',
      data: serializeAssessmentAttempt(
        await AssessmentAttemptService.getMyAttemptById(req.params.id, scope(req)),
      ),
    }),
  ),

  saveResponses: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment responses saved successfully.',
      data: serializeAssessmentAttempt(
        await AssessmentAttemptService.saveResponses(req.params.id, req.body, scope(req)),
        { compact: true },
      ),
    }),
  ),

  answerFollowUp: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'AI follow-up response saved successfully.',
      data: serializeAssessmentAttempt(
        await AssessmentAttemptService.answerAiFollowUp(
          req.params.id,
          req.params.followUpId,
          req.body,
          scope(req),
        ),
        { compact: true },
      ),
    }),
  ),

  submit: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment submitted successfully.',
      data: serializeAssessmentAttempt(
        await AssessmentAttemptService.submitAttempt(req.params.id, scope(req)),
        { compact: true },
      ),
    }),
  ),
  review: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment review saved successfully.',
      data: serializeAssessmentAttempt(
        await AssessmentAttemptService.reviewAssessmentAttempt(req.params.id, req.body, scope(req)),
        { compact: true },
      ),
    }),
  ),
  aggregation: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment feedback aggregation retrieved successfully.',
      data: await AssessmentAttemptService.getFeedbackAggregation(req.params.id, scope(req)),
    }),
  ),
  progress: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle progress retrieved successfully.',
      data: await AssessmentAttemptService.getCycleProgress(req.params.id, scope(req)),
    }),
  ),

  list: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentAttemptService.getAssessmentAttempts(req.query, scope(req));
    return ApiResponse.success(res, {
      message: 'Assessment attempts retrieved successfully.',
      data: serializeAssessmentAttempts(result.data),
      meta: result.meta,
    });
  }),

  getById: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment attempt details retrieved successfully.',
      data: serializeAssessmentAttempt(
        await AssessmentAttemptService.getAssessmentAttemptById(req.params.id, scope(req)),
      ),
    }),
  ),
};
