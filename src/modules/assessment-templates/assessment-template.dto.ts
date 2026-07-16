import { z } from 'zod';
import { uuidSchema } from '../../common/middlewares/validate.middleware';
import { descriptionSchema, labelSchema } from '../../common/validation/common.schemas';
import { DEFAULT_NARRATIVE_PROMPT } from '../../common/constants/assessment.constants';
import { RoleNames } from '../../common/constants/app.constants';

export const QuestionTypes = [
  'RATING',
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
  'DROPDOWN',
  'BOOLEAN',
] as const;
export const AcceptedQuestionTypes = [...QuestionTypes] as const;
export const ScoringModes = ['NONE', 'MANUAL'] as const;
export { DEFAULT_NARRATIVE_PROMPT };
const OptionQuestionTypes = [
  'RATING',
  'SINGLE_CHOICE',
  'MULTIPLE_CHOICE',
  'DROPDOWN',
  'BOOLEAN',
] as const;
export const AssessmentTemplateTargetRoles = [RoleNames.PM, RoleNames.BA, RoleNames.LCI] as const;

const orderSchema = z.coerce.number().int().positive();
const optionLabelSchema = z.string().trim().min(1).max(1000);
const optionValueSchema = z.string().trim().min(1).max(1000);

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
  });

export const phiRoleKeys = [RoleNames.LCI, RoleNames.BA, RoleNames.PM] as const;
const phiAllocationEntrySchema = z.coerce.number().min(0).max(100);
export const phiAllocationSchema = z
  .object({
    LCI: phiAllocationEntrySchema,
    BA: phiAllocationEntrySchema,
    PM: phiAllocationEntrySchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    const total = value.LCI + value.BA + value.PM;
    if (total !== 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'PHI allocation must total 100%.',
      });
    }
  });

export const gradeBandSchema = z
  .object({
    minScore: z.number().min(0).max(100),
    maxScore: z.number().min(0).max(100),
    grade: z.string().trim().min(1).max(20),
    label: labelSchema,
  })
  .strict();
export const gradeBandsSchema = z
  .array(gradeBandSchema)
  .min(1)
  .superRefine((bands, ctx) => {
    const sorted = [...bands].sort((left, right) => left.minScore - right.minScore);
    if (sorted.length === 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Missing grade bands.' });
      return;
    }
    if (sorted[0]?.minScore !== 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Grade bands must start at 0.',
      });
    }
    if (sorted[sorted.length - 1]?.maxScore !== 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Grade bands must end at 100.',
      });
    }
    const normalizedGrades = bands.map((band) => band.grade.trim().toLowerCase());
    if (new Set(normalizedGrades).size !== normalizedGrades.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Grade values must be unique.',
      });
    }
    for (const [index, band] of bands.entries()) {
      if (band.minScore > band.maxScore) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index, 'maxScore'],
          message: 'minScore must be less than or equal to maxScore.',
        });
      }
    }
    for (let index = 0; index < sorted.length - 1; index += 1) {
      const current = sorted[index];
      const next = sorted[index + 1];
      if (current.maxScore >= next.minScore) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Grade bands must not overlap.',
        });
      }
      const gap = Number((next.minScore - current.maxScore).toFixed(2));
      if (gap > 0.01) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Grade bands must cover every score without gaps.',
        });
      }
    }
  });

const optionShape = {
  id: uuidSchema.optional(),
  label: optionLabelSchema,
  value: optionValueSchema.optional(),
  score: z.coerce.number().finite(),
  order: orderSchema,
};

const optionSchema = z.object(optionShape).strict();

export type QuestionType = (typeof AcceptedQuestionTypes)[number];
export type ScoringMode = (typeof ScoringModes)[number];

