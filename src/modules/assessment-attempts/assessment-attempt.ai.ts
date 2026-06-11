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
  confidenceScore: z.number().min(0).max(100),
  discrepancyScore: z.number().min(0).max(10),
  evidenceQuality: z.enum(['STRONG', 'ADEQUATE', 'WEAK', 'MISSING']),
  reasonCode: z.enum([
    'CONSISTENT',
    'INSUFFICIENT_DETAIL',
    'RATING_EVIDENCE_MISMATCH',
    'UNVERIFIABLE_EVIDENCE',
    'MISSING_OUTCOME',
  ]),
  expectedEvidence: z.string().nullable(),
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

function ratingInterpretation(value: number, minScore: number, maxScore: number): string {
  if (minScore === 1 && maxScore === 5) {
    return (
      {
        1: 'significant support is needed',
        2: 'performance is below expectations or inconsistent',
        3: 'performance generally meets expectations',
        4: 'performance is strong and consistent',
        5: 'performance is exceptional or exemplary',
      }[value] ?? 'the selected level on the assessment scale'
    );
  }
  const position = (value - minScore) / Math.max(1, maxScore - minScore);
  if (position <= 0.2) return 'the lower end of the assessment scale';
  if (position <= 0.4) return 'a below-midpoint level on the assessment scale';
  if (position <= 0.6) return 'the midpoint of the assessment scale';
  if (position <= 0.8) return 'an above-midpoint level on the assessment scale';
  return 'the upper end of the assessment scale';
}

function selectedRatingContext(
  question: AssessmentQuestionContext,
  response: AssessmentResponseValueDto,
) {
  if (response.ratingValue === undefined) return null;
  const minScore = question.minScore ?? 1;
  const maxScore = question.maxScore ?? 5;
  return {
    value: response.ratingValue,
    minScore,
    maxScore,
    interpretation: ratingInterpretation(response.ratingValue, minScore, maxScore),
  };
}

function contextualizeFollowUp(
  question: string | null,
  rating: ReturnType<typeof selectedRatingContext>,
): string | null {
  if (!question || !rating) return question;
  const context = `Your selected response indicates ${rating.interpretation}.`;
  const bareRatingPattern = new RegExp(
    `(?:rated yourself|selected(?: a rating of)?|chose(?: a rating of)?)\\s+(?:a\\s+)?${rating.value}(?:\\s+out\\s+of\\s+${rating.maxScore})?\\b`,
    'gi',
  );
  const clarifiedQuestion = question.replace(bareRatingPattern, 'selected this response');
  return cleanQuestion(`${context} ${clarifiedQuestion}`);
}

export function formatRatingAwareFollowUp(
  question: string | null,
  assessmentQuestion: AssessmentQuestionContext,
  response: AssessmentResponseValueDto,
): string | null {
  return contextualizeFollowUp(question, selectedRatingContext(assessmentQuestion, response));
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
    const canAskFollowUp = input.followUps.length < input.maxFollowUps;
    const ratingContext = selectedRatingContext(input.question, input.response);
    const result = await generateStructuredText({
      model: model(),
      system:
        'You validate PM self-assessment answers. Compare the internally stored rating with the narrative evidence without assuming that detailed evidence automatically deserves a higher rating. Return only the requested structured object. discrepancyScore is 0-10; scores 6-10 require follow-up while follow-ups remain. Ask at most one concise, evidence-seeking question only when clarification is materially needed. The user selected a descriptive response in the frontend and may not know its numeric value. Never mention the numeric rating, score, or scale position. Refer only to the meaning of the selected response. Ask the user to reconcile any apparent difference between that meaning and their evidence.',
      output: objectOutput({ schema: questionValidationSchema }),
      prompt: JSON.stringify({
        task: 'validate_assessment_response',
        policy: {
          maxFollowUps: input.maxFollowUps,
          remainingFollowUps: Math.max(0, input.maxFollowUps - input.followUps.length),
          canAskFollowUp,
          mustPassWhenFollowUpsExhausted: !canAskFollowUp,
          followUpLimitIsMaximumNotTarget: true,
        },
        question: input.question,
        response: input.response,
        selectedRating: ratingContext,
        answeredFollowUps,
      }),
      temperature: 0.1,
    });
    const output = questionValidationSchema.parse(result.output);

    const needsFollowUp = output.discrepancyScore >= 6 || output.status === 'NEEDS_FOLLOW_UP';
    const status = !canAskFollowUp
      ? 'EXHAUSTED_REVIEW_REQUIRED'
      : needsFollowUp
        ? 'NEEDS_FOLLOW_UP'
        : 'PASSED';
    const followUpQuestion =
      status === 'NEEDS_FOLLOW_UP'
        ? formatRatingAwareFollowUp(
            cleanQuestion(output.followUpQuestion),
            input.question,
            input.response,
          )
        : null;
    return {
      aiValidationStatus:
        status === 'EXHAUSTED_REVIEW_REQUIRED'
          ? 'EXHAUSTED_REVIEW_REQUIRED'
          : status === 'NEEDS_FOLLOW_UP' && followUpQuestion
            ? 'NEEDS_FOLLOW_UP'
            : 'PASSED',
      aiValidationSummary: cleanSummary(
        output.summary,
        status === 'NEEDS_FOLLOW_UP'
          ? 'AI validation needs additional evidence before this answer can pass.'
          : 'AI validation passed for this question.',
      ),
      confidenceScore: clampPercent(output.confidenceScore),
      discrepancyScore: Math.max(0, Math.min(10, Number(output.discrepancyScore.toFixed(1)))),
      evidenceQuality: output.evidenceQuality,
      reasonCode: output.reasonCode,
      expectedEvidence: cleanQuestion(output.expectedEvidence),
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
          `Use NEEDS_FOLLOW_UP only when the submission has material review risks. Return zero to ${aiConfig.maxFollowUps} specific follow-up questions based on actual need. The limit is a maximum, not a target.`,
        score: input.score,
        responses: input.responses,
      }),
      temperature: 0.1,
    });
    const output = submissionRecommendationSchema.parse(result.output);

    const questions = output.recommendedFollowUpQuestions
      .map((question) => cleanQuestion(question))
      .filter((question): question is string => Boolean(question))
      .slice(0, aiConfig.maxFollowUps);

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
