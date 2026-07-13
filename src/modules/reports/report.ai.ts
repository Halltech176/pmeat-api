import { openai } from '@ai-sdk/openai';
import { generateText, Output } from 'ai';
import { z } from 'zod';
import { aiConfig } from '../../config';

const reportAnalysisSchema = z.object({
  executiveSummary: z.string().min(20).max(1500),
  insights: z
    .array(
      z.object({
        type: z.enum(['STRENGTH', 'DEVELOPMENT_AREA', 'ALIGNMENT_GAP', 'FEEDBACK_THEME', 'RISK']),
        title: z.string().min(2).max(160),
        narrative: z.string().min(10).max(1000),
        competencyKey: z.string().nullable(),
        evidenceRefs: z.array(z.string()).max(10),
        confidence: z.number().min(0).max(100),
      }),
    )
    .max(12),
  recommendations: z
    .array(
      z.object({
        title: z.string().min(2).max(160),
        rationale: z.string().min(10).max(1000),
        action: z.string().min(10).max(1000),
        successMeasure: z.string().min(5).max(500),
        competencyKey: z.string().nullable(),
        priority: z.enum(['LOW', 'MEDIUM', 'HIGH']),
      }),
    )
    .max(8),
  partnershipHealth: z.object({
    classification: z.enum(['THRIVING', 'STABLE', 'WATCH', 'AT_RISK', 'INSUFFICIENT_DATA']),
    narrative: z.string().min(10).max(1000),
  }),
  risks: z
    .array(
      z.object({
        severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
        title: z.string().min(2).max(160),
        description: z.string().min(10).max(1000),
        competencyKey: z.string().nullable(),
        evidenceRefs: z.array(z.string()).max(10),
      }),
    )
    .max(8),
});

const generateStructuredText = generateText as unknown as (
  options: Record<string, unknown>,
) => Promise<{ output: unknown }>;
const objectOutput = Output.object as unknown as (options: { schema: unknown }) => unknown;

function model() {
  if (aiConfig.gatewayApiKey) return aiConfig.model;
  return openai(aiConfig.model.replace(/^openai\//, ''));
}

export type ReportAiAnalysis = z.infer<typeof reportAnalysisSchema>;

export const ReportAiService = {
  async analyze(input: unknown): Promise<ReportAiAnalysis> {
    const result = await generateStructuredText({
      model: model(),
      system:
        'You are the PMEAT assessment analyst. Produce development-focused, evidence-grounded analysis. Address the PM directly in second person using "you" and "your", and avoid phrases like "the PM". Every insight, recommendation, and risk competencyKey must be null or copied exactly from input.allowedCompetencyKeys; never paraphrase, translate, or invent a competency key. Never invent facts, people, events, URLs, or learning resources. Reference only evidence IDs supplied in the input. Distinguish self-assessment from stakeholder feedback and supervisor commentary. Do not mention internal IDs, object keys, or technical labels in titles/narratives. Avoid generic wording like "item" or "items"; use plain business language such as responses, feedback, or observations. Avoid vague statements about "score" unless tied to a clear competency interpretation in plain language. Return only the requested structured object.',
      output: objectOutput({ schema: reportAnalysisSchema }),
      prompt: JSON.stringify({
        task: 'generate_pm_assessment_analysis',
        schemaVersion: 1,
        input,
      }),
      temperature: 0.1,
    });
    return reportAnalysisSchema.parse(result.output);
  },
};