function addSequentialOrderIssues(
  items: Array<{ order: number }>,
  ctx: z.RefinementCtx,
  pathPrefix: Array<string | number>,
  message: string,
): void {
  const sorted = [...items]
    .map((item, index) => ({ order: item.order, index }))
    .sort((left, right) => left.order - right.order);
  for (const [position, item] of sorted.entries()) {
    const expectedOrder = position + 1;
    if (item.order !== expectedOrder) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...pathPrefix, item.index, 'order'],
        message,
      });
    }
  }
}

export function assertSequentialOrders(items: Array<{ order: number }>, message: string): void {
  const sorted = [...items].map((item) => item.order).sort((left, right) => left - right);
  for (const [index, order] of sorted.entries()) {
    if (order !== index + 1) {
      throw new Error(message);
    }
  }
}

const questionTypeSchema = z.enum(AcceptedQuestionTypes);

const questionShape = {
  id: uuidSchema.optional(),
  questionText: z.string().trim().min(2).max(500),
  description: descriptionSchema.optional().nullable(),
  helpText: descriptionSchema.optional().nullable(),
  narrativePrompt: descriptionSchema.optional().nullable(),
  requiresNarrative: z.boolean().optional(),
  questionType: questionTypeSchema,
  scoringMode: z.enum(ScoringModes).optional().default('MANUAL'),
  trueOptionValue: optionValueSchema.optional(),
  isRequired: z.boolean().optional().default(true),
  order: orderSchema,
  scaleSize: z.coerce.number().int().positive().optional(),
  minScore: z.coerce.number().int().positive().optional(),
  maxScore: z.coerce.number().int().positive().optional(),
  minLabel: labelSchema.optional().nullable(),
  maxLabel: labelSchema.optional().nullable(),
  options: z.array(optionSchema).optional().default([]),
};

function validateOptionRules(
  question: {
    questionType?: QuestionType;
    scoringMode?: ScoringMode;
    trueOptionValue?: string;
    scaleSize?: number | null;
    minScore?: number | null;
    maxScore?: number | null;
    minLabel?: string | null;
    maxLabel?: string | null;
    options?: Array<{ value?: string; label: string; score: number; order: number }>;
  },
  ctx: z.RefinementCtx,
) {
  const options = question.options ?? [];
  const scoringMode = question.scoringMode ?? 'MANUAL';

  if (question.minScore !== undefined || question.maxScore !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['minScore'],
      message: 'minScore and maxScore are no longer supported; use scaleSize and options instead.',
    });
  }
  if (question.minLabel !== undefined || question.maxLabel !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['minLabel'],
      message: 'minLabel and maxLabel are no longer supported; use option labels instead.',
    });
  }

  if (!question.questionType) return;
  if (!OptionQuestionTypes.includes(question.questionType as never)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['questionType'],
      message: 'Invalid question type.',
    });
    return;
  }

  if (!ScoringModes.includes(scoringMode)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['scoringMode'],
      message: 'Invalid scoring mode.',
    });
  }

  if (options.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['options'],
      message: 'Missing options for scoreable question type.',
    });
    return;
  }

  const orders = new Set<number>();
  const values = new Set<string>();
  for (const [index, option] of options.entries()) {
    if (orders.has(option.order)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['options', index, 'order'],
        message: 'Duplicate order is not allowed.',
      });
    }
    orders.add(option.order);
    if (option.value) {
      if (values.has(option.value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['options', index, 'value'],
          message: 'Option value must be unique within the question.',
        });
      }
      values.add(option.value);
    }
  }

  if (question.questionType === 'RATING') {
    if (question.scaleSize === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['scaleSize'],
        message: 'Invalid scale size.',
      });
      return;
    }
    if (question.scaleSize != null && question.scaleSize < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['scaleSize'],
        message: 'Invalid scale size.',
      });
    }
    if (options.length !== question.scaleSize) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['options'],
        message: 'Options count must match scale size.',
      });
    }
    return;
  }

  if (question.scaleSize !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['scaleSize'],
      message: 'scaleSize is only allowed for rating questions.',
    });
  }

  if (question.questionType === 'BOOLEAN') {
    if (options.length !== 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['options'],
        message: 'BOOLEAN questions must define exactly two options.',
      });
    }
    if (!question.trueOptionValue) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['trueOptionValue'],
        message: 'BOOLEAN questions must declare which option represents boolean true.',
      });
    }
    if (
      question.trueOptionValue &&
      !options.some((option) => option.value === question.trueOptionValue)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['trueOptionValue'],
        message: 'trueOptionValue must match one of the BOOLEAN option values.',
      });
    }
    return;
  }

  if (question.trueOptionValue !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['trueOptionValue'],
      message: 'trueOptionValue is only allowed for BOOLEAN questions.',
    });
  }

  if (options.length < 2) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['options'],
      message: 'Options must define at least two entries.',
    });
  }
}

