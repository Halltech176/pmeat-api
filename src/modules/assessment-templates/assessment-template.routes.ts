import { Router } from 'express';
import { RoleNames } from '../../common/constants/app.constants';
import { requireRoles } from '../../common/guards/role.guard';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { authorize } from '../../common/middlewares/authorize.middleware';
import { idempotency } from '../../common/middlewares/idempotency.middleware';
import { idParamSchema, validateRequest } from '../../common/middlewares/validate.middleware';
import { AssessmentTemplateController } from './assessment-template.controller';
import {
  createAssessmentTemplateQuestionsSchema,
  createAssessmentTemplateSectionSchema,
  createAssessmentTemplateSchema,
  listAssessmentTemplatesQuerySchema,
  updateAssessmentTemplateQuestionSchema,
  updateAssessmentTemplateSectionSchema,
  updateAssessmentTemplateSchema,
} from './assessment-template.dto';

export const assessmentTemplateRoutes = Router();

assessmentTemplateRoutes.use(authenticate);
assessmentTemplateRoutes.get(
  '/',
  authorize('assessmentTemplate.read'),
  validateRequest({ query: listAssessmentTemplatesQuerySchema }),
  AssessmentTemplateController.list,
);
assessmentTemplateRoutes.post(
  '/',
  authorize('assessmentTemplate.create'),
  requireRoles(RoleNames.ADMIN),
  idempotency,
  validateRequest({ body: createAssessmentTemplateSchema }),
  AssessmentTemplateController.create,
);
assessmentTemplateRoutes.get(
  '/:id',
  authorize('assessmentTemplate.read'),
  validateRequest({ params: idParamSchema }),
  AssessmentTemplateController.getById,
);
assessmentTemplateRoutes.patch(
  '/:id',
  authorize('assessmentTemplate.update'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema, body: updateAssessmentTemplateSchema }),
  AssessmentTemplateController.update,
);
assessmentTemplateRoutes.delete(
  '/:id',
  authorize('assessmentTemplate.delete'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentTemplateController.remove,
);
assessmentTemplateRoutes.post(
  '/:id/activate',
  authorize('assessmentTemplate.activate'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentTemplateController.activate,
);
assessmentTemplateRoutes.post(
  '/:id/draft',
  authorize('assessmentTemplate.deactivate'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentTemplateController.moveToDraft,
);
assessmentTemplateRoutes.post(
  '/:id/deactivate',
  authorize('assessmentTemplate.deactivate'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentTemplateController.moveToDraft,
);
assessmentTemplateRoutes.post(
  '/:id/clone',
  authorize('assessmentTemplate.clone'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentTemplateController.clone,
);
assessmentTemplateRoutes.post(
  '/:id/sections',
  authorize('assessmentTemplate.update'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema, body: createAssessmentTemplateSectionSchema }),
  AssessmentTemplateController.addSection,
);
assessmentTemplateRoutes.patch(
  '/sections/:id',
  authorize('assessmentTemplate.update'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema, body: updateAssessmentTemplateSectionSchema }),
  AssessmentTemplateController.updateSection,
);
assessmentTemplateRoutes.delete(
  '/sections/:id',
  authorize('assessmentTemplate.delete'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentTemplateController.deleteSection,
);
assessmentTemplateRoutes.post(
  '/sections/:id/questions',
  authorize('assessmentTemplate.update'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema, body: createAssessmentTemplateQuestionsSchema }),
  AssessmentTemplateController.addQuestion,
);
assessmentTemplateRoutes.patch(
  '/questions/:id',
  authorize('assessmentTemplate.update'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema, body: updateAssessmentTemplateQuestionSchema }),
  AssessmentTemplateController.updateQuestion,
);
assessmentTemplateRoutes.delete(
  '/questions/:id',
  authorize('assessmentTemplate.delete'),
  requireRoles(RoleNames.ADMIN),
  validateRequest({ params: idParamSchema }),
  AssessmentTemplateController.deleteQuestion,
);
