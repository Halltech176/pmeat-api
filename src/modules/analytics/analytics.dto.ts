import { z } from 'zod';
import { RoleNames, UserStatus } from '../../common/constants/app.constants';
import { uuidSchema } from '../../common/middlewares/validate.middleware';

const roleValues = [
  RoleNames.ADMIN,
  RoleNames.SUPERVISOR,
  RoleNames.PM,
  RoleNames.BA,
  RoleNames.LCI,
] as const;
const statusValues = [
  UserStatus.ACTIVE,
  UserStatus.PENDING,
  UserStatus.INACTIVE,
  UserStatus.SUSPENDED,
] as const;
const cycleStatusValues = [
  'DRAFT',
  'SCHEDULED',
  'ACTIVE',
  'UNDER_REVIEW',
  'COMPLETED',
  'CANCELLED',
] as const;
const participantStatusValues = ['PENDING', 'IN_PROGRESS', 'SUBMITTED'] as const;
const reportStatusValues = ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'] as const;

function normalizeEnum(values: readonly string[]) {
  return (value: unknown) => {
    if (typeof value !== 'string') return value;
    return values.find((item) => item.toLowerCase() === value.toLowerCase()) ?? value;
  };
}

export const userAnalyticsQuerySchema = z
  .object({
    regionId: uuidSchema.optional(),
    role: z.preprocess(normalizeEnum(roleValues), z.enum(roleValues)).optional(),
    status: z.preprocess(normalizeEnum(statusValues), z.enum(statusValues)).optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
  })
  .strict()
  .refine((query) => !query.from || !query.to || new Date(query.from) <= new Date(query.to), {
    message: 'from must be earlier than or equal to to',
    path: ['from'],
  });

export const assessmentFlowAnalyticsQuerySchema = z
  .object({
    cycleId: uuidSchema.optional(),
    regionId: uuidSchema.optional(),
    role: z.preprocess(normalizeEnum(roleValues), z.enum(roleValues)).optional(),
    cycleStatus: z
      .preprocess(normalizeEnum(cycleStatusValues), z.enum(cycleStatusValues))
      .optional(),
    participantStatus: z
      .preprocess(normalizeEnum(participantStatusValues), z.enum(participantStatusValues))
      .optional(),
    reportStatus: z
      .preprocess(normalizeEnum(reportStatusValues), z.enum(reportStatusValues))
      .optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
  })
  .strict()
  .refine((query) => !query.from || !query.to || new Date(query.from) <= new Date(query.to), {
    message: 'from must be earlier than or equal to to',
    path: ['from'],
  });

export const insightAnalyticsQuerySchema = assessmentFlowAnalyticsQuerySchema;

export const selfAssessmentParamsSchema = z
  .object({
    cycleId: uuidSchema,
  })
  .strict();

export type UserAnalyticsQuery = z.infer<typeof userAnalyticsQuerySchema>;
