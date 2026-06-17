import { ResultClassification } from '@prisma/client';

export type ClassificationThreshold = {
  classification: ResultClassification;
  name?: string;
  minPercent: number;
};

export type ScorableResponse = {
  ratingValue: number | null;
  booleanValue: boolean | null;
  selectedOptionValue: string | null;
  selectedOptionValues: string[];
  question: {
    questionType: string;
    minScore: number | null;
    maxScore: number | null;
    trueScore?: number | null;
    falseScore?: number | null;
    options: Array<{ value: string; score: number }>;
  };
};

export const DEFAULT_CLASSIFICATION_THRESHOLDS: ClassificationThreshold[] = [
  { classification: 'EXCEPTIONAL', minPercent: 90 },
  { classification: 'STRONG', minPercent: 75 },
  { classification: 'DEVELOPING', minPercent: 60 },
  { classification: 'NEEDS_SUPPORT', minPercent: 0 },
];

export function roundScore(value: number): number {
  return Number(value.toFixed(2));
}

export function averageScores(values: Array<number | null>): number | null {
  const present = values.filter((value): value is number => value !== null);
  return present.length
    ? roundScore(present.reduce((sum, value) => sum + value, 0) / present.length)
    : null;
}

export function competencyKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function normalizeResponseScore(response: ScorableResponse): number | null {
  const question = response.question;
  if (
    (question.questionType === 'RATING' || question.questionType === 'LINEAR_SCALE') &&
    response.ratingValue !== null
  ) {
    const min = question.minScore ?? 0;
    const max = question.maxScore ?? 0;
    return max > min ? roundScore(((response.ratingValue - min) / (max - min)) * 100) : null;
  }
  if (question.questionType === 'BOOLEAN' && response.booleanValue !== null) {
    const trueScore = question.trueScore ?? 100;
    const falseScore = question.falseScore ?? 0;
    const max = Math.max(trueScore, falseScore);
    const selectedScore = response.booleanValue ? trueScore : falseScore;
    return max > 0 ? roundScore((selectedScore / max) * 100) : null;
  }
  if (
    (question.questionType === 'SINGLE_CHOICE' || question.questionType === 'DROPDOWN') &&
    response.selectedOptionValue
  ) {
    const selected = question.options.find(
      (option) => option.value === response.selectedOptionValue,
    );
    const max = Math.max(...question.options.map((option) => option.score), 0);
    return selected && max > 0 ? roundScore((selected.score / max) * 100) : null;
  }
  if (question.questionType === 'MULTIPLE_CHOICE' && response.selectedOptionValues.length > 0) {
    const selected = new Set(response.selectedOptionValues);
    const selectedScores = question.options
      .filter((option) => selected.has(option.value))
      .map((option) => option.score);
    const max = Math.max(...question.options.map((option) => option.score), 0);
    return selectedScores.length && max > 0
      ? roundScore(((averageScores(selectedScores) ?? 0) / max) * 100)
      : null;
  }
  return null;
}

export function parseClassificationThresholds(value: unknown): ClassificationThreshold[] {
  if (!Array.isArray(value)) return [...DEFAULT_CLASSIFICATION_THRESHOLDS];
  const parsed = value
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const source = item as Record<string, unknown>;
      if (
        typeof source.classification !== 'string' ||
        typeof source.minPercent !== 'number' ||
        !DEFAULT_CLASSIFICATION_THRESHOLDS.some(
          (threshold) => threshold.classification === source.classification,
        )
      ) {
        return null;
      }
      return {
        classification: source.classification as ResultClassification,
        ...(typeof source.name === 'string' ? { name: source.name } : {}),
        minPercent: source.minPercent,
      };
    })
    .filter((item): item is ClassificationThreshold => Boolean(item))
    .sort((left, right) => right.minPercent - left.minPercent);
  return parsed.length ? parsed : [...DEFAULT_CLASSIFICATION_THRESHOLDS];
}

export function classifyScore(
  score: number | null,
  thresholds: ClassificationThreshold[],
): ResultClassification {
  if (score === null) return 'INSUFFICIENT_DATA';
  return (
    thresholds.find((threshold) => score >= threshold.minPercent)?.classification ?? 'NEEDS_SUPPORT'
  );
}
