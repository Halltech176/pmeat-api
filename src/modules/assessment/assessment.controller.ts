import { Request, Response } from 'express';
import { ApiResponse } from '../../common/responses/api.response';
import { asyncWrapper } from '../../common/utils/app.utils';
import { AssessmentService } from './assessment.service';

export const AssessmentController = {
  list: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentService.getAssessments(req.query);
    return ApiResponse.success(res, { data: result.data, meta: result.meta });
  }),

  getById: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: await AssessmentService.getAssessmentById(req.params.id),
    }),
  ),

  create: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      data: await AssessmentService.createAssessment(req.body),
    }),
  ),

  update: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: await AssessmentService.updateAssessment(req.params.id, req.body),
    }),
  ),

  remove: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      data: await AssessmentService.deleteAssessment(req.params.id),
    }),
  ),
};
