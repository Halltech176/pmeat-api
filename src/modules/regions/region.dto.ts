import { z } from 'zod';
import { labelSchema } from '../../common/validation/common.schemas';

export const createRegionSchema = z.object({
  name: labelSchema,
  code: z
    .string()
    .trim()
    .min(2)
    .max(12)
    .regex(
      /^[A-Za-z0-9_-]+$/,
      'Region code can contain only letters, numbers, hyphens, and underscores',
    )
    .toUpperCase(),
  isDefault: z.boolean().optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

export const updateRegionSchema = createRegionSchema.partial();

export interface IRegion {
  id: string;
  name: string;
  code: string;
  isDefault: boolean;
  status: 'active' | 'inactive';
  createdAt: Date;
  updatedAt: Date;
}

export type RegionDto = z.infer<typeof createRegionSchema>;

export const RegionStatus = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
} as const;
