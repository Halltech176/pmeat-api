import { ResultClassification } from '@prisma/client';

export type ClassificationThreshold = {
  classification: ResultClassification;
  name?: string;
  minPercent: number;
};

export type PhiAllocation = {
  LCI: number;
  BA: number;
  PM: number;
};

export type GradeBand = {
  minScore: number;
  maxScore: number;
  grade: string;
  label: string;
};

export type ScorableResponse = {
  ratingValue: number | null;
  booleanValue: boolean | null;
  selectedOptionValue: string | null;
  selectedOptionValues: string[];
  question: {
    questionType: string;
    scoringMode?: 'NONE' | 'MANUAL' | null;
    trueOptionValue?: string | null;
    scaleSize?: number | null;
    minScore: number | null;
    maxScore: number | null;
    options: Array<{ value: string; score: number; order?: number }>;
  };
};

export const DEFAULT_CLASSIFICATION_THRESHOLDS: ClassificationThreshold[] = [
  { classification: 'EXCEPTIONAL', minPercent: 90 },
  { classification: 'STRONG', minPercent: 75 },
  { classification: 'DEVELOPING', minPercent: 60 },
  { classification: 'NEEDS_SUPPORT', minPercent: 0 },
];

export const DEFAULT_PHI_ALLOCATION: PhiAllocation = {
  LCI: 40,
  BA: 30,
  PM: 30,
};

export const DEFAULT_GRADE_BANDS: GradeBand[] = [
  { minScore: 90, maxScore: 100, grade: 'A', label: 'Excellent' },
  { minScore: 80, maxScore: 89.99, grade: 'B', label: 'Very Good' },
  { minScore: 70, maxScore: 79.99, grade: 'C', label: 'Good' },
  { minScore: 60, maxScore: 69.99, grade: 'D', label: 'Fair' },
  { minScore: 0, maxScore: 59.99, grade: 'E', label: 'Needs Improvement' },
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
  if (question.scoringMode === 'NONE') return null;
  if (
    question.questionType === 'RATING' &&
    response.ratingValue !== null
  ) {
    const selected = question.options.find((option) => option.order === response.ratingValue);
    const max = Math.max(...question.options.map((option) => option.score), 0);
    return selected && max > 0 ? roundScore((selected.score / max) * 100) : null;
  }
  if (question.questionType === 'BOOLEAN' && response.booleanValue !== null) {
    const trueOptionValue = question.trueOptionValue;
    const selected = question.options.find(
      (option) =>
        option.value ===
        (response.booleanValue
          ? trueOptionValue
          : question.options.find((item) => item.value !== trueOptionValue)?.value),
    );
    const max = Math.max(...question.options.map((option) => option.score), 0);
    const selectedScore = selected?.score ?? null;
    return selectedScore !== null && max > 0 ? roundScore((selectedScore / max) * 100) : null;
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

export function parsePhiAllocation(value: unknown): PhiAllocation {
  if (!value || typeof value !== 'object') return { ...DEFAULT_PHI_ALLOCATION };
  const source = value as Record<string, unknown>;
  const allocation = {
    LCI: typeof source.LCI === 'number' ? source.LCI : DEFAULT_PHI_ALLOCATION.LCI,
    BA: typeof source.BA === 'number' ? source.BA : DEFAULT_PHI_ALLOCATION.BA,
    PM: typeof source.PM === 'number' ? source.PM : DEFAULT_PHI_ALLOCATION.PM,
  };
  return allocation.LCI + allocation.BA + allocation.PM === 100
    ? allocation
    : { ...DEFAULT_PHI_ALLOCATION };
}

export function parseGradeBands(value: unknown): GradeBand[] {
  if (!Array.isArray(value)) return [...DEFAULT_GRADE_BANDS];
  const parsed = value
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const source = item as Record<string, unknown>;
      if (
        typeof source.minScore !== 'number' ||
        typeof source.maxScore !== 'number' ||
        typeof source.grade !== 'string' ||
        typeof source.label !== 'string'
      ) {
        return null;
      }
      return {
        minScore: source.minScore,
        maxScore: source.maxScore,
        grade: source.grade,
        label: source.label,
      };
    })
    .filter((item): item is GradeBand => Boolean(item))
    .sort((left, right) => right.maxScore - left.maxScore);
  return parsed.length ? parsed : [...DEFAULT_GRADE_BANDS];
}

export function gradeForScore(
  score: number | null,
  bands: GradeBand[],
): { grade: string; label: string } | null {
  if (score === null) return null;
  return bands.find((band) => score >= band.minScore && score <= band.maxScore) ?? null;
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
