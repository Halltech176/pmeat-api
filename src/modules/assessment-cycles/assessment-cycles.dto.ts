import { z } from 'zod';
import { RoleNames, RoleName } from '../../common/constants/app.constants';
import { uuidSchema } from '../../common/middlewares/validate.middleware';
import { descriptionSchema, labelSchema } from '../../common/validation/common.schemas';
import {
  createAssessmentTemplateQuestionSchema,
  createAssessmentTemplateQuestionsSchema,
  createAssessmentTemplateSectionSchema,
  updateAssessmentTemplateQuestionSchema,
  updateAssessmentTemplateSectionSchema,
  QuestionType,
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

const isoDateSchema = z.preprocess((value) => {
  if (value instanceof Date) return value;
  if (typeof value !== 'string') return value;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date;
}, z.date());

const targetRolesSchema = z.array(z.enum(AssessableRoles)).min(1);

export const createAssessmentCycleSchema = z
  .object({
    name: labelSchema,
    description: descriptionSchema.optional(),
    frequency: z.enum(CycleFrequencies),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    assessmentTemplateId: uuidSchema,
    targetRoles: targetRolesSchema,
    status: z.enum(['DRAFT', 'ACTIVE']).optional(),
  })
  .strict();

export const updateAssessmentCycleSchema = z
  .object({
    name: labelSchema.optional(),
    description: descriptionSchema.optional().nullable(),
    frequency: z.enum(CycleFrequencies).optional(),
    startDate: isoDateSchema.optional(),
    endDate: isoDateSchema.optional(),
    assessmentTemplateId: uuidSchema.optional(),
    targetRoles: targetRolesSchema.optional(),
  })
  .strict();

export const cancelAssessmentCycleSchema = z
  .object({
    cancellationReason: descriptionSchema.optional(),
  })
  .strict();

export const createAssessmentCycleSectionSchema = createAssessmentTemplateSectionSchema;
export const updateAssessmentCycleSectionSchema = updateAssessmentTemplateSectionSchema;
export const createAssessmentCycleQuestionSchema = createAssessmentTemplateQuestionSchema;
export const createAssessmentCycleQuestionsSchema = createAssessmentTemplateQuestionsSchema;
export const updateAssessmentCycleQuestionSchema = updateAssessmentTemplateQuestionSchema;

export const currentCycleQuerySchema = z.object({
  regionId: uuidSchema.optional(),
});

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
    regionId: uuidSchema.optional(),
    assessmentTemplateId: uuidSchema.optional(),
    createdById: uuidSchema.optional(),
    startDateFrom: z.string().datetime().optional(),
    startDateTo: z.string().datetime().optional(),
    endDateFrom: z.string().datetime().optional(),
    endDateTo: z.string().datetime().optional(),
  })
  .passthrough();

export interface IAssessmentTemplate {
  id: string;
  name: string;
  isActive: boolean;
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
  startDate: Date;
  endDate: Date;
  assessmentTemplateId: string;
  targetRoles: RoleName[];
  status: CycleStatus;
  regionId: string;
  publishedAt?: Date | null;
  publishedById?: string | null;
  completedAt?: Date | null;
  completedById?: string | null;
  cancelledAt?: Date | null;
  cancelledById?: string | null;
  cancellationReason?: string | null;
  createdById: string;
  updatedById?: string | null;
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
  createdAt: Date;
  updatedAt: Date;
  questions: IAssessmentCycleQuestion[];
}

export const AssessmentCycleAllowedFilters = [
  'status',
  'frequency',
  'regionId',
  'assessmentTemplateId',
  'createdById',
  'startDate',
  'endDate',
  'createdAt',
] as const;
export const AssessmentCycleAllowedSortFields = [
  'name',
  'status',
  'frequency',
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
  'startDate',
  'endDate',
  'assessmentTemplateId',
  'targetRoles',
  'status',
  'regionId',
  'publishedAt',
  'publishedById',
  'completedAt',
  'completedById',
  'cancelledAt',
  'cancelledById',
  'cancellationReason',
  'createdById',
  'updatedById',
  'createdAt',
  'updatedAt',
  'deletedAt',
] as const;

export type CycleFrequency = (typeof CycleFrequencies)[number];
export type CycleStatus = (typeof CycleStatuses)[number];
export type AssessableRole = (typeof AssessableRoles)[number];
export type CreateAssessmentCycleDto = z.infer<typeof createAssessmentCycleSchema>;
export type UpdateAssessmentCycleDto = z.infer<typeof updateAssessmentCycleSchema>;
export type CancelAssessmentCycleDto = z.infer<typeof cancelAssessmentCycleSchema>;
export type ListAssessmentCyclesQueryDto = z.infer<typeof listAssessmentCyclesQuerySchema>;
export type CreateAssessmentCycleSectionDto = z.infer<typeof createAssessmentCycleSectionSchema>;
export type UpdateAssessmentCycleSectionDto = z.infer<typeof updateAssessmentCycleSectionSchema>;
export type CreateAssessmentCycleQuestionDto = z.infer<typeof createAssessmentCycleQuestionSchema>;
export type CreateAssessmentCycleQuestionsDto = z.infer<typeof createAssessmentCycleQuestionsSchema>;
export type UpdateAssessmentCycleQuestionDto = z.infer<typeof updateAssessmentCycleQuestionSchema>;
