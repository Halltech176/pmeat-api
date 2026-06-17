import { z } from 'zod';
import { uuidSchema } from '../../common/middlewares/validate.middleware';
import { descriptionSchema, labelSchema } from '../../common/validation/common.schemas';
import { DEFAULT_NARRATIVE_PROMPT } from '../../common/constants/assessment.constants';
import { RoleNames } from '../../common/constants/app.constants';

export const QuestionTypes = [
  'RATING',
  'LINEAR_SCALE',
  'TEXT',
  'BOOLEAN',
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
  'DROPDOWN',
] as const;
export const AcceptedQuestionTypes = [
  'RATING',
  'LINEAR_SCALE',
  'BOOLEAN',
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
  'DROPDOWN',
] as const;
export { DEFAULT_NARRATIVE_PROMPT };
const OptionQuestionTypes = ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'DROPDOWN'] as const;
export const AssessmentTemplateTargetRoles = [RoleNames.PM, RoleNames.BA, RoleNames.LCI] as const;

const orderSchema = z.coerce.number().int().positive();
const scoreSchema = z.coerce.number().int();
export const ResultClassifications = [
  'EXCEPTIONAL',
  'STRONG',
  'DEVELOPING',
  'NEEDS_SUPPORT',
] as const;
const classificationThresholdSchema = z
  .object({
    classification: z.enum(ResultClassifications),
    name: labelSchema.optional(),
    minPercent: z.number().min(0).max(100),
  })
  .strict();
export const classificationThresholdsSchema = z
  .array(classificationThresholdSchema)
  .max(4)
  .refine(
    (items) => new Set(items.map((item) => item.classification)).size === items.length,
    'Each classification may appear only once.',
  );
