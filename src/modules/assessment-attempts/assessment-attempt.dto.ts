import { z } from 'zod';
import { RoleName } from '../../common/constants/app.constants';
import { uuidSchema } from '../../common/middlewares/validate.middleware';

export const AttemptStatuses = ['IN_PROGRESS', 'SUBMITTED'] as const;

export const startAssessmentAttemptSchema = z
  .object({
    assessmentCycleId: uuidSchema,
  })
  .strict();

const responseValueSchema = z
  .object({
    questionId: uuidSchema,
    ratingValue: z.coerce.number().int().optional(),
    textValue: z.string().trim().optional(),
    booleanValue: z.boolean().optional(),
    selectedOptionValue: z.string().trim().min(1).max(80).optional(),
    selectedOptionValues: z.array(z.string().trim().min(1).max(80)).optional(),
  })
  .strict();

export const saveAssessmentResponsesSchema = z
  .object({
    responses: z.array(responseValueSchema).min(1),
  })
  .strict();

export const listAssessmentAttemptsQuerySchema = z
  .object({
    page: z.string().regex(/^\d+$/).optional(),
    limit: z.string().regex(/^\d+$/).optional(),
    search: z.string().optional(),
    sort: z.string().optional(),
    sortBy: z.string().optional(),
    order: z.enum(['asc', 'desc']).optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    assessmentCycleId: uuidSchema.optional(),
    userId: uuidSchema.optional(),
    status: z.enum(AttemptStatuses).optional(),
    role: z.string().optional(),
    regionId: uuidSchema.optional(),
    submittedFrom: z.string().datetime().optional(),
    submittedTo: z.string().datetime().optional(),
  })
  .passthrough();

export interface IAssessmentAttemptResponse {
  id: string;
  assessmentAttemptId: string;
  questionId: string;
  ratingValue?: number | null;
  textValue?: string | null;
  booleanValue?: boolean | null;
  selectedOptionValue?: string | null;
  selectedOptionValues?: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface IAssessmentAttempt {
  id: string;
  assessmentCycleId: string;
  userId: string;
  status: AttemptStatus;
  startedAt: Date;
  submittedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  responses?: IAssessmentAttemptResponse[];
  user?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    regionId?: string | null;
    supervisorId?: string | null;
    roles?: Array<{ role: { name: RoleName } }>;
  };
  assessmentCycle?: {
    id: string;
    name: string;
    status: string;
    startDate: Date;
    endDate: Date;
    assessmentTemplateId: string;
    regionId: string;
    targetRoles: RoleName[];
    assessmentTemplate?: {
      id: string;
      name: string;
      isActive: boolean;
      sections: Array<{
        id: string;
        title: string;
        order: number;
        questions: Array<{
          id: string;
          questionText: string;
          questionType: QuestionType;
          isRequired: boolean;
          minScore?: number | null;
          maxScore?: number | null;
          order: number;
        }>;
      }>;
    };
  };
}

export type AttemptStatus = (typeof AttemptStatuses)[number];
export type QuestionType = 'RATING' | 'TEXT' | 'BOOLEAN' | 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE';
export type StartAssessmentAttemptDto = z.infer<typeof startAssessmentAttemptSchema>;
export type SaveAssessmentResponsesDto = z.infer<typeof saveAssessmentResponsesSchema>;
export type AssessmentResponseValueDto = SaveAssessmentResponsesDto['responses'][number];
