import {
  averageScores,
  classifyScore,
  normalizeResponseScore,
  parseClassificationThresholds,
} from './assessment-scoring';

describe('assessment scoring', () => {
  it.each([
    [
      'RATING',
      { ratingValue: 4 },
      {
        questionType: 'RATING',
        scaleSize: 5,
        minScore: null,
        maxScore: null,
        options: [
          { value: 'rating_1', score: 1, order: 1 },
          { value: 'rating_2', score: 2, order: 2 },
          { value: 'rating_3', score: 3, order: 3 },
          { value: 'rating_4', score: 4, order: 4 },
          { value: 'rating_5', score: 5, order: 5 },
        ],
      },
      80,
    ],
    [
      'BOOLEAN',
      { booleanValue: true },
      {
        questionType: 'BOOLEAN',
        trueOptionValue: 'true',
        scaleSize: null,
        minScore: null,
        maxScore: null,
        options: [
          { value: 'false', score: 0, order: 1 },
          { value: 'true', score: 1, order: 2 },
        ],
      },
      100,
    ],
    [
      'SINGLE_CHOICE',
      { selectedOptionValue: 'strong' },
      {
        questionType: 'SINGLE_CHOICE',
        scaleSize: null,
        minScore: null,
        maxScore: null,
        options: [
          { value: 'weak', score: 1, order: 1 },
          { value: 'strong', score: 2, order: 2 },
        ],
      },
      100,
    ],
    [
      'DROPDOWN',
      { selectedOptionValue: 'strong' },
      {
        questionType: 'DROPDOWN',
        scaleSize: null,
        minScore: null,
        maxScore: null,
        options: [
          { value: 'weak', score: 1, order: 1 },
          { value: 'strong', score: 2, order: 2 },
        ],
      },
      100,
    ],
    [
      'MULTIPLE_CHOICE',
      { selectedOptionValues: ['weak', 'strong'] },
      {
        questionType: 'MULTIPLE_CHOICE',
        scaleSize: null,
        minScore: null,
        maxScore: null,
        options: [
          { value: 'weak', score: 1, order: 1 },
          { value: 'strong', score: 2, order: 2 },
        ],
      },
      75,
    ],
  ])('normalizes %s responses', (_questionType, values, question, expected) => {
    expect(
      normalizeResponseScore({
        ratingValue: null,
        booleanValue: null,
        selectedOptionValue: null,
        selectedOptionValues: [],
        ...values,
        question,
      }),
    ).toBe(expected);
  });

  it('uses trueOptionValue to map semantic booleans onto boolean options', () => {
    expect(
      normalizeResponseScore({
        ratingValue: null,
        booleanValue: false,
        selectedOptionValue: null,
        selectedOptionValues: [],
        question: {
          questionType: 'BOOLEAN',
          trueOptionValue: 'yes',
          scaleSize: null,
          minScore: null,
          maxScore: null,
          options: [
            { value: 'no', score: 1, order: 1 },
            { value: 'yes', score: 2, order: 2 },
          ],
        },
      }),
    ).toBe(50);

    expect(
      normalizeResponseScore({
        ratingValue: null,
        booleanValue: true,
        selectedOptionValue: null,
        selectedOptionValues: [],
        question: {
          questionType: 'BOOLEAN',
          trueOptionValue: 'yes',
          scaleSize: null,
          minScore: null,
          maxScore: null,
          options: [
            { value: 'no', score: 1, order: 1 },
            { value: 'yes', score: 2, order: 2 },
          ],
        },
      }),
    ).toBe(100);
  });

  it('returns no score when scoringMode is NONE', () => {
    expect(
      normalizeResponseScore({
        ratingValue: null,
        booleanValue: true,
        selectedOptionValue: null,
        selectedOptionValues: [],
        question: {
          questionType: 'BOOLEAN',
          scoringMode: 'NONE',
          trueOptionValue: 'yes',
          scaleSize: null,
          minScore: null,
          maxScore: null,
          options: [
            { value: 'no', score: 0, order: 1 },
            { value: 'yes', score: 0, order: 2 },
          ],
        },
      }),
    ).toBeNull();
  });

  it('uses one threshold parser and classifier', () => {
    const thresholds = parseClassificationThresholds([
      { classification: 'EXCEPTIONAL', minPercent: 95 },
      { classification: 'STRONG', minPercent: 80 },
      { classification: 'DEVELOPING', minPercent: 60 },
      { classification: 'NEEDS_SUPPORT', minPercent: 0 },
    ]);
    expect(classifyScore(94, thresholds)).toBe('STRONG');
    expect(classifyScore(null, thresholds)).toBe('INSUFFICIENT_DATA');
    expect(averageScores([80, null, 100])).toBe(90);
  });
});
