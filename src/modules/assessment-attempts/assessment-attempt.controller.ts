import { Request, Response } from 'express';
import { RoleNames } from '../../common/constants/app.constants';
import { ApiResponse } from '../../common/responses/api.response';
import { asyncWrapper } from '../../common/utils/app.utils';
import {
  serializeAssessmentAttempt,
  serializeAssessmentAttemptResultBreakdown,
  serializeAssessmentAttempts,
} from './assessment-attempt.serializer';
import { AssessmentAttemptService } from './assessment-attempt.service';

function scope(req: Request) {
  return {
    actorId: req.currentUser?.id ?? '',
    actorRoles: req.currentUserRoleNames,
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
  cycleReports: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentAttemptService.getAssessmentCycleReports(req.query, scope(req));
    return ApiResponse.success(res, {
      message: 'Assessment cycle reports retrieved successfully.',
      data: result.data,
      meta: result.meta,
    });
  }),
  cycleReportStats: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Overall assessment cycle report statistics retrieved successfully.',
      data: await AssessmentAttemptService.getAssessmentCycleReportStats(req.query, scope(req)),
    }),
  ),
  cycleReportDetails: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentAttemptService.getAssessmentCycleReportDetails(
      req.params.id,
      req.query,
      scope(req),
    );
    return ApiResponse.success(res, {
      message: 'Assessment cycle report details retrieved successfully.',
      data: result.data,
      meta: result.meta,
    });
  }),
  cycleReportDetailsStats: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle report statistics retrieved successfully.',
      data: await AssessmentAttemptService.getAssessmentCycleReportDetailsStats(
        req.params.id,
        req.query,
        scope(req),
      ),
    }),
  ),
  summary: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment cycle summary retrieved successfully.',
      data: await AssessmentAttemptService.getCycleSummary(req.params.id, req.query, scope(req)),
    }),
  ),
  cycleRoster: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentAttemptService.getCycleRoster(
      req.params.id,
      req.query,
      scope(req),
    );
    return ApiResponse.success(res, {
      message: 'Assessment cycle attempts retrieved successfully.',
      data: result.data,
      meta: result.meta,
    });
  }),

  list: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentAttemptService.getAssessmentAttempts(req.query, scope(req));
    const includeInternal = Boolean(
      req.currentUserRoleNames?.some(
        (role) => role === RoleNames.ADMIN || role === RoleNames.SUPERVISOR,
      ),
    );
    return ApiResponse.success(res, {
      message: 'Assessment attempts retrieved successfully.',
      data: serializeAssessmentAttempts(result.data, {
        includeCycleStructure: false,
        includeInternal,
      }),
      meta: result.meta,
    });
  }),

  getById: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment attempt details retrieved successfully.',
      data: serializeAssessmentAttempt(
        await AssessmentAttemptService.getAssessmentAttemptById(req.params.id, scope(req)),
        {
          includeCycleStructure: true,
          includeResponses: true,
          includeInternal: Boolean(
            req.currentUserRoleNames?.some(
              (role) => role === RoleNames.ADMIN || role === RoleNames.SUPERVISOR,
            ),
          ),
        },
      ),
    }),
  ),
  resultBreakdown: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentAttemptService.getAssessmentAttemptResultBreakdown(
      req.params.id,
      scope(req),
    );
    return ApiResponse.success(res, {
      message: 'Assessment attempt result breakdown retrieved successfully.',
      data: serializeAssessmentAttemptResultBreakdown(result.attempt, {
        stakeholderAssessments: result.stakeholderAssessments,
        stakeholderSummary: result.stakeholderSummary,
        previousAttempt: result.previousAttempt,
        commentaryId: result.commentaryId,
      }),
    });
  }),
};
