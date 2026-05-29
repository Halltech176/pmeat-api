import { z } from 'zod';
import { labelSchema } from '../../common/validation/common.schemas';

export const createAssessmentSchema = z.object({
  name: labelSchema,
});

export const updateAssessmentSchema = createAssessmentSchema.partial();

export interface IAssessment {
  id: string;
  name: string;
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export const AssessmentAllowedFilters = ['name', 'createdAt'] as const;
export const AssessmentAllowedSortFields = ['name', 'createdAt'] as const;
export const AssessmentSearchableFields = ['name'] as const;
export const AssessmentSelectableFields = [
  'id',
  'name',
  'deletedAt',
  'createdAt',
  'updatedAt',
] as const;

export type CreateAssessmentDto = z.infer<typeof createAssessmentSchema>;
export type UpdateAssessmentDto = z.infer<typeof updateAssessmentSchema>;
