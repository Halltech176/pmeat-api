import {
  averageScores,
  classifyScore,
  normalizeResponseScore,
  parseClassificationThresholds,
} from './assessment-scoring';

describe('assessment scoring', () => {
  it.each([
    ['RATING', { ratingValue: 4 }, 75],
    ['LINEAR_SCALE', { ratingValue: 4 }, 75],
    ['BOOLEAN', { booleanValue: true }, 100],
    ['SINGLE_CHOICE', { selectedOptionValue: 'strong' }, 100],
    ['DROPDOWN', { selectedOptionValue: 'strong' }, 100],
    ['MULTIPLE_CHOICE', { selectedOptionValues: ['weak', 'strong'] }, 75],
  ])('normalizes %s responses', (questionType, values, expected) => {
    expect(
      normalizeResponseScore({
        ratingValue: null,
        booleanValue: null,
        selectedOptionValue: null,
        selectedOptionValues: [],
        ...values,
        question: {
          questionType,
          minScore: 1,
          maxScore: 5,
          options: [
            { value: 'weak', score: 1 },
            { value: 'strong', score: 2 },
          ],
        },
      }),
    ).toBe(expected);
  });

  it('supports configurable boolean weights', () => {
    expect(
      normalizeResponseScore({
        ratingValue: null,
        booleanValue: false,
        selectedOptionValue: null,
        selectedOptionValues: [],
        question: {
          questionType: 'BOOLEAN',
          minScore: null,
          maxScore: null,
          trueScore: 40,
          falseScore: 80,
          options: [],
        },
      }),
    ).toBe(100);

    expect(
      normalizeResponseScore({
        ratingValue: null,
        booleanValue: true,
        selectedOptionValue: null,
        selectedOptionValues: [],
        question: {
          questionType: 'BOOLEAN',
          minScore: null,
          maxScore: null,
          trueScore: 40,
          falseScore: 80,
          options: [],
        },
      }),
    ).toBe(50);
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
