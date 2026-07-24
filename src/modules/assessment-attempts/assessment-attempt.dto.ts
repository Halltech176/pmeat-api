import { z } from 'zod';
import { RoleName } from '../../common/constants/app.constants';
import { uuidSchema } from '../../common/middlewares/validate.middleware';

export const AttemptStatuses = ['IN_PROGRESS', 'SUBMITTED'] as const;
export const ParticipationStatuses = ['PENDING', 'IN_PROGRESS', 'SUBMITTED'] as const;
const ReportCycleStatuses = ['ACTIVE', 'CLOSED'] as const;

export const startAssessmentAttemptSchema = z
  .object({
    assessmentCycleId: uuidSchema,
    targetPmId: uuidSchema.optional(),
  })
  .strict();

const responseValueSchema = z
  .object({
    cycleQuestionId: uuidSchema,
    ratingValue: z.coerce.number().int().optional(),
    booleanValue: z.boolean().optional(),
    selectedOptionValue: z.string().trim().min(1).max(1000).optional(),
    selectedOptionValues: z.array(z.string().trim().min(1).max(1000)).optional(),
    narrativeEvidence: z.string().trim().min(20).max(5000).optional(),
  })
  .strict();

export const followUpParamSchema = z.object({
  id: uuidSchema,
  followUpId: uuidSchema,
});

export const answerAiFollowUpSchema = z
  .object({
    textValue: z.string().trim().min(10).max(5000),
  })
  .strict();

export const saveAssessmentResponsesSchema = z
  .object({
    response: responseValueSchema.optional(),
    responses: z.array(responseValueSchema).length(1).optional(),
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
    audience: z.enum(['SELF', 'STAKEHOLDER']).optional(),
    role: z.string().optional(),
    submittedFrom: z.string().datetime().optional(),
    submittedTo: z.string().datetime().optional(),
    progressStatus: z.enum(ParticipationStatuses).optional(),
  })
  .passthrough();

export const assessmentCycleReportQuerySchema = z
  .object({
    page: z.string().regex(/^\d+$/).optional(),
    limit: z.string().regex(/^\d+$/).optional(),
    search: z.string().trim().max(200).optional(),
    status: z.enum(ReportCycleStatuses).optional(),
    regionId: uuidSchema.optional(),
    role: z.enum(['PM', 'BA', 'LCI']).optional(),
  })
  .strict();

export interface IAssessmentAttemptResponse {
  id: string;
  assessmentAttemptId: string;
  cycleQuestionId: string;
  ratingValue?: number | null;
  booleanValue?: boolean | null;
  selectedOptionValue?: string | null;
  selectedOptionValues?: string[];
  narrativeEvidence?: string | null;
  aiValidationStatus?:
    | 'NOT_RUN'
    | 'PASSED'
    | 'NEEDS_FOLLOW_UP'
    | 'EXHAUSTED_REVIEW_REQUIRED'
    | 'FAILED';
  aiValidationSummary?: string | null;
  aiFollowUps?: unknown;
  createdAt: Date;
  updatedAt: Date;
}

export interface IAssessmentAttempt {
  id: string;
  assessmentCycleId: string;
  userId: string;
  targetPmId?: string | null;
  audience: 'SELF' | 'STAKEHOLDER';
  respondentRole?: RoleName | null;
  participantId?: string | null;
  feedbackRequestId?: string | null;
  status: AttemptStatus;
  totalScore?: number | null;
  averageScore?: number | null;
  maxScore?: number | null;
  aiValidationStatus?:
    | 'NOT_RUN'
    | 'PASSED'
    | 'NEEDS_FOLLOW_UP'
    | 'EXHAUSTED_REVIEW_REQUIRED'
    | 'FAILED';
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
  assessmentCycle?: {
    id: string;
    name: string;
    status: string;
    startDate: Date;
    endDate: Date;
    frontendUrl?: string | null;
    targetRoles: RoleName[];
    sections?: Array<{
      id: string;
      title: string;
      order: number;
      questions: Array<{
        id: string;
        questionText: string;
        questionType: QuestionType;
        scoringMode?: 'NONE' | 'MANUAL';
        trueOptionValue?: string | null;
        isRequired: boolean;
        requiresNarrative?: boolean;
        scaleSize?: number | null;
        minScore?: number | null;
        maxScore?: number | null;
        minLabel?: string | null;
        maxLabel?: string | null;
        options?: Array<{ value: string; score?: number | null; label?: string; order?: number }>;
        order: number;
      }>;
    }>;
  };
}

export type AttemptStatus = (typeof AttemptStatuses)[number];
export type ParticipationStatus = (typeof ParticipationStatuses)[number];
export type QuestionType = 'RATING' | 'BOOLEAN' | 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'DROPDOWN';
export type StartAssessmentAttemptDto = z.infer<typeof startAssessmentAttemptSchema>;
export type SaveAssessmentResponsesDto = z.infer<typeof saveAssessmentResponsesSchema>;
export type AssessmentResponseValueDto = z.infer<typeof responseValueSchema>;
export type AnswerAiFollowUpDto = z.infer<typeof answerAiFollowUpSchema>;
