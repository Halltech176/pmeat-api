import { z } from 'zod';
import { RoleNames, RoleName } from '../../common/constants/app.constants';
import { uuidSchema } from '../../common/middlewares/validate.middleware';
import { descriptionSchema, labelSchema, urlSchema } from '../../common/validation/common.schemas';
import {
  createAssessmentTemplateQuestionSchema,
  createAssessmentTemplateQuestionsSchema,
  updateAssessmentTemplateQuestionSchema,
  updateAssessmentTemplateSectionSchema,
  QuestionType,
  assessmentTemplateSectionSchema,
  classificationThresholdsSchema,
} from '../assessment-templates/assessment-template.dto';

export const CycleFrequencies = ['QUARTERLY', 'HALF_YEARLY', 'ANNUAL', 'AD_HOC'] as const;
export const CycleStatuses = [
  'DRAFT',
  'SCHEDULED',
  'ACTIVE',
  'UNDER_REVIEW',
  'COMPLETED',
  'CANCELLED',
] as const;
export const AssessableRoles = [RoleNames.PM, RoleNames.BA, RoleNames.LCI] as const;
export const CycleCreationModes = ['TEMPLATE_BASED', 'CUSTOM'] as const;

const isoDateSchema = z.preprocess((value) => {
  if (value instanceof Date) return value;
  if (typeof value !== 'string') return value;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date;
}, z.date());

const targetRolesSchema = z
  .array(z.enum(AssessableRoles))
  .min(1)
  .refine((roles) => roles.includes(RoleNames.PM), {
    message: 'PM must be included in targetRoles for every assessment cycle.',
  });
const regionIdsSchema = z
  .array(uuidSchema)
  .max(100)
  .default([])
  .refine((value) => new Set(value).size === value.length, 'Region IDs must be unique.');
const roleTemplateIdsSchema = z
  .object({
    PM: uuidSchema.optional(),
    BA: uuidSchema.optional(),
    LCI: uuidSchema.optional(),
  })
  .strict();
const cycleSectionBaseSchema = z.preprocess((value) => {
  if (!value || typeof value !== 'object') return value;
  const section = { ...(value as Record<string, unknown>) };
  delete section.audience;
  return section;
}, assessmentTemplateSectionSchema);
const cycleSectionSchema = cycleSectionBaseSchema.and(
  z.object({
    audience: z.enum(['SELF', 'STAKEHOLDER']),
    targetRole: z.enum(AssessableRoles).optional(),
  }),
);

export const createAssessmentCycleSchema = z
  .object({
    name: labelSchema,
    description: descriptionSchema.optional(),
    frequency: z.enum(CycleFrequencies),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    creationMode: z.enum(CycleCreationModes).optional().default('TEMPLATE_BASED'),
    roleTemplateIds: roleTemplateIdsSchema.optional(),
    frontendUrl: urlSchema.optional(),
    classificationThresholds: classificationThresholdsSchema.optional(),
    sections: z.array(cycleSectionSchema).optional().default([]),
    reviewEndDate: isoDateSchema.optional(),
    regionIds: regionIdsSchema.optional().default([]),
    targetRoles: targetRolesSchema,
    status: z.enum(['DRAFT', 'ACTIVE']).optional(),
  })
  .strict()
  .superRefine((cycle, ctx) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (cycle.endDate < today) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'Assessment cycle end date cannot be in the past.',
      });
    }
    if (cycle.creationMode === 'TEMPLATE_BASED') {
      if (cycle.targetRoles.includes(RoleNames.PM) && !cycle.roleTemplateIds?.PM) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['roleTemplateIds', 'PM'],
          message: 'A PM template is required for template-based cycles targeting PM.',
        });
      }
      for (const role of cycle.targetRoles.filter((role) => role !== RoleNames.PM)) {
        if (!cycle.roleTemplateIds?.[role]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['roleTemplateIds', role],
            message: `A ${role} template is required when ${role} is targeted.`,
          });
        }
      }
      if (cycle.sections.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['sections'],
          message: 'Inline sections are only allowed for custom cycles.',
        });
      }
      if (cycle.classificationThresholds) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['classificationThresholds'],
          message: 'Template-based cycles inherit classification thresholds from the template.',
        });
      }
    } else {
      if (cycle.roleTemplateIds) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['roleTemplateIds'],
          message: 'Custom cycles cannot reference assessment templates.',
        });
      }
      const keys = new Set<string>();
      for (const [index, section] of cycle.sections.entries()) {
        const key = `${section.targetRole ?? section.audience}:${section.order}`;
        if (keys.has(key)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['sections', index, 'order'],
            message: 'Section order must be unique within each audience.',
          });
        }
        keys.add(key);
      }
    }
  });

