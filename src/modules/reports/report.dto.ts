import { z } from 'zod';
import {
  competencyTagValues,
  learningResourceTypeValues,
} from '../../common/constants/learning-resource.constants';
import { uuidSchema } from '../../common/middlewares/validate.middleware';

export const resultClassifications = [
  'EXCEPTIONAL',
  'STRONG',
  'DEVELOPING',
  'NEEDS_SUPPORT',
  'INSUFFICIENT_DATA',
] as const;

export const reportGenerationSchema = z
  .object({
    assessmentCycleId: uuidSchema,
    pmId: uuidSchema,
  })
  .strict();

export const bulkReportGenerationSchema = z
  .object({
    assessmentCycleId: uuidSchema,
    pmIds: z.array(uuidSchema).min(1).max(100),
  })
  .strict()
  .refine((value) => new Set(value.pmIds).size === value.pmIds.length, {
    message: 'pmIds must not contain duplicates.',
    path: ['pmIds'],
  });

export const reportQuerySchema = z
  .object({
    assessmentCycleId: uuidSchema.optional(),
    pmId: uuidSchema.optional(),
    status: z.enum(['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED']).optional(),
    page: z.string().regex(/^\d+$/).optional(),
    limit: z.string().regex(/^\d+$/).optional(),
    sortBy: z.enum(['createdAt', 'generatedAt', 'overallScore']).optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
  })
  .strict();

export const commentaryQuerySchema = z
  .object({
    assessmentCycleId: uuidSchema.optional(),
    pmId: uuidSchema.optional(),
    status: z.enum(['PENDING', 'SUBMITTED']).optional(),
    page: z.string().regex(/^\d+$/).optional(),
    limit: z.string().regex(/^\d+$/).optional(),
  })
  .strict();

export const saveCommentarySchema = z
  .object({
    commentary: z.string().trim().min(20).max(10_000),
    submit: z.boolean().optional().default(false),
    generateReport: z.boolean().optional().default(false),
  })
  .strict();

export const updateRecommendationSchema = z
  .object({
    title: z.string().trim().min(2).max(300).optional(),
    rationale: z.string().trim().min(3).max(3000).optional(),
    action: z.string().trim().min(3).max(3000).optional(),
    successMeasure: z.string().trim().min(3).max(2000).optional(),
    targetDate: z.coerce.date().nullable().optional(),
    competencyKey: z.string().trim().min(1).max(200).nullable().optional(),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
    order: z.number().int().min(1).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one recommendation field must be provided.',
  });

export const updateRecommendedResourceSchema = z
  .object({
    title: z.string().trim().min(2).max(300).optional(),
    description: z.string().trim().min(3).max(2000).nullable().optional(),
    provider: z.string().trim().min(2).max(200).optional(),
    url: z.string().trim().url().max(2048).nullable().optional(),
    resourceType: z.string().trim().min(1).max(100).optional(),
    order: z.number().int().min(1).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one resource field must be provided.',
  });

export const riskParamsSchema = z.object({ id: uuidSchema });

export const exportFormats = ['JSON', 'CSV', 'XLSX', 'PDF'] as const;

export const createExportSchema = z
  .object({
    assessmentResultId: uuidSchema,
    format: z.enum(exportFormats),
  })
  .strict();

export const exportQuerySchema = z
  .object({
    status: z.enum(['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED']).optional(),
    format: z.enum(exportFormats).optional(),
    page: z.string().regex(/^\d+$/).optional(),
    limit: z.string().regex(/^\d+$/).optional(),
  })
  .strict();

const learningResourceFields = z
  .object({
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().min(3).max(1000).optional(),
    provider: z.string().trim().min(2).max(120),
    url: z.string().trim().url().max(2048).optional(),
    storedFileId: uuidSchema.optional(),
    resourceType: z.enum(learningResourceTypeValues),
    competencyTags: z.array(z.enum(competencyTagValues)).min(1).max(5),
    isActive: z.boolean().optional(),
  })
  .strict();

export const createLearningResourceSchema = learningResourceFields.superRefine((value, ctx) => {
  if (Boolean(value.url) === Boolean(value.storedFileId)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Provide exactly one of url or storedFileId',
      path: ['url'],
    });
  }
});

export const updateLearningResourceSchema = learningResourceFields
  .partial()
  .superRefine((value, ctx) => {
    if (value.url && value.storedFileId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide only one of url or storedFileId',
        path: ['url'],
      });
    }
  });

export const learningResourceQuerySchema = z
  .object({
    isActive: z.enum(['true', 'false']).optional(),
    provider: z.string().trim().optional(),
    competency: z.enum(competencyTagValues).optional(),
    search: z.string().trim().optional(),
    page: z.string().regex(/^\d+$/).optional(),
    limit: z.string().regex(/^\d+$/).optional(),
  })
  .strict();

export type ReportGenerationDto = z.infer<typeof reportGenerationSchema>;
export type BulkReportGenerationDto = z.infer<typeof bulkReportGenerationSchema>;
export type SaveCommentaryDto = z.infer<typeof saveCommentarySchema>;
export type UpdateRecommendationDto = z.infer<typeof updateRecommendationSchema>;
export type UpdateRecommendedResourceDto = z.infer<typeof updateRecommendedResourceSchema>;
export type CreateExportDto = z.infer<typeof createExportSchema>;
export type CreateLearningResourceDto = z.infer<typeof createLearningResourceSchema>;
export type UpdateLearningResourceDto = z.infer<typeof updateLearningResourceSchema>;
