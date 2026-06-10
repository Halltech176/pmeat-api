import { openai } from '@ai-sdk/openai';
import { generateText, Output } from 'ai';
import { z } from 'zod';
import { aiConfig } from '../../config';
import { AssessmentResponseValueDto } from './assessment-attempt.dto';

export type AiFollowUpQuestion = {
  id: string;
  source: 'AI';
  parentCycleQuestionId: string;
  questionText: string;
  questionType: 'TEXT';
  isRequired: true;
  order: number;
  status: 'PENDING' | 'ANSWERED';
  textValue: string | null;
  createdAt: string;
  answeredAt: string | null;
};

type AssessmentQuestionContext = {
  id: string;
  questionText: string;
  questionType: string;
  isRequired: boolean;
  minScore?: number | null;
  maxScore?: number | null;
  requiresNarrative?: boolean;
  options?: Array<{ value: string; score?: number | null }>;
};

type SubmissionResponseContext = {
  cycleQuestionId: string;
  questionText: string;
  questionType: string;
  answer: AssessmentResponseValueDto;
};

type SubmissionScoreContext = {
  totalScore: number;
  averageScore: number;
  maxScore: number;
  isStakeholder: boolean;
};

const questionValidationSchema = z.object({
  status: z.enum(['PASSED', 'NEEDS_FOLLOW_UP']),
  summary: z.string(),
  confidenceScore: z.number(),
  followUpQuestion: z.string().nullable(),
});

const submissionRecommendationSchema = z.object({
  status: z.enum(['PASSED', 'NEEDS_FOLLOW_UP']),
  summary: z.string(),
  recommendedFollowUpQuestions: z.array(z.string()),
});

const generateStructuredText = generateText as unknown as (
  options: Record<string, unknown>,
) => Promise<{ output: unknown }>;
const objectOutput = Output.object as unknown as (options: { schema: unknown }) => unknown;

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function cleanSummary(value: string, fallback: string): string {
  const cleaned = value.trim().replace(/\s+/g, ' ');
  return cleaned.length > 0 ? cleaned.slice(0, 500) : fallback;
}

function cleanQuestion(value: string | null | undefined): string | null {
  const cleaned = value?.trim().replace(/\s+/g, ' ');
  return cleaned ? cleaned.slice(0, 240) : null;
}

function model() {
  if (aiConfig.gatewayApiKey) return aiConfig.model;
  return openai(aiConfig.model.replace(/^openai\//, ''));
}

export const AssessmentAttemptAiService = {
  async validateQuestion(input: {
    question: AssessmentQuestionContext;
    response: AssessmentResponseValueDto;
    followUps: AiFollowUpQuestion[];
    maxFollowUps: number;
  }) {
    const answeredFollowUps = input.followUps.filter(
      (followUp) => followUp.status === 'ANSWERED' && Boolean(followUp.textValue?.trim()),
    );
    const canAskFollowUp = answeredFollowUps.length < input.maxFollowUps;
    const result = await generateStructuredText({
      model: model(),
      system:
        'You validate performance assessment answers. Return only the requested structured object. Pass answers with concrete, relevant evidence. Ask one concise follow-up only when the answer needs more specific evidence.',
      output: objectOutput({ schema: questionValidationSchema }),
      prompt: JSON.stringify({
        task: 'validate_assessment_response',
        policy: {
          maxFollowUps: input.maxFollowUps,
          canAskFollowUp,
          mustPassWhenFollowUpsExhausted: !canAskFollowUp,
        },
        question: input.question,
        response: input.response,
        answeredFollowUps,
      }),
      temperature: 0.1,
    });
    const output = questionValidationSchema.parse(result.output);

    const status = !canAskFollowUp ? 'PASSED' : output.status;
    const followUpQuestion =
      status === 'NEEDS_FOLLOW_UP' ? cleanQuestion(output.followUpQuestion) : null;
    return {
      aiValidationStatus:
        status === 'NEEDS_FOLLOW_UP' && followUpQuestion ? 'NEEDS_FOLLOW_UP' : 'PASSED',
      aiValidationSummary: cleanSummary(
        output.summary,
        status === 'NEEDS_FOLLOW_UP'
          ? 'AI validation needs additional evidence before this answer can pass.'
          : 'AI validation passed for this question.',
      ),
      confidenceScore: clampPercent(output.confidenceScore),
      followUpQuestion,
    } as const;
  },

  async recommendForSubmission(input: {
    score: SubmissionScoreContext;
    responses: SubmissionResponseContext[];
  }) {
    const result = await generateStructuredText({
      model: model(),
      system:
        'You provide supervisor-facing recommendations for completed performance assessment submissions. Return only the requested structured object.',
      output: objectOutput({ schema: submissionRecommendationSchema }),
      prompt: JSON.stringify({
        task: 'recommend_assessment_submission_review',
        instruction:
          'Use NEEDS_FOLLOW_UP only when the submission has material review risks. Provide no more than three specific follow-up questions.',
        score: input.score,
        responses: input.responses,
      }),
      temperature: 0.1,
    });
    const output = submissionRecommendationSchema.parse(result.output);

    const questions = output.recommendedFollowUpQuestions
      .map((question) => cleanQuestion(question))
      .filter((question): question is string => Boolean(question))
      .slice(0, 3);

    return {
      aiValidationStatus: output.status,
      aiValidationSummary: cleanSummary(
        output.summary,
        output.status === 'NEEDS_FOLLOW_UP'
          ? 'AI recommends supervisor follow-up for this submission.'
          : 'AI recommends this submission is ready for review.',
      ),
      aiFollowUpQuestions: output.status === 'NEEDS_FOLLOW_UP' ? questions : [],
    } as const;
  },
};
