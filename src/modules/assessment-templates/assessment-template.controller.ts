import { Request, Response } from 'express';
import { ApiResponse } from '../../common/responses/api.response';
import { asyncWrapper } from '../../common/utils/app.utils';
import {
  serializeAssessmentTemplate,
  serializeAssessmentTemplates,
} from './assessment-template.serializer';
import { AssessmentTemplateService } from './assessment-template.service';

function actorId(req: Request): string {
  return req.currentUser?.id ?? '';
}

export const AssessmentTemplateController = {
  list: asyncWrapper(async (req: Request, res: Response) => {
    const result = await AssessmentTemplateService.getAssessmentTemplates(req.query);
    return ApiResponse.success(res, {
      message: 'Assessment templates retrieved successfully.',
      data: serializeAssessmentTemplates(result.data),
      meta: result.meta,
    });
  }),

  getById: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment template details retrieved successfully.',
      data: serializeAssessmentTemplate(
        await AssessmentTemplateService.getAssessmentTemplateById(req.params.id),
      ),
    }),
  ),

  create: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message: 'Assessment template created successfully.',
      data: serializeAssessmentTemplate(
        await AssessmentTemplateService.createAssessmentTemplate(req.body, actorId(req)),
      ),
    }),
  ),

  update: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment template updated successfully.',
      data: serializeAssessmentTemplate(
        await AssessmentTemplateService.updateAssessmentTemplate(
          req.params.id,
          req.body,
          actorId(req),
        ),
      ),
    }),
  ),

  activate: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment template activated successfully.',
      data: serializeAssessmentTemplate(
        await AssessmentTemplateService.activateAssessmentTemplate(req.params.id, actorId(req)),
        { includeStructure: false },
      ),
    }),
  ),

  moveToDraft: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment template moved back to draft successfully.',
      data: serializeAssessmentTemplate(
        await AssessmentTemplateService.moveAssessmentTemplateToDraft(req.params.id, actorId(req)),
        { includeStructure: false },
      ),
    }),
  ),

  clone: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message: 'Assessment template cloned successfully.',
      data: serializeAssessmentTemplate(
        await AssessmentTemplateService.cloneAssessmentTemplate(req.params.id, actorId(req)),
      ),
    }),
  ),

  addSection: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message: 'Assessment template section added successfully.',
      data: serializeAssessmentTemplate(
        await AssessmentTemplateService.addSection(req.params.id, req.body, actorId(req)),
      ),
    }),
  ),

  updateSection: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment template section updated successfully.',
      data: serializeAssessmentTemplate(
        await AssessmentTemplateService.updateSection(req.params.id, req.body, actorId(req)),
      ),
    }),
  ),

  deleteSection: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment template section deleted successfully.',
      data: serializeAssessmentTemplate(
        await AssessmentTemplateService.deleteSection(req.params.id, actorId(req)),
      ),
    }),
  ),

  addQuestion: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message: 'Assessment template question added successfully.',
      data: serializeAssessmentTemplate(
        await AssessmentTemplateService.addQuestion(req.params.id, req.body, actorId(req)),
      ),
    }),
  ),

  updateQuestion: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment template question updated successfully.',
      data: serializeAssessmentTemplate(
        await AssessmentTemplateService.updateQuestion(req.params.id, req.body, actorId(req)),
      ),
    }),
  ),

  deleteQuestion: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment template question deleted successfully.',
      data: serializeAssessmentTemplate(
        await AssessmentTemplateService.deleteQuestion(req.params.id, actorId(req)),
      ),
    }),
  ),

  remove: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Assessment template deleted successfully.',
      data: serializeAssessmentTemplate(
        await AssessmentTemplateService.deleteAssessmentTemplate(req.params.id, actorId(req)),
      ),
    }),
  ),
};