export const updateAssessmentCycleSchema = z
  .object({
    name: labelSchema.optional(),
    description: descriptionSchema.optional().nullable(),
    frequency: z.enum(CycleFrequencies).optional(),
    startDate: isoDateSchema.optional(),
    endDate: isoDateSchema.optional(),
    frontendUrl: urlSchema.optional().nullable(),
    classificationThresholds: classificationThresholdsSchema.optional(),
    reviewEndDate: isoDateSchema.optional().nullable(),
    regionIds: regionIdsSchema.optional(),
    targetRoles: targetRolesSchema.optional(),
  })
  .strict()
  .superRefine((cycle, ctx) => {
    if (!cycle.endDate) return;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (cycle.endDate < today) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'Assessment cycle end date cannot be in the past.',
      });
    }
  });

export const cancelAssessmentCycleSchema = z
  .object({
    cancellationReason: descriptionSchema.optional(),
  })
  .strict();

export const createAssessmentCycleSectionSchema = z.preprocess((value) => {
  if (!value || typeof value !== 'object') return value;
  const section = value as Record<string, unknown>;
  return { ...section, audience: section.audience ?? 'SELF' };
}, cycleSectionSchema);
export const updateAssessmentCycleSectionSchema = updateAssessmentTemplateSectionSchema;
export const createAssessmentCycleQuestionSchema = createAssessmentTemplateQuestionSchema;
export const createAssessmentCycleQuestionsSchema = createAssessmentTemplateQuestionsSchema;
export const updateAssessmentCycleQuestionSchema = updateAssessmentTemplateQuestionSchema;

export const listAssessmentCyclesQuerySchema = z
  .object({
    page: z.string().regex(/^\d+$/).optional(),
    limit: z.string().regex(/^\d+$/).optional(),
    search: z.string().optional(),
    sort: z.string().optional(),
    sortBy: z.string().optional(),
    order: z.enum(['asc', 'desc']).optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    status: z.enum(CycleStatuses).optional(),
    frequency: z.enum(CycleFrequencies).optional(),
    creationMode: z.enum(CycleCreationModes).optional(),
    templateId: uuidSchema.optional(),
    createdById: uuidSchema.optional(),
    regionId: uuidSchema.optional(),
    startDateFrom: z.string().datetime().optional(),
    startDateTo: z.string().datetime().optional(),
    endDateFrom: z.string().datetime().optional(),
    endDateTo: z.string().datetime().optional(),
  })
  .passthrough();

export interface IAssessmentTemplate {
  id: string;
  name: string;
  status: 'DRAFT' | 'ACTIVE';
  isActive: boolean;
  targetRoles: RoleName[];
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  sections?: Array<{
    id: string;
    questions: Array<{ id: string }>;
  }>;
}

export interface IAssessmentCycle {
  id: string;
  name: string;
  description?: string | null;
  frequency: CycleFrequency;
  creationMode: CycleCreationMode;
  startDate: Date;
  endDate: Date;
  frontendUrl?: string | null;
  roleTemplateIds?: unknown;
  classificationThresholds: unknown;
  targetRoles: RoleName[];
  regions?: Array<{
    region: {
      id: string;
      name: string;
      code: string;
      status: string;
    };
  }>;
  status: CycleStatus;
  publishedAt?: Date | null;
  publishedById?: string | null;
  completedAt?: Date | null;
  completedById?: string | null;
  cancelledAt?: Date | null;
  cancelledById?: string | null;
  cancellationReason?: string | null;
  reviewEndDate?: Date | null;
  createdById: string;
  updatedById?: string | null;
  publicShareEnabled?: boolean;
  publicSharedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date | null;
  sections?: IAssessmentCycleSection[];
}

