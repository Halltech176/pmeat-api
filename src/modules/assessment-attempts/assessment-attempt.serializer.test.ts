import {
  serializeAssessmentAttempt,
  serializeAssessmentAttemptResultBreakdown,
} from './assessment-attempt.serializer';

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

  it('adds section trend details by matching previous cycle sections on title', () => {
    const currentAttempt = {
      id: 'attempt-id',
      assessmentCycleId: 'cycle-id',
      userId: 'pm-id',
      targetPmId: null,
      audience: 'SELF',
      respondentRole: 'PM',
      status: 'SUBMITTED',
      totalScore: 3,
      averageScore: 1.5,
      maxScore: 6,
      startedAt: new Date(),
      submittedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
      user: { id: 'pm-id', firstName: 'Pat', lastName: 'Manager', email: 'pm@example.com' },
      responses: [
        {
          id: 'response-1',
          assessmentAttemptId: 'attempt-id',
          cycleQuestionId: 'current-q1',
          selectedOptionValue: 'met',
          selectedOptionValues: [],
          narrativeEvidence: 'Evidence for current attempt.',
          aiValidationStatus: 'PASSED',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      assessmentCycle: {
        id: 'cycle-id',
        name: 'Current Cycle',
        status: 'COMPLETED',
        startDate: new Date(),
        endDate: new Date(),
        targetRoles: ['PM'],
        sections: [
          {
            id: 'current-section',
            title: 'Delivery',
            order: 1,
            audience: 'SELF',
            targetRole: 'PM',
            questions: [
              {
                id: 'current-q1',
                questionText: 'Question 1',
                questionType: 'SINGLE_CHOICE',
                scoringMode: 'MANUAL',
                isRequired: true,
                requiresNarrative: true,
                order: 1,
                options: [
                  { value: 'met', label: 'Met', score: 3, order: 1 },
                  { value: 'missed', label: 'Missed', score: 0, order: 2 },
                ],
              },
              {
                id: 'current-q2',
                questionText: 'Question 2',
                questionType: 'SINGLE_CHOICE',
                scoringMode: 'MANUAL',
                isRequired: true,
                requiresNarrative: true,
                order: 2,
                options: [
                  { value: 'met', label: 'Met', score: 3, order: 1 },
                  { value: 'missed', label: 'Missed', score: 0, order: 2 },
                ],
              },
            ],
          },
        ],
      },
    } as never;

    const previousAttempt = {
      id: 'previous-attempt-id',
      assessmentCycleId: 'previous-cycle-id',
      userId: 'pm-id',
      targetPmId: null,
      audience: 'SELF',
      respondentRole: 'PM',
      status: 'SUBMITTED',
      totalScore: 6,
      averageScore: 3,
      maxScore: 6,
      startedAt: new Date(),
      submittedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
      user: { id: 'pm-id', firstName: 'Pat', lastName: 'Manager', email: 'pm@example.com' },
      responses: [
        {
          id: 'previous-response-1',
          assessmentAttemptId: 'previous-attempt-id',
          cycleQuestionId: 'previous-q1',
          selectedOptionValue: 'met',
          selectedOptionValues: [],
          narrativeEvidence: 'Previous evidence 1.',
          aiValidationStatus: 'PASSED',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: 'previous-response-2',
          assessmentAttemptId: 'previous-attempt-id',
          cycleQuestionId: 'previous-q2',
          selectedOptionValue: 'met',
          selectedOptionValues: [],
          narrativeEvidence: 'Previous evidence 2.',
          aiValidationStatus: 'PASSED',
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      assessmentCycle: {
        id: 'previous-cycle-id',
        name: 'Previous Cycle',
        status: 'COMPLETED',
        startDate: new Date(),
        endDate: new Date(),
        targetRoles: ['PM'],
        sections: [
          {
            id: 'previous-section',
            title: 'Delivery',
            order: 1,
            audience: 'SELF',
            targetRole: 'PM',
            questions: [
              {
                id: 'previous-q1',
                questionText: 'Question 1',
                questionType: 'SINGLE_CHOICE',
                scoringMode: 'MANUAL',
                isRequired: true,
                requiresNarrative: true,
                order: 1,
                options: [
                  { value: 'met', label: 'Met', score: 3, order: 1 },
                  { value: 'missed', label: 'Missed', score: 0, order: 2 },
                ],
              },
              {
                id: 'previous-q2',
                questionText: 'Question 2',
                questionType: 'SINGLE_CHOICE',
                scoringMode: 'MANUAL',
                isRequired: true,
                requiresNarrative: true,
                order: 2,
                options: [
                  { value: 'met', label: 'Met', score: 3, order: 1 },
                  { value: 'missed', label: 'Missed', score: 0, order: 2 },
                ],
              },
            ],
          },
        ],
      },
    } as never;

    const serialized = serializeAssessmentAttemptResultBreakdown(currentAttempt, {
      previousAttempt,
    }) as {
      competencyPerformance: {
        sections: Array<{
          title: string;
          normalizedScore: number | null;
          trend: {
            previousTitle: string | null;
            previousNormalizedScore: number | null;
            currentNormalizedScore: number | null;
            scoreChange: number | null;
            percentageChange: number | null;
            direction: string;
          } | null;
        }>;
      };
      sections: Array<{
        summary: {
          trend: {
            previousTitle: string | null;
            previousNormalizedScore: number | null;
            currentNormalizedScore: number | null;
            direction: string;
          };
        };
      }>;
    };

    expect(serialized.competencyPerformance.sections[0]).toMatchObject({
      title: 'Delivery',
      normalizedScore: 50,
      trend: {
        previousTitle: 'Delivery',
        previousNormalizedScore: 100,
        currentNormalizedScore: 50,
        scoreChange: -50,
        percentageChange: -50,
        direction: 'DECREASED',
      },
    });
    expect(serialized.sections[0]?.summary.trend).toMatchObject({
      previousTitle: 'Delivery',
      previousNormalizedScore: 100,
      currentNormalizedScore: 50,
      direction: 'DECREASED',
    });
  });
});
