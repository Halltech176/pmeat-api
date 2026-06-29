import { serializeAssessmentAttempt } from './assessment-attempt.serializer';

describe('assessment attempt serializer', () => {
  it('never returns stakeholder questions as the next PM self-assessment question', () => {
    const serialized = serializeAssessmentAttempt(
      {
        id: 'attempt-id',
        assessmentCycleId: 'cycle-id',
        userId: 'pm-id',
        targetPmId: null,
        audience: 'SELF',
        respondentRole: 'PM',
        status: 'IN_PROGRESS',
        startedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        responses: [
          {
            id: 'response-id',
            assessmentAttemptId: 'attempt-id',
            cycleQuestionId: 'pm-question',
            ratingValue: 4,
            textValue: null,
            booleanValue: null,
            selectedOptionValue: null,
            selectedOptionValues: [],
            narrativeEvidence: 'Evidence',
            aiValidationStatus: 'PASSED',
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ],
        assessmentCycle: {
          id: 'cycle-id',
          name: 'Cycle',
          status: 'ACTIVE',
          startDate: new Date(),
          endDate: new Date(),
          targetRoles: ['PM', 'BA'],
          sections: [
            {
              id: 'pm-section',
              audience: 'SELF',
              targetRole: 'PM',
              questions: [
                {
                  id: 'pm-question',
                  questionText: 'PM question',
                  questionType: 'RATING',
                  isRequired: true,
                  requiresNarrative: true,
                  order: 1,
                  minScore: 1,
                  maxScore: 5,
                  options: [],
                },
              ],
            },
            {
              id: 'ba-section',
              audience: 'STAKEHOLDER',
              targetRole: 'BA',
              questions: [
                {
                  id: 'stakeholder-question',
                  questionText: "Rate the PM's contribution.",
                  questionType: 'RATING',
                  isRequired: true,
                  requiresNarrative: true,
                  order: 1,
                  minScore: 1,
                  maxScore: 5,
                  options: [],
                },
              ],
            },
          ],
        },
      } as never,
      { compact: true },
    ) as {
      nextAction: string;
      nextQuestion: unknown;
      navigation: { firstIncompleteQuestionId: string | null; canNavigateFreely: boolean };
    };

    expect(serialized.nextAction).toBe('SUBMIT');
    expect(serialized.nextQuestion).toBeNull();
    expect(serialized.navigation).toEqual({
      firstIncompleteQuestionId: null,
      pendingFollowUpId: null,
      pendingFollowUpQuestionId: null,
      canNavigateFreely: true,
    });
  });

  it('does not expose option scores in serialized cycle questions', () => {
    const serialized = serializeAssessmentAttempt(
      {
        id: 'attempt-id',
        assessmentCycleId: 'cycle-id',
        userId: 'pm-id',
        targetPmId: null,
        audience: 'SELF',
        respondentRole: 'PM',
        status: 'IN_PROGRESS',
        startedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        responses: [],
        assessmentCycle: {
          id: 'cycle-id',
          name: 'Cycle',
          status: 'ACTIVE',
          startDate: new Date(),
          endDate: new Date(),
          targetRoles: ['PM'],
          sections: [
            {
              id: 'pm-section',
              audience: 'SELF',
              targetRole: 'PM',
              questions: [
                {
                  id: 'pm-question',
                  questionText: 'PM question',
                  questionType: 'RATING',
                  isRequired: true,
                  requiresNarrative: true,
                  order: 1,
                  minScore: 1,
                  maxScore: 5,
                  options: [{ id: 'opt-1', label: 'Strong', value: 'strong', score: 5, order: 1 }],
                },
              ],
            },
          ],
        },
      } as never,
      { includeCycleStructure: true },
    ) as {
      assessmentCycle: {
        sections: Array<{
          questions: Array<{
            isComplete: boolean;
            aiValidationStatus: string | null;
            options: Array<Record<string, unknown>>;
          }>;
        }>;
      };
    };

    expect(serialized.assessmentCycle.sections[0]?.questions[0]?.options[0]).toEqual({
      id: 'opt-1',
      label: 'Strong',
      value: 'strong',
      order: 1,
    });
    expect(serialized.assessmentCycle.sections[0]?.questions[0]?.isComplete).toBe(false);
    expect(serialized.assessmentCycle.sections[0]?.questions[0]?.aiValidationStatus).toBeNull();
  });
});
