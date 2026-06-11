import { formatRatingAwareFollowUp } from './assessment-attempt.ai';

describe('assessment attempt AI wording', () => {
  it('explains the selected response meaning without exposing its numeric value', () => {
    const question = formatRatingAwareFollowUp(
      'Can you clarify why you rated yourself a 2 despite the detailed example?',
      {
        id: 'question-id',
        questionText: 'How consistently do you define measurable objectives?',
        questionType: 'RATING',
        isRequired: true,
        minScore: 1,
        maxScore: 5,
      },
      {
        cycleQuestionId: 'question-id',
        ratingValue: 2,
        narrativeEvidence: 'A detailed example.',
      },
    );

    expect(question).not.toContain('2 out of 5');
    expect(question).not.toMatch(/\b2\b/);
    expect(question).toContain('below expectations or inconsistent');
    expect(question).not.toContain('rated yourself a 2');
    expect(question).toContain('selected this response');
  });
});