export interface IAssessmentCycleQuestionOption {
  id: string;
  cycleQuestionId: string;
  sourceOptionId?: string | null;
  label: string;
  value: string;
  score: number;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface IAssessmentCycleQuestion {
  id: string;
  cycleSectionId: string;
  sourceQuestionId?: string | null;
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
  isCustom: boolean;
  createdAt: Date;
  updatedAt: Date;
  options: IAssessmentCycleQuestionOption[];
}

export interface IAssessmentCycleSection {
  id: string;
  cycleId: string;
  sourceSectionId?: string | null;
  title: string;
  description?: string | null;
  order: number;
  audience: 'SELF' | 'STAKEHOLDER';
  targetRole?: RoleName | null;
  createdAt: Date;
  updatedAt: Date;
  questions: IAssessmentCycleQuestion[];
}

export const AssessmentCycleAllowedFilters = [
  'status',
  'frequency',
  'creationMode',
  'createdById',
  'regionId',
  'startDate',
  'endDate',
  'createdAt',
] as const;
export const AssessmentCycleAllowedSortFields = [
  'name',
  'status',
  'frequency',
  'creationMode',
  'startDate',
  'endDate',
  'createdAt',
] as const;
export const AssessmentCycleSearchableFields = ['name', 'description'] as const;
export const AssessmentCycleSelectableFields = [
  'id',
  'name',
  'description',
  'frequency',
  'creationMode',
  'startDate',
  'endDate',
  'frontendUrl',
  'roleTemplateIds',
  'classificationThresholds',
  'targetRoles',
  'regionIds',
  'status',
  'publishedAt',
  'publishedById',
  'completedAt',
  'completedById',
  'cancelledAt',
  'cancelledById',
  'cancellationReason',
  'reviewEndDate',
  'createdById',
  'updatedById',
  'createdAt',
  'updatedAt',
  'deletedAt',
] as const;

export type CycleFrequency = (typeof CycleFrequencies)[number];
export type CycleCreationMode = (typeof CycleCreationModes)[number];
export type CycleStatus = (typeof CycleStatuses)[number];
export type AssessableRole = (typeof AssessableRoles)[number];
type AssessmentCycleSectionOutput = z.output<typeof assessmentTemplateSectionSchema> & {
  audience: 'SELF' | 'STAKEHOLDER';
  targetRole?: AssessableRole;
};
export interface CreateAssessmentCycleDto {
  name: string;
  description?: string;
  frequency: CycleFrequency;
  creationMode?: CycleCreationMode;
  startDate: Date;
  endDate: Date;
  frontendUrl?: string;
  roleTemplateIds?: Partial<Record<AssessableRole, string>>;
  classificationThresholds?: z.infer<typeof classificationThresholdsSchema>;
  sections?: AssessmentCycleSectionOutput[];
  reviewEndDate?: Date;
  regionIds?: string[];
  targetRoles: AssessableRole[];
  status?: 'DRAFT' | 'ACTIVE';
}
export type UpdateAssessmentCycleDto = z.infer<typeof updateAssessmentCycleSchema>;
export type CancelAssessmentCycleDto = z.infer<typeof cancelAssessmentCycleSchema>;
export type ListAssessmentCyclesQueryDto = z.infer<typeof listAssessmentCyclesQuerySchema>;
export type CreateAssessmentCycleSectionDto = AssessmentCycleSectionOutput;
export type UpdateAssessmentCycleSectionDto = z.infer<typeof updateAssessmentCycleSectionSchema>;
export type CreateAssessmentCycleQuestionDto = z.infer<typeof createAssessmentCycleQuestionSchema>;
export type CreateAssessmentCycleQuestionsDto = z.infer<
  typeof createAssessmentCycleQuestionsSchema
>;
export type UpdateAssessmentCycleQuestionDto = z.infer<typeof updateAssessmentCycleQuestionSchema>;
