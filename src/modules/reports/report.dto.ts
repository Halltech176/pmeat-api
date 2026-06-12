import { z } from 'zod';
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
  })
  .strict();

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

export const createLearningResourceSchema = z
  .object({
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().min(3).max(1000).optional(),
    provider: z.string().trim().min(2).max(120),
    url: z.string().trim().url().max(2048),
    resourceType: z.string().trim().min(2).max(80),
    competencyTags: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export const updateLearningResourceSchema = createLearningResourceSchema.partial().strict();

export const learningResourceQuerySchema = z
  .object({
    isActive: z.enum(['true', 'false']).optional(),
    provider: z.string().trim().optional(),
    competency: z.string().trim().optional(),
    search: z.string().trim().optional(),
    page: z.string().regex(/^\d+$/).optional(),
    limit: z.string().regex(/^\d+$/).optional(),
  })
  .strict();

export type ReportGenerationDto = z.infer<typeof reportGenerationSchema>;
export type BulkReportGenerationDto = z.infer<typeof bulkReportGenerationSchema>;
export type SaveCommentaryDto = z.infer<typeof saveCommentarySchema>;
export type CreateExportDto = z.infer<typeof createExportSchema>;
export type CreateLearningResourceDto = z.infer<typeof createLearningResourceSchema>;
export type UpdateLearningResourceDto = z.infer<typeof updateLearningResourceSchema>;