const questionBaseSchema = z.object(questionShape).strict().superRefine(validateOptionRules);

export function resolveOptionScore(option: { score: number }): number {
  return option.score;
}

export function normalizeOptionValue(label: string, order: number): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || `option_${order}`;
}

export function normalizeBooleanOptionLabel(label: string): string {
  const trimmed = label.trim();
  const withoutTrailingCharacters = trimmed.replace(/[\p{P}\p{S}]+$/gu, '').trimEnd();
  const normalized = withoutTrailingCharacters || trimmed;
  return normalized.replace(/\p{L}/u, (letter) => letter.toLocaleUpperCase('en-US'));
}

export function normalizeQuestionForPersistence<
  T extends {
    questionType: QuestionType;
    scoringMode?: ScoringMode;
    trueOptionValue?: string;
    scaleSize?: number | null;
    options?: Array<{ label: string; order: number; value?: string; score: number }>;
  } & Record<string, unknown>,
>(
  question: T,
): Omit<T, 'scaleSize' | 'options' | 'scoringMode'> & {
  scoringMode: ScoringMode;
  trueOptionValue?: string;
  scaleSize?: number;
  options: Array<
    NonNullable<T['options']>[number] & {
      value: string;
      score: number;
    }
  >;
} {
  const questionType = question.questionType;
  const scoringMode = question.scoringMode ?? 'MANUAL';
  const options = (question.options ?? []).map((option) => {
    const label =
      questionType === 'BOOLEAN' ? normalizeBooleanOptionLabel(option.label) : option.label;
    return {
      ...option,
      label,
      value: option.value ?? normalizeOptionValue(label, option.order),
    };
  });
  const resolvedTrueOptionValue = questionType === 'BOOLEAN' ? question.trueOptionValue : undefined;
  return {
    ...question,
    questionType,
    scoringMode,
    ...(resolvedTrueOptionValue ? { trueOptionValue: resolvedTrueOptionValue } : {}),
    ...(question.scaleSize == null ? {} : { scaleSize: question.scaleSize }),
    options: options.map((option) => ({
      ...option,
      score: resolveOptionScore(option),
    })),
  };
}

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
    addSequentialOrderIssues(
      section.questions,
      ctx,
      ['questions'],
      'Question order must be sequential with no gaps.',
    );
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
    scoringMode: questionShape.scoringMode,
    isRequired: questionShape.isRequired,
    order: questionShape.order,
    scaleSize: questionShape.scaleSize,
    trueOptionValue: questionShape.trueOptionValue,
    minScore: questionShape.minScore,
    maxScore: questionShape.maxScore,
    minLabel: questionShape.minLabel,
    maxLabel: questionShape.maxLabel,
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
    questionType: questionTypeSchema.optional(),
    scoringMode: z.enum(ScoringModes).optional(),
    isRequired: z.boolean().optional(),
    order: orderSchema.optional(),
    scaleSize: z.coerce.number().int().positive().optional(),
    trueOptionValue: optionValueSchema.optional(),
    minScore: z.coerce.number().int().positive().optional(),
    maxScore: z.coerce.number().int().positive().optional(),
    minLabel: labelSchema.optional().nullable(),
    maxLabel: labelSchema.optional().nullable(),
    options: z.array(optionSchema).optional(),
  })
  .strict()
  .superRefine((question, ctx) => {
    if (question.questionType) validateOptionRules(question as never, ctx);
  });

