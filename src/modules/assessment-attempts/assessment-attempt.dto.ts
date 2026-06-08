import { z } from 'zod';
import { RoleName } from '../../common/constants/app.constants';
import { uuidSchema } from '../../common/middlewares/validate.middleware';

export const AttemptStatuses = ['IN_PROGRESS', 'SUBMITTED'] as const;
export const ReviewStatuses = ['PENDING', 'APPROVED', 'CHANGES_REQUESTED'] as const;

export const startAssessmentAttemptSchema = z
  .object({
    assessmentCycleId: uuidSchema,
    targetPmId: uuidSchema.optional(),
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
    narrativeEvidence: z.string().trim().min(20).max(5000).optional(),
  })
  .strict();

const aiFollowUpAnswerSchema = z
  .object({
    question: z.string().trim().min(5).max(500),
    answer: z.string().trim().min(10).max(5000),
  })
  .strict();

export const saveAssessmentResponsesSchema = z
  .object({
    response: responseValueSchema.optional(),
    responses: z.array(responseValueSchema).length(1).optional(),
    aiFollowUpAnswers: z.array(aiFollowUpAnswerSchema).max(3).optional(),
  })
  .strict()
  .refine((value) => Boolean(value.response) !== Boolean(value.responses), {
    message: 'Submit exactly one response.',
    path: ['response'],
  });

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
    targetPmId: uuidSchema.optional(),
    status: z.enum(AttemptStatuses).optional(),
    reviewStatus: z.enum(ReviewStatuses).optional(),
    role: z.string().optional(),
    regionId: uuidSchema.optional(),
    submittedFrom: z.string().datetime().optional(),
    submittedTo: z.string().datetime().optional(),
  })
  .passthrough();

export const supervisorReviewSchema = z
  .object({
    reviewStatus: z.enum(['APPROVED', 'CHANGES_REQUESTED']),
    notes: z.string().trim().min(5).max(5000).optional(),
  })
  .strict();

export interface IAssessmentAttemptResponse {
  id: string;
  assessmentAttemptId: string;
  questionId: string;
  ratingValue?: number | null;
  textValue?: string | null;
  booleanValue?: boolean | null;
  selectedOptionValue?: string | null;
  selectedOptionValues?: string[];
  narrativeEvidence?: string | null;
  aiValidationStatus?: 'NOT_RUN' | 'PASSED' | 'NEEDS_FOLLOW_UP';
  aiValidationSummary?: string | null;
  aiFollowUpQuestions?: string[];
  aiFollowUpAnswers?: unknown;
  aiFollowUpCount?: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface IAssessmentAttempt {
  id: string;
  assessmentCycleId: string;
  userId: string;
  targetPmId?: string | null;
  status: AttemptStatus;
  reviewStatus?: ReviewStatus;
  reviewedById?: string | null;
  supervisorReviewNotes?: string | null;
  reviewedAt?: Date | null;
  totalScore?: number | null;
  averageScore?: number | null;
  maxScore?: number | null;
  aiValidationStatus?: 'NOT_RUN' | 'PASSED' | 'NEEDS_FOLLOW_UP';
  aiValidationSummary?: string | null;
  aiFollowUpQuestions?: string[];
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
  targetPm?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    regionId?: string | null;
    supervisorId?: string | null;
    roles?: Array<{ role: { name: RoleName } }>;
  } | null;
  reviewedBy?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    regionId?: string | null;
    supervisorId?: string | null;
    roles?: Array<{ role: { name: RoleName } }>;
  } | null;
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
          requiresNarrative?: boolean;
          minScore?: number | null;
          maxScore?: number | null;
          options?: Array<{ value: string; score?: number | null }>;
          order: number;
        }>;
      }>;
    };
  };
}

export type AttemptStatus = (typeof AttemptStatuses)[number];
export type ReviewStatus = (typeof ReviewStatuses)[number];
export type QuestionType = 'RATING' | 'TEXT' | 'BOOLEAN' | 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE';
export type StartAssessmentAttemptDto = z.infer<typeof startAssessmentAttemptSchema>;
export type SaveAssessmentResponsesDto = z.infer<typeof saveAssessmentResponsesSchema>;
export type AssessmentResponseValueDto = z.infer<typeof responseValueSchema>;
export type AiFollowUpAnswerDto = z.infer<typeof aiFollowUpAnswerSchema>;
export type SupervisorReviewDto = z.infer<typeof supervisorReviewSchema>;
