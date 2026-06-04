import { z } from 'zod';
import { uuidSchema } from '../../common/middlewares/validate.middleware';
import { descriptionSchema, labelSchema } from '../../common/validation/common.schemas';

export const CycleFrequencies = ['QUARTERLY', 'ANNUAL', 'SPECIAL'] as const;
export const CyclePeriods = ['Q1', 'Q2', 'Q3', 'Q4', 'ANNUAL', 'SPECIAL'] as const;
export const CycleStatuses = ['DRAFT', 'ACTIVE', 'IN_REVIEW', 'CLOSED', 'CANCELLED'] as const;

const isoDateSchema = z.preprocess((value) => {
  if (value instanceof Date) return value;
  if (typeof value !== 'string') return value;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date;
}, z.date());

export const createAssessmentCycleSchema = z
  .object({
    name: labelSchema,
    description: descriptionSchema.optional(),
    frequency: z.enum(CycleFrequencies),
    period: z.enum(CyclePeriods),
    year: z.coerce.number().int().min(2000).max(2100),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    submissionStartDate: isoDateSchema,
    submissionEndDate: isoDateSchema,
    reviewStartDate: isoDateSchema,
    reviewEndDate: isoDateSchema,
    regionId: uuidSchema,
  })
  .strict();

export const updateAssessmentCycleSchema = z
  .object({
    name: labelSchema.optional(),
    description: descriptionSchema.optional().nullable(),
    frequency: z.enum(CycleFrequencies).optional(),
    period: z.enum(CyclePeriods).optional(),
    year: z.coerce.number().int().min(2000).max(2100).optional(),
    startDate: isoDateSchema.optional(),
    endDate: isoDateSchema.optional(),
    submissionStartDate: isoDateSchema.optional(),
    submissionEndDate: isoDateSchema.optional(),
    reviewStartDate: isoDateSchema.optional(),
    reviewEndDate: isoDateSchema.optional(),
  })
  .strict();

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
    period: z.enum(CyclePeriods).optional(),
    year: z.string().regex(/^\d+$/).optional(),
    regionId: uuidSchema.optional(),
    createdById: uuidSchema.optional(),
    startDateFrom: z.string().datetime().optional(),
    startDateTo: z.string().datetime().optional(),
  })
  .passthrough();

export interface IAssessmentCycle {
  id: string;
  name: string;
  description?: string | null;
  frequency: CycleFrequency;
  period: CyclePeriod;
  year: number;
  startDate: Date;
  endDate: Date;
  submissionStartDate: Date;
  submissionEndDate: Date;
  reviewStartDate: Date;
  reviewEndDate: Date;
  status: CycleStatus;
  regionId: string;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date | null;
}

export const AssessmentCycleAllowedFilters = [
  'status',
  'frequency',
  'period',
  'year',
  'regionId',
  'createdById',
  'startDate',
  'createdAt',
] as const;
export const AssessmentCycleAllowedSortFields = [
  'name',
  'status',
  'frequency',
  'period',
  'year',
  'startDate',
  'endDate',
  'createdAt',
] as const;
export const AssessmentCycleSearchableFields = ['name'] as const;
export const AssessmentCycleSelectableFields = [
  'id',
  'name',
  'description',
  'frequency',
  'period',
  'year',
  'startDate',
  'endDate',
  'submissionStartDate',
  'submissionEndDate',
  'reviewStartDate',
  'reviewEndDate',
  'status',
  'regionId',
  'createdById',
  'createdAt',
  'updatedAt',
  'deletedAt',
] as const;

export type CycleFrequency = (typeof CycleFrequencies)[number];
export type CyclePeriod = (typeof CyclePeriods)[number];
export type CycleStatus = (typeof CycleStatuses)[number];
export type CreateAssessmentCycleDto = z.infer<typeof createAssessmentCycleSchema>;
export type UpdateAssessmentCycleDto = z.infer<typeof updateAssessmentCycleSchema>;
export type ListAssessmentCyclesQueryDto = z.infer<typeof listAssessmentCyclesQuerySchema>;