export const createAssessmentTemplateSchema = z
  .object({
    name: labelSchema,
    description: descriptionSchema.optional(),
    targetRoles: z.array(z.enum(AssessmentTemplateTargetRoles)).max(3).optional().default([]),
    classificationThresholds: classificationThresholdsSchema.optional(),
    phiAllocation: phiAllocationSchema.optional(),
    gradeBands: gradeBandsSchema.optional(),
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
    addSequentialOrderIssues(
      template.sections,
      ctx,
      ['sections'],
      'Section order must be sequential with no gaps.',
    );
  });

export const updateAssessmentTemplateSchema = z
  .object({
    name: labelSchema.optional(),
    description: descriptionSchema.optional().nullable(),
    targetRoles: z.array(z.enum(AssessmentTemplateTargetRoles)).max(3).optional(),
    classificationThresholds: classificationThresholdsSchema.optional(),
    phiAllocation: phiAllocationSchema.optional(),
    gradeBands: gradeBandsSchema.optional(),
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
    addSequentialOrderIssues(
      template.sections ?? [],
      ctx,
      ['sections'],
      'Section order must be sequential with no gaps.',
    );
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
  scoringMode: ScoringMode;
  trueOptionValue?: string | null;
  isRequired: boolean;
  order: number;
  scaleSize?: number | null;
  minScore?: number | null;
  maxScore?: number | null;
  minLabel?: string | null;
  maxLabel?: string | null;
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
  questions: IAssessmentTemplateQuestion[];
  createdAt: Date;
  updatedAt: Date;
}

export interface IAssessmentTemplate {
  id: string;
  name: string;
  description?: string | null;
  status: 'DRAFT' | 'ACTIVE';
  isActive: boolean;
  targetRoles: (typeof AssessmentTemplateTargetRoles)[number][];
  classificationThresholds: unknown;
  phiAllocation: unknown;
  gradeBands: unknown;
  sections: IAssessmentTemplateSection[];
  createdById?: string | null;
  updatedById?: string | null;
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export const AssessmentTemplateAllowedFilters = [
  'name',
  'status',
  'isActive',
  'createdById',
  'updatedById',
  'createdAt',
  'updatedAt',
] as const;
export const AssessmentTemplateAllowedSortFields = [
  'name',
  'status',
  'isActive',
  'createdAt',
  'updatedAt',
] as const;
export const AssessmentTemplateSearchableFields = ['name', 'description'] as const;
export const AssessmentTemplateSelectableFields = [
  'id',
  'name',
  'description',
  'status',
  'isActive',
  'targetRoles',
  'classificationThresholds',
  'phiAllocation',
  'gradeBands',
  'createdById',
  'updatedById',
  'createdAt',
  'updatedAt',
  'deletedAt',
] as const;

export type CreateAssessmentTemplateDto = z.input<typeof createAssessmentTemplateSchema>;
export type UpdateAssessmentTemplateDto = z.input<typeof updateAssessmentTemplateSchema>;
export type CreateAssessmentTemplateSectionDto = z.input<
  typeof createAssessmentTemplateSectionSchema
>;
export type UpdateAssessmentTemplateSectionDto = z.input<
  typeof updateAssessmentTemplateSectionSchema
>;
export type CreateAssessmentTemplateQuestionDto = z.input<
  typeof createAssessmentTemplateQuestionSchema
>;
export type CreateAssessmentTemplateQuestionsDto = z.input<
  typeof createAssessmentTemplateQuestionsSchema
>;
export type UpdateAssessmentTemplateQuestionDto = z.input<
  typeof updateAssessmentTemplateQuestionSchema
>;