export const publishableClassificationThresholdsSchema = z
  .array(classificationThresholdSchema)
  .length(4)
  .superRefine((items, ctx) => {
    const byClassification = new Map(items.map((item) => [item.classification, item]));
    for (const classification of ResultClassifications) {
      if (!byClassification.has(classification)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${classification} classification is required.`,
        });
      }
    }
    if (new Set(items.map((item) => item.minPercent)).size !== items.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Classification minimum percentages must be unique.',
      });
    }
    const exceptional = byClassification.get('EXCEPTIONAL')?.minPercent;
    const strong = byClassification.get('STRONG')?.minPercent;
    const developing = byClassification.get('DEVELOPING')?.minPercent;
    const needsSupport = byClassification.get('NEEDS_SUPPORT')?.minPercent;
    if (
      exceptional !== undefined &&
      strong !== undefined &&
      developing !== undefined &&
      needsSupport !== undefined &&
      !(exceptional > strong && strong > developing && developing > needsSupport)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'Thresholds must descend in this order: EXCEPTIONAL, STRONG, DEVELOPING, NEEDS_SUPPORT.',
      });
    }
    if (needsSupport !== undefined && needsSupport !== 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [items.findIndex((item) => item.classification === 'NEEDS_SUPPORT'), 'minPercent'],
        message: 'NEEDS_SUPPORT minPercent must be 0 so every score can be classified.',
      });
    }
    const names = items
      .map((item) => item.name?.trim().toLowerCase())
      .filter((name): name is string => Boolean(name));
    if (new Set(names).size !== names.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Classification display names must be unique.',
      });
    }
  });

const optionShape = {
  id: uuidSchema.optional(),
  label: labelSchema,
  value: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[A-Za-z0-9][A-Za-z0-9_.-]*$/, 'Option value contains unsupported characters'),
  score: scoreSchema,
  order: orderSchema,
};

const optionSchema = z.object(optionShape).strict();

const questionShape = {
  id: uuidSchema.optional(),
  questionText: z.string().trim().min(2).max(500),
  description: descriptionSchema.optional().nullable(),
  helpText: descriptionSchema.optional().nullable(),
  narrativePrompt: descriptionSchema.optional().nullable(),
  requiresNarrative: z.boolean().optional(),
  questionType: z.enum(AcceptedQuestionTypes),
  isRequired: z.boolean().optional().default(true),
  order: orderSchema,
  minScore: z.coerce.number().int().positive().optional(),
  maxScore: z.coerce.number().int().positive().optional(),
  minLabel: labelSchema.optional().nullable(),
  maxLabel: labelSchema.optional().nullable(),
  trueScore: scoreSchema.optional(),
  falseScore: scoreSchema.optional(),
  options: z.array(optionSchema).optional().default([]),
};

function validateOptionRules(
  question: {
    questionType?: QuestionType;
    minScore?: number | null;
    maxScore?: number | null;
    minLabel?: string | null;
    maxLabel?: string | null;
    trueScore?: number | null;
    falseScore?: number | null;
    options?: Array<{ value: string; order: number }>;
  },
  ctx: z.RefinementCtx,
) {
  const options = question.options ?? [];
  if (question.questionType === 'RATING' || question.questionType === 'LINEAR_SCALE') {
    if (question.minScore === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minScore'],
        message: 'Scale questions must define minScore and maxScore.',
      });
    }
    if (question.maxScore === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxScore'],
        message: 'Scale questions must define minScore and maxScore.',
      });
    }
    if (
      question.minScore != null &&
      question.maxScore != null &&
      question.minScore >= question.maxScore
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxScore'],
        message: 'minScore must be less than maxScore.',
      });
    }
    if (question.questionType === 'LINEAR_SCALE' && question.minLabel === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minLabel'],
        message: 'LINEAR_SCALE questions must define minLabel and maxLabel.',
      });
    }
    if (question.questionType === 'LINEAR_SCALE' && question.maxLabel === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxLabel'],
        message: 'LINEAR_SCALE questions must define minLabel and maxLabel.',
      });
    }
  } else if (question.minLabel !== undefined || question.maxLabel !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['minLabel'],
      message: 'minLabel and maxLabel are only allowed for linear-scale questions.',
    });
  } else if (question.minScore !== undefined || question.maxScore !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['minScore'],
      message: 'minScore and maxScore are only allowed for rating or linear-scale questions.',
    });
  }

  if (question.questionType === 'BOOLEAN') {
    const hasTrueScore = question.trueScore !== undefined;
    const hasFalseScore = question.falseScore !== undefined;
    if (hasTrueScore !== hasFalseScore) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasTrueScore ? 'falseScore' : 'trueScore'],
        message: 'BOOLEAN questions must define both trueScore and falseScore together.',
      });
    }
  } else if (question.trueScore !== undefined || question.falseScore !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['trueScore'],
      message: 'trueScore and falseScore are only allowed for boolean questions.',
    });
  }

  if (question.questionType && OptionQuestionTypes.includes(question.questionType as never)) {
    if (options.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['options'],
        message: 'Option questions must define at least two weighted options.',
      });
    }
    const orders = new Set<number>();
    const values = new Set<string>();
    for (const [index, option] of options.entries()) {
      if (orders.has(option.order)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['options', index, 'order'],
          message: 'Option order must be unique within the question.',
        });
      }
      if (values.has(option.value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['options', index, 'value'],
          message: 'Option value must be unique within the question.',
        });
      }
      orders.add(option.order);
      values.add(option.value);
    }
    return;
  }

  if (options.length > 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['options'],
      message: 'Options are only allowed for single-choice or multiple-choice questions.',
    });
  }
}

const questionBaseSchema = z.object(questionShape).strict().superRefine(validateOptionRules);

export const assessmentTemplateSectionSchema = z
  .object({
    id: uuidSchema.optional(),
    title: labelSchema,
    description: descriptionSchema.optional().nullable(),
    order: orderSchema,
    questions: z.array(questionBaseSchema).optional().default([]),
  })
  .strict()
  .superRefine((section, ctx) => {
    const orders = new Set<number>();
    for (const [index, question] of section.questions.entries()) {
      if (orders.has(question.order)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['questions', index, 'order'],
          message: 'Question order must be unique within the section.',
        });
      }
      orders.add(question.order);
    }
  });

export const createAssessmentTemplateSectionSchema = assessmentTemplateSectionSchema;

export const updateAssessmentTemplateSectionSchema = z
  .object({
    title: labelSchema.optional(),
    description: descriptionSchema.optional().nullable(),
    order: orderSchema.optional(),
  })
  .strict();

export const createAssessmentTemplateQuestionSchema = z
  .object({
    questionText: questionShape.questionText,
    description: questionShape.description,
    helpText: questionShape.helpText,
    narrativePrompt: questionShape.narrativePrompt,
    requiresNarrative: questionShape.requiresNarrative,
    questionType: questionShape.questionType,
    isRequired: questionShape.isRequired,
    order: questionShape.order,
    minScore: questionShape.minScore,
    maxScore: questionShape.maxScore,
    minLabel: questionShape.minLabel,
    maxLabel: questionShape.maxLabel,
    trueScore: questionShape.trueScore,
    falseScore: questionShape.falseScore,
    options: questionShape.options,
  })
  .strict()
  .superRefine(validateOptionRules);

export const createAssessmentTemplateQuestionsSchema = z.union([
  createAssessmentTemplateQuestionSchema,
  z.array(createAssessmentTemplateQuestionSchema).min(1),
]);

export const updateAssessmentTemplateQuestionSchema = z
  .object({
    questionText: z.string().trim().min(2).max(500).optional(),
    description: descriptionSchema.optional().nullable(),
    helpText: descriptionSchema.optional().nullable(),
    narrativePrompt: descriptionSchema.optional().nullable(),
    requiresNarrative: z.boolean().optional(),
    questionType: z.enum(AcceptedQuestionTypes).optional(),
    isRequired: z.boolean().optional(),
    order: orderSchema.optional(),
    minScore: z.coerce.number().int().positive().optional(),
    maxScore: z.coerce.number().int().positive().optional(),
    minLabel: labelSchema.optional().nullable(),
    maxLabel: labelSchema.optional().nullable(),
    trueScore: scoreSchema.optional(),
    falseScore: scoreSchema.optional(),
    options: z.array(optionSchema).optional(),
  })
  .strict()
  .superRefine((question, ctx) => {
    const isRating = question.questionType === 'RATING' || question.questionType === 'LINEAR_SCALE';
    const isNonRating =
      question.questionType === 'SINGLE_CHOICE' ||
      question.questionType === 'MULTIPLE_CHOICE' ||
      question.questionType === 'DROPDOWN';

    if (isRating && (question.minScore === undefined || question.maxScore === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minScore'],
        message: 'Scale questions must define minScore and maxScore.',
      });
    }
    if (
      question.questionType === 'LINEAR_SCALE' &&
      (question.minLabel === undefined || question.maxLabel === undefined)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minLabel'],
        message: 'LINEAR_SCALE questions must define minLabel and maxLabel.',
      });
    }
    if (isNonRating && (question.minScore !== undefined || question.maxScore !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minScore'],
        message: 'minScore and maxScore are only allowed for rating or linear-scale questions.',
      });
    }
    if (
      question.questionType !== 'LINEAR_SCALE' &&
      (question.minLabel !== undefined || question.maxLabel !== undefined)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minLabel'],
        message: 'minLabel and maxLabel are only allowed for linear-scale questions.',
      });
    }
    if (question.questionType === 'BOOLEAN') {
      const hasTrueScore = question.trueScore !== undefined;
      const hasFalseScore = question.falseScore !== undefined;
      if (hasTrueScore !== hasFalseScore) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [hasTrueScore ? 'falseScore' : 'trueScore'],
          message: 'BOOLEAN questions must define both trueScore and falseScore together.',
        });
      }
    }
    if (
      question.questionType !== 'BOOLEAN' &&
      (question.trueScore !== undefined || question.falseScore !== undefined)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['trueScore'],
        message: 'trueScore and falseScore are only allowed for boolean questions.',
      });
    }
    if (
      question.minScore !== undefined &&
      question.maxScore !== undefined &&
      question.minScore >= question.maxScore
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxScore'],
        message: 'minScore must be less than maxScore.',
      });
    }
    if (question.questionType) validateOptionRules(question as never, ctx);
  });

export const createAssessmentTemplateSchema = z
  .object({
    name: labelSchema,
    description: descriptionSchema.optional(),
    targetRoles: z.array(z.enum(AssessmentTemplateTargetRoles)).max(3).optional().default([]),
    classificationThresholds: classificationThresholdsSchema.optional(),
    sections: z.array(assessmentTemplateSectionSchema).optional().default([]),
  })
  .strict()
  .superRefine((template, ctx) => {
    const orders = new Set<number>();
    for (const [index, section] of template.sections.entries()) {
      if (orders.has(section.order)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['sections', index, 'order'],
          message: 'Section order must be unique within the template.',
        });
      }
      orders.add(section.order);
    }
  });

export const updateAssessmentTemplateSchema = z
  .object({
    name: labelSchema.optional(),
    description: descriptionSchema.optional().nullable(),
    targetRoles: z.array(z.enum(AssessmentTemplateTargetRoles)).max(3).optional(),
    classificationThresholds: classificationThresholdsSchema.optional(),
    sections: z.array(assessmentTemplateSectionSchema).min(1).optional(),
  })
  .strict()
  .superRefine((template, ctx) => {
    const orders = new Set<number>();
    for (const [index, section] of (template.sections ?? []).entries()) {
      if (orders.has(section.order)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['sections', index, 'order'],
          message: 'Section order must be unique within the template.',
        });
      }
      orders.add(section.order);
    }
  });

export const listAssessmentTemplatesQuerySchema = z
  .object({
    page: z.string().regex(/^\d+$/).optional(),
    limit: z.string().regex(/^\d+$/).optional(),
    search: z.string().optional(),
    sort: z.string().optional(),
    sortBy: z.string().optional(),
    order: z.enum(['asc', 'desc']).optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    status: z.enum(['DRAFT', 'ACTIVE']).optional(),
    targetRole: z.enum(AssessmentTemplateTargetRoles).optional(),
    isActive: z.enum(['true', 'false']).optional(),
    createdById: uuidSchema.optional(),
  })
  .passthrough();

export interface IAssessmentTemplateQuestion {
  id: string;
  sectionId: string;
  questionText: string;
  description?: string | null;
  helpText?: string | null;
  narrativePrompt?: string | null;
  requiresNarrative: boolean;
  questionType: QuestionType;
  isRequired: boolean;
  order: number;
  minScore?: number | null;
  maxScore?: number | null;
  minLabel?: string | null;
  maxLabel?: string | null;
  trueScore?: number | null;
  falseScore?: number | null;
  options: IAssessmentTemplateQuestionOption[];
  createdAt: Date;
  updatedAt: Date;
}

export interface IAssessmentTemplateQuestionOption {
  id: string;
  questionId: string;
  label: string;
  value: string;
  score: number;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface IAssessmentTemplateSection {
  id: string;
  templateId: string;
  title: string;
  description?: string | null;
  order: number;
  createdAt: Date;
  updatedAt: Date;
  questions: IAssessmentTemplateQuestion[];
}

export interface IAssessmentTemplate {
  id: string;
  name: string;
  description?: string | null;
  classificationThresholds: unknown;
  targetRoles: Array<(typeof AssessmentTemplateTargetRoles)[number]>;
  status: 'DRAFT' | 'ACTIVE';
  isActive: boolean;
  createdById?: string | null;
  updatedById?: string | null;
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  sections: IAssessmentTemplateSection[];
}

export const AssessmentTemplateAllowedFilters = [
  'status',
  'targetRoles',
  'isActive',
  'createdById',
  'createdAt',
] as const;
export const AssessmentTemplateAllowedSortFields = [
  'name',
  'status',
  'targetRoles',
  'isActive',
  'createdAt',
] as const;
export const AssessmentTemplateSearchableFields = ['name', 'description'] as const;
export const AssessmentTemplateSelectableFields = [
  'id',
  'name',
  'description',
  'status',
  'isActive',
  'createdById',
  'updatedById',
  'createdAt',
  'updatedAt',
] as const;

export type QuestionType = (typeof QuestionTypes)[number];
export type CreateAssessmentTemplateDto = z.infer<typeof createAssessmentTemplateSchema>;
export type UpdateAssessmentTemplateDto = z.infer<typeof updateAssessmentTemplateSchema>;
export type CreateAssessmentTemplateSectionDto = z.infer<
  typeof createAssessmentTemplateSectionSchema
>;
export type UpdateAssessmentTemplateSectionDto = z.infer<
  typeof updateAssessmentTemplateSectionSchema
>;
export type CreateAssessmentTemplateQuestionDto = z.infer<
  typeof createAssessmentTemplateQuestionSchema
>;
export type CreateAssessmentTemplateQuestionsDto = z.infer<
  typeof createAssessmentTemplateQuestionsSchema
>;
export type UpdateAssessmentTemplateQuestionDto = z.infer<
  typeof updateAssessmentTemplateQuestionSchema
>;
