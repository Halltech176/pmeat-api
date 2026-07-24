/* eslint-disable @typescript-eslint/no-var-requires */
const request = require('supertest') as typeof import('supertest');
const { RoleNames } =
  require('../../../common/constants/app.constants') as typeof import('../../../common/constants/app.constants');
const { createApp } = require('../../../app') as typeof import('../../../app');
const { prisma } = require('../../../database/prisma') as typeof import('../../../database/prisma');
const { createTestUser, getAuthToken } =
  require('../../../../tests/helpers/auth.helper') as typeof import('../../../../tests/helpers/auth.helper');
const { AssessmentCycleService } =
  require('../../assessment-cycles/assessment-cycles.service') as typeof import('../../assessment-cycles/assessment-cycles.service');
const { AssessmentAttemptAiService } =
  require('../assessment-attempt.ai') as typeof import('../assessment-attempt.ai');
const { BackgroundJobService } =
  require('../../../jobs/background-job.service') as typeof import('../../../jobs/background-job.service');

const app = createApp();
let sequence = 0;

type ValidateQuestionInput = Parameters<typeof AssessmentAttemptAiService.validateQuestion>[0];
type RecommendForSubmissionInput = Parameters<
  typeof AssessmentAttemptAiService.recommendForSubmission
>[0];

type AttemptQuestion = {
  id: string;
  questionType: string;
  narrativePrompt?: string | null;
  requiresNarrative?: boolean;
  isAnswered?: boolean;
  isComplete?: boolean;
  requiresFollowUp?: boolean;
  aiValidationStatus?: string | null;
  response?: {
    selectedOptionValue?: string | null;
  } | null;
  options: Array<Record<string, unknown>>;
};

type AttemptNavigation = {
  firstIncompleteQuestionId?: string | null;
  pendingFollowUpId?: string | null;
  pendingFollowUpQuestionId?: string | null;
  canNavigateFreely?: boolean;
};

type FullAttemptResponseBody = {
  nextAction?: string;
  nextQuestion?: {
    id: string;
    source?: string;
    answerEndpoint?: string;
  } | null;
  canSubmit?: boolean;
  navigation?: AttemptNavigation;
  assessmentCycle: {
    sections: Array<{ questions: AttemptQuestion[] }>;
  };
};

type CompactAttemptResponseBody = {
  nextAction?: string;
  nextQuestion?: {
    id: string;
    source?: string;
    answerEndpoint?: string;
  } | null;
  canSubmit?: boolean;
  navigation?: AttemptNavigation;
};

function choiceQuestionOptions(payload: FullAttemptResponseBody) {
  const question = payload.assessmentCycle.sections[0]?.questions.find(
    (question) => question.questionType === 'SINGLE_CHOICE',
  );
  if (!question) throw new Error('Single-choice question not found in attempt payload');
  return question.options;
}

async function context() {
  sequence += 1;
  const suffix = `${Date.now()}-${sequence}`;
  const region = await prisma.region.create({
    data: { name: `Attempt Region ${suffix}`, code: `ATR${suffix}`, isDefault: true },
  });
  const admin = await createTestUser(RoleNames.ADMIN);
  const supervisor = await createTestUser(RoleNames.SUPERVISOR);
  const pm = await createTestUser(RoleNames.PM);
  const ba = await createTestUser(RoleNames.BA);
  await prisma.user.update({ where: { id: admin.id }, data: { regionId: region.id } });
  await prisma.user.update({ where: { id: supervisor.id }, data: { regionId: region.id } });
  await prisma.user.update({
    where: { id: pm.id },
    data: { regionId: region.id, supervisorId: supervisor.id },
  });
  await prisma.user.update({ where: { id: ba.id }, data: { regionId: region.id } });

  const template = await prisma.assessmentTemplate.create({
    data: {
      name: `Attempt Template ${suffix}`,
      isActive: true,
      status: 'ACTIVE',
      sections: {
        create: {
          title: 'Core',
          order: 1,
          questions: {
            create: [
              {
                questionText: 'Rate your follow-up',
                questionType: 'RATING',
                isRequired: true,
                scaleSize: 5,
                order: 1,
                options: {
                  create: [
                    { label: 'Very Poor', value: 'very_poor', score: 1, order: 1 },
                    { label: 'Poor', value: 'poor', score: 2, order: 2 },
                    { label: 'Average', value: 'average', score: 3, order: 3 },
                    { label: 'Good', value: 'good', score: 4, order: 4 },
                    { label: 'Excellent', value: 'excellent', score: 5, order: 5 },
                  ],
                },
              },
              {
                questionText: 'Did you provide a concrete example?',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                isRequired: true,
                order: 2,
                options: {
                  create: [
                    { label: 'No', value: 'false', score: 0, order: 1 },
                    { label: 'Yes', value: 'true', score: 1, order: 2 },
                  ],
                },
              },
              {
                questionText: 'Choose maturity',
                questionType: 'SINGLE_CHOICE',
                isRequired: true,
                order: 3,
                options: {
                  create: [
                    { label: 'A', value: 'A', score: 1, order: 1 },
                    { label: 'B', value: 'B', score: 2, order: 2 },
                  ],
                },
              },
            ],
          },
        },
      },
    },
    include: { sections: { include: { questions: true } } },
  });

  const cycle = await AssessmentCycleService.createAssessmentCycle(
    {
      name: `Active Attempt Cycle ${suffix}`,
      frequency: 'QUARTERLY',
      startDate: new Date(Date.now() - 86_400_000),
      endDate: new Date(Date.now() + 86_400_000),
      roleTemplateIds: { PM: template.id },
      targetRoles: [RoleNames.PM],
      status: 'ACTIVE',
    },
    admin.id,
  );

  const questions =
    cycle.sections?.[0].questions.sort((left, right) => left.order - right.order) ?? [];
  return { admin, supervisor, pm, ba, cycle, questions };
}

describe('AssessmentAttempt routes', () => {
  beforeEach(() => {
    jest
      .spyOn(AssessmentAttemptAiService, 'validateQuestion')
      .mockImplementation(async (input: ValidateQuestionInput) => {
        const needsFollowUp =
          input.response.ratingValue !== undefined &&
          input.response.ratingValue <= 2 &&
          input.followUps.every((followUp) => followUp.status !== 'ANSWERED');

        return {
          aiValidationStatus: needsFollowUp ? 'NEEDS_FOLLOW_UP' : 'PASSED',
          aiValidationSummary: needsFollowUp
            ? 'AI needs more evidence for this answer.'
            : 'AI validation passed for this answer.',
          confidenceScore: needsFollowUp ? 45 : 90,
          discrepancyScore: needsFollowUp ? 7 : 2,
          evidenceQuality: needsFollowUp ? 'WEAK' : 'STRONG',
          reasonCode: needsFollowUp ? 'RATING_EVIDENCE_MISMATCH' : 'CONSISTENT',
          expectedEvidence: 'A concrete example with an observable outcome.',
          followUpQuestion: needsFollowUp
            ? 'What specific evidence supports this low rating?'
            : null,
        };
      });

    jest
      .spyOn(AssessmentAttemptAiService, 'recommendForSubmission')
      .mockImplementation(async (input: RecommendForSubmissionInput) => {
        const needsFollowUp = input.score.averageScore < 60;
        return {
          aiValidationStatus: needsFollowUp ? 'NEEDS_FOLLOW_UP' : 'PASSED',
          aiValidationSummary: 'AI submission recommendation generated for test.',
          aiFollowUpQuestions: needsFollowUp
            ? ['What evidence should the supervisor review first?']
            : [],
        };
      });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('starts an attempt, returns existing in-progress attempt, saves draft responses, and submits', async () => {
    const { admin, supervisor, pm, cycle, questions } = await context();
    const pmToken = getAuthToken(pm.id, RoleNames.PM);
    await prisma.assessmentCycle.update({
      where: { id: cycle.id },
      data: { frontendUrl: 'https://portal.example.com/custom-assessment' },
    });
    BackgroundJobService.clearRecordedEvents();

    const started = await request(app)
      .post('/api/v1/assessment-attempts/start')
      .set('Authorization', `Bearer ${pmToken}`)

      .send({ assessmentCycleId: cycle.id })
      .expect(201);
    const attemptId = started.body.data.id;
    expect(started.body.data.status).toBe('IN_PROGRESS');
    const startedData = started.body.data as FullAttemptResponseBody;
    expect(choiceQuestionOptions(startedData).every((option) => option.score === undefined)).toBe(
      true,
    );
    expect(
      startedData.assessmentCycle.sections[0].questions.every(
        (question) => !question.requiresNarrative || Boolean(question.narrativePrompt),
      ),
    ).toBe(true);
    expect(
      BackgroundJobService.recordedEvents().find(
        (event: { event: string }) => event.event === 'ASSESSMENT_ATTEMPT_STARTED',
      )?.sideEffects,
    ).toMatchObject({
      email: undefined,
      notification: expect.objectContaining({ userId: pm.id }),
    });

    await request(app)
      .post('/api/v1/assessment-attempts/start')
      .set('Authorization', `Bearer ${pmToken}`)

      .send({ assessmentCycleId: cycle.id })
      .expect(201)
      .expect((res) => expect(res.body.data.id).toBe(attemptId));

    await request(app)
      .patch(`/api/v1/assessment-attempts/${attemptId}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[0].id,
          ratingValue: 4,
          narrativeEvidence:
            'The PM followed up after review meetings with documented action items.',
        },
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.responses).toBeUndefined();
        expect(res.body.data.aiValidationSummary).toBeUndefined();
        expect(res.body.data.nextAction).toBe('ANSWER_ASSESSMENT_QUESTION');
        expect(res.body.data.nextQuestion.id).toBe(questions[1].id);
        expect(res.body.data.navigation).toMatchObject({
          firstIncompleteQuestionId: questions[1].id,
          canNavigateFreely: true,
        });
        expect(res.body.data.assessmentCycle).toBeUndefined();
        expect(res.body.data.user).toBeUndefined();
      });

    await request(app)
      .get(`/api/v1/assessment-attempts/me/${attemptId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200)
      .expect((res) => {
        const data = res.body.data as FullAttemptResponseBody;
        expect(data.nextAction).toBe('ANSWER_ASSESSMENT_QUESTION');
        expect(data.nextQuestion?.id).toBe(questions[1].id);
        expect(data.nextQuestion?.source).toBe('CYCLE');
        expect(data.navigation).toMatchObject({
          firstIncompleteQuestionId: questions[1].id,
          canNavigateFreely: true,
        });
        expect(res.body.data.responses).toBeUndefined();
        expect(data.assessmentCycle.sections[0].questions[0]).toMatchObject({
          isAnswered: true,
          isComplete: true,
          aiValidationStatus: 'PASSED',
          response: { ratingValue: 4 },
        });
      });

    await request(app)
      .patch(`/api/v1/assessment-attempts/${attemptId}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[1].id,
          booleanValue: true,
          narrativeEvidence:
            'The response references the review meeting follow-up and action ownership.',
        },
      })
      .expect(200)
      .expect((res) => expect(res.body.data.responses).toBeUndefined());

    await request(app)
      .post(`/api/v1/assessment-attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(422)
      .expect((res) => expect(res.body.error.message).toBe('Required questions are missing.'));

    await request(app)
      .patch(`/api/v1/assessment-attempts/${attemptId}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        responses: [
          {
            cycleQuestionId: questions[2].id,
            selectedOptionValue: 'B',
            narrativeEvidence:
              'The selected option is supported by evidence from the cycle review notes.',
          },
        ],
      })
      .expect(200);

    await request(app)
      .get(`/api/v1/assessment-attempts/me/${attemptId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200)
      .expect((res) => {
        const questions = res.body.data.assessmentCycle.sections[0].questions as AttemptQuestion[];
        const choice = questions.find(
          (question: AttemptQuestion) => question.questionType === 'SINGLE_CHOICE',
        );
        expect(choice).toMatchObject({
          isAnswered: true,
          isComplete: true,
          requiresFollowUp: false,
          aiValidationStatus: 'PASSED',
          response: { selectedOptionValue: 'B' },
        });
        expect(res.body.data.responses).toBeUndefined();
        expect(choice?.response).not.toHaveProperty('aiValidationSummary');
        expect(choice?.response).not.toHaveProperty('aiValidationStatus');
        expect(choice?.response).not.toHaveProperty('aiFollowUps');
      });

    await request(app)
      .post(`/api/v1/assessment-attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200)
      .expect((res) => expect(res.body.data.status).toBe('SUBMITTED'));

    await request(app)
      .post(`/api/v1/assessment-attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(409)
      .expect((res) =>
        expect(res.body.error.message).toBe('Assessment attempt already submitted.'),
      );

    await request(app)
      .post('/api/v1/assessment-attempts/start')
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ assessmentCycleId: cycle.id })
      .expect(409)
      .expect((res) =>
        expect(res.body.error.message).toBe('Assessment attempt already submitted.'),
      );

    const attemptEvents = BackgroundJobService.recordedEvents();
    expect(attemptEvents.some((event) => event.sideEffects.email?.to === supervisor.email)).toBe(
      false,
    );
    expect(
      attemptEvents.some((event) => event.sideEffects.notification?.userId === supervisor.id),
    ).toBe(false);
    expect(
      attemptEvents.some(
        (event) => event.event === 'SEND_EMAIL' && event.sideEffects.email?.to === pm.email,
      ),
    ).toBe(true);

    await request(app)
      .get(`/api/v1/assessment-attempts/cycle/${attemptId}/aggregation`)
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              targetPmId: pm.id,
              selfAssessmentSubmitted: true,
              selfAssessmentScore: expect.any(Number),
              submittedFeedbackCount: 0,
              stakeholderAverageScore: null,
            }),
          ]),
        );
      });

    await request(app)
      .patch(`/api/v1/assessment-attempts/${attemptId}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ responses: [{ cycleQuestionId: questions[0].id, ratingValue: 5 }] })
      .expect(422)
      .expect((res) =>
        expect(res.body.error.message).toBe('You cannot update a submitted assessment.'),
      );

    await request(app)
      .get('/api/v1/assessment-attempts')
      .set('Authorization', `Bearer ${getAuthToken(admin.id)}`)
      .expect(200)
      .expect((res) => {
        const attempts = res.body.data as Array<{ id: string }>;
        expect(attempts.map((item) => item.id)).toContain(attemptId);
      });

    await request(app)
      .get(`/api/v1/assessment-attempts/${attemptId}`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => expect(res.body.data.id).toBe(attemptId));
  });

  it('rejects ineligible starts and invalid draft responses', async () => {
    const { pm, ba, cycle, questions } = await context();
    const pmToken = getAuthToken(pm.id, RoleNames.PM);

    await request(app)
      .post('/api/v1/assessment-attempts/start')
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ assessmentCycleId: cycle.id, targetPmId: pm.id })
      .expect(422)
      .expect((res) =>
        expect(res.body.error.message).toBe('targetPmId is only allowed for BA or LCI feedback.'),
      );

    await request(app)
      .post('/api/v1/assessment-attempts/start')
      .set('Authorization', `Bearer ${getAuthToken(ba.id, RoleNames.BA)}`)

      .send({ assessmentCycleId: cycle.id })
      .expect(403);

    const started = await request(app)
      .post('/api/v1/assessment-attempts/start')
      .set('Authorization', `Bearer ${pmToken}`)

      .send({ assessmentCycleId: cycle.id })
      .expect(201);

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ responses: [{ cycleQuestionId: questions[0].id, ratingValue: 8 }] })
      .expect(422)
      .expect((res) =>
        expect(res.body.error.message).toBe('Rating value is outside the allowed range.'),
      );

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ responses: [{ cycleQuestionId: questions[0].id, textValue: 'Wrong type' }] })
      .expect(400)
      .expect((res) => {
        expect(res.body.error.message).toBe('Validation failed');
        expect(res.body.error.details).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              message: expect.stringContaining('Unrecognized key'),
            }),
          ]),
        );
      });

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        responses: [
          {
            cycleQuestionId: questions[0].id,
            ratingValue: 2,
            booleanValue: false,
            narrativeEvidence: 'This is supporting narrative evidence for the selected response.',
          },
        ],
      })
      .expect(422)
      .expect((res) => {
        expect(res.body.error.message).toBe(
          'This RATING question accepts only ratingValue; remove booleanValue.',
        );
        expect(res.body.error.details).toMatchObject({
          expectedField: 'ratingValue',
          providedFields: ['ratingValue', 'booleanValue'],
          unexpectedFields: ['booleanValue'],
        });
      });
  });

  it('requires AI follow-up before moving to the next main question', async () => {
    const { pm, cycle, questions } = await context();
    const pmToken = getAuthToken(pm.id, RoleNames.PM);
    const started = await request(app)
      .post('/api/v1/assessment-attempts/start')
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ assessmentCycleId: cycle.id })
      .expect(201);

    const first = await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[0].id,
          ratingValue: 2,
          narrativeEvidence: 'Too short but valid evidence text.',
        },
      })
      .expect(200);

    const firstData = first.body.data as CompactAttemptResponseBody;
    const followUp = firstData.nextQuestion;
    expect(first.body.data.responses).toBeUndefined();
    expect(first.body.data.aiValidationSummary).toBeUndefined();
    expect(firstData.nextAction).toBe('ANSWER_AI_FOLLOW_UP');
    expect(firstData.navigation).toMatchObject({
      firstIncompleteQuestionId: questions[0].id,
      pendingFollowUpQuestionId: questions[0].id,
      canNavigateFreely: true,
    });
    expect(followUp).toMatchObject({
      questionType: 'TEXT',
      source: 'AI',
    });

    await request(app)
      .get(`/api/v1/assessment-attempts/me/${started.body.data.id}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200)
      .expect((res) => {
        const data = res.body.data as FullAttemptResponseBody;
        expect(data.nextAction).toBe('ANSWER_AI_FOLLOW_UP');
        expect(data.nextQuestion?.id).toBe(followUp?.id);
        expect(data.nextQuestion?.source).toBe('AI');
        expect(data.navigation).toMatchObject({
          firstIncompleteQuestionId: questions[0].id,
          pendingFollowUpQuestionId: questions[0].id,
          canNavigateFreely: true,
        });
        expect(res.body.data.responses).toBeUndefined();
        expect(data.assessmentCycle.sections[0].questions[0]).toMatchObject({
          isAnswered: true,
          isComplete: false,
          requiresFollowUp: true,
          aiValidationStatus: 'NEEDS_FOLLOW_UP',
        });
      });

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[1].id,
          booleanValue: true,
          narrativeEvidence:
            'The evidence references a review meeting, a documented owner, and a tracked closeout.',
        },
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.nextAction).toBe('ANSWER_AI_FOLLOW_UP');
        expect(res.body.data.nextQuestion.id).toBe(followUp?.id);
        expect(res.body.data.navigation).toMatchObject({
          firstIncompleteQuestionId: questions[0].id,
          pendingFollowUpQuestionId: questions[0].id,
        });
      });

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[0].id,
          ratingValue: 1,
          narrativeEvidence: 'The rating is based on missed follow-up after review meetings.',
        },
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.nextAction).toBe('ANSWER_AI_FOLLOW_UP');
        expect(res.body.data.nextQuestion.id).not.toBe(followUp?.id);
        expect(res.body.data.navigation).toMatchObject({
          firstIncompleteQuestionId: questions[0].id,
          pendingFollowUpQuestionId: questions[0].id,
        });
      });

    const refreshedAttempt = await request(app)
      .get(`/api/v1/assessment-attempts/me/${started.body.data.id}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200);
    const currentFollowUp = (refreshedAttempt.body.data as FullAttemptResponseBody).nextQuestion;
    if (!currentFollowUp) throw new Error('AI follow-up question not found');
    await request(app)
      .patch(
        `/api/v1/assessment-attempts/${started.body.data.id}/follow-up-responses/${currentFollowUp.id}`,
      )
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        textValue:
          'The PM missed three agreed action items after the February review meeting, which delayed partner confirmation. The evidence includes the review notes, the action tracker, and the partner escalation record showing that two blockers were not followed up until the next monthly check-in.',
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.responses).toBeUndefined();
        expect(res.body.data.aiValidationSummary).toBeUndefined();
        expect(res.body.data.nextAction).toBe('ANSWER_ASSESSMENT_QUESTION');
        expect(res.body.data.nextQuestion.id).toBe(questions[2].id);
        expect(res.body.data.navigation).toMatchObject({
          firstIncompleteQuestionId: questions[2].id,
        });
      });
  });

  it('advances after AI review is exhausted instead of returning an answered question', async () => {
    jest.spyOn(AssessmentAttemptAiService, 'validateQuestion').mockResolvedValueOnce({
      aiValidationStatus: 'EXHAUSTED_REVIEW_REQUIRED',
      aiValidationSummary: 'Manual review is required.',
      confidenceScore: 40,
      discrepancyScore: 8,
      evidenceQuality: 'WEAK',
      reasonCode: 'INSUFFICIENT_DETAIL',
      expectedEvidence: 'Specific evidence.',
      followUpQuestion: null,
    });

    const { pm, cycle, questions } = await context();
    const pmToken = getAuthToken(pm.id, RoleNames.PM);
    const started = await request(app)
      .post('/api/v1/assessment-attempts/start')
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ assessmentCycleId: cycle.id })
      .expect(201);

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[0].id,
          ratingValue: 2,
          narrativeEvidence: 'Evidence was provided but requires manual review.',
        },
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.nextAction).toBe('ANSWER_ASSESSMENT_QUESTION');
        expect(res.body.data.nextQuestion.id).toBe(questions[1].id);
      });

    await request(app)
      .get(`/api/v1/assessment-attempts/me/${started.body.data.id}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.nextQuestion.id).toBe(questions[1].id);
        expect(res.body.data.assessmentCycle.sections[0].questions[0]).toMatchObject({
          isAnswered: true,
          requiresFollowUp: false,
        });
      });

    await request(app)
      .get('/api/v1/assessment-attempts/me')
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200)
      .expect((res) => {
        const attempts = res.body.data as Array<{
          id: string;
          nextQuestion: { id: string };
          responses?: Array<{ aiValidationSummary?: string }>;
        }>;
        const attempt = attempts.find((item: { id: string }) => item.id === started.body.data.id);
        expect(attempt).toBeDefined();
        if (!attempt) throw new Error('Attempt not found in self attempt list');
        expect(attempt.nextQuestion.id).toBe(questions[1].id);
        expect(attempt.responses?.[0]?.aiValidationSummary).toBeUndefined();
      });
  });

  it('allows skipping ahead and revisiting earlier answers without clearing later responses', async () => {
    const { pm, cycle, questions } = await context();
    const pmToken = getAuthToken(pm.id, RoleNames.PM);
    const started = await request(app)
      .post('/api/v1/assessment-attempts/start')
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ assessmentCycleId: cycle.id })
      .expect(201);

    const attemptId = started.body.data.id;

    await request(app)
      .patch(`/api/v1/assessment-attempts/${attemptId}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[0].id,
          ratingValue: 4,
          narrativeEvidence:
            'The PM closes follow-up actions with clear owners, dates, and documented outcomes.',
        },
      })
      .expect(200);

    await request(app)
      .patch(`/api/v1/assessment-attempts/${attemptId}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[2].id,
          selectedOptionValue: 'B',
          narrativeEvidence:
            'The maturity evidence comes from tracker quality, partner updates, and review notes.',
        },
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.nextAction).toBe('ANSWER_ASSESSMENT_QUESTION');
        expect(res.body.data.nextQuestion.id).toBe(questions[1].id);
        expect(res.body.data.navigation).toMatchObject({
          firstIncompleteQuestionId: questions[1].id,
          canNavigateFreely: true,
        });
      });

    await request(app)
      .patch(`/api/v1/assessment-attempts/${attemptId}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[1].id,
          booleanValue: true,
          narrativeEvidence:
            'The PM provided a concrete example with ownership, evidence, and closeout timing.',
        },
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.nextAction).toBe('SUBMIT');
        expect(res.body.data.canSubmit).toBe(true);
        expect(res.body.data.navigation).toMatchObject({
          firstIncompleteQuestionId: null,
          canNavigateFreely: true,
        });
      });

    await request(app)
      .get(`/api/v1/assessment-attempts/me/${attemptId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200)
      .expect((res) => {
        const attempt = res.body.data as FullAttemptResponseBody;
        const savedQuestions = attempt.assessmentCycle.sections[0].questions;
        expect(savedQuestions[1]).toMatchObject({
          isAnswered: true,
          isComplete: true,
          response: { booleanValue: true },
        });
        expect(savedQuestions[2]).toMatchObject({
          isAnswered: true,
          isComplete: true,
          response: { selectedOptionValue: 'B' },
        });
      });

    await request(app)
      .patch(`/api/v1/assessment-attempts/${attemptId}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[0].id,
          ratingValue: 1,
          narrativeEvidence:
            'Several follow-up actions were missed, and partner confirmations slipped to the next cycle.',
        },
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.nextAction).toBe('ANSWER_AI_FOLLOW_UP');
        expect(res.body.data.navigation).toMatchObject({
          firstIncompleteQuestionId: questions[0].id,
          pendingFollowUpQuestionId: questions[0].id,
        });
      });

    await request(app)
      .get(`/api/v1/assessment-attempts/me/${attemptId}`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200)
      .expect((res) => {
        const savedQuestions = (res.body.data as FullAttemptResponseBody).assessmentCycle
          .sections[0].questions;
        expect(savedQuestions[1]).toMatchObject({
          isAnswered: true,
          isComplete: true,
          response: { booleanValue: true },
        });
        expect(savedQuestions[2]).toMatchObject({
          isAnswered: true,
          isComplete: true,
          response: { selectedOptionValue: 'B' },
        });
      });

    await request(app)
      .post(`/api/v1/assessment-attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(422)
      .expect((res) => {
        expect(res.body.error.message).toBe('Required questions are missing.');
        expect(res.body.error.details.missingQuestions).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              id: questions[0].id,
              questionText: questions[0].questionText,
            }),
          ]),
        );
      });
  });

  it('prevents normal users from viewing another user attempt through self routes', async () => {
    const { pm, ba, cycle } = await context();
    const started = await request(app)
      .post('/api/v1/assessment-attempts/start')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)

      .send({ assessmentCycleId: cycle.id })
      .expect(201);

    await request(app)
      .get(`/api/v1/assessment-attempts/me/${started.body.data.id}`)
      .set('Authorization', `Bearer ${getAuthToken(ba.id, RoleNames.BA)}`)
      .expect(404);
  });

  it('lets supervisors list both PM self-attempts and stakeholder attempts for their PMs', async () => {
    const { admin, supervisor, pm, ba, cycle } = await context();
    const pmToken = getAuthToken(pm.id, RoleNames.PM);

    const selfAttempt = await request(app)
      .post('/api/v1/assessment-attempts/start')
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ assessmentCycleId: cycle.id })
      .expect(201);

    const feedbackRequest = await prisma.feedbackRequest.create({
      data: {
        assessmentCycleId: cycle.id,
        stakeholderId: ba.id,
        targetPmId: pm.id,
        status: 'IN_PROGRESS',
        dueAt: cycle.endDate,
      },
    });

    const stakeholderAttempt = await prisma.assessmentAttempt.create({
      data: {
        assessmentCycleId: cycle.id,
        userId: ba.id,
        targetPmId: pm.id,
        audience: 'STAKEHOLDER',
        respondentRole: RoleNames.BA,
        feedbackRequestId: feedbackRequest.id,
        status: 'IN_PROGRESS',
      },
    });

    const previousCycle = await prisma.assessmentCycle.create({
      data: {
        name: `Previous Attempt Cycle ${Date.now()}`,
        description: 'Previous cycle for result breakdown comparison',
        frequency: 'QUARTERLY',
        creationMode: 'CUSTOM',
        period: 'Q2',
        year: new Date(Date.now() - 14 * 86_400_000).getUTCFullYear(),
        startDate: new Date(Date.now() - 14 * 86_400_000),
        endDate: new Date(Date.now() - 7 * 86_400_000),
        reviewEndDate: new Date(Date.now() - 6 * 86_400_000),
        targetRoles: [RoleNames.PM],
        roleTemplateIds: {},
        classificationThresholds: [],
        phiAllocation: { PM: 100, BA: 0, LCI: 0 },
        gradeBands: [{ minScore: 0, maxScore: 100, grade: 'P', label: 'Pass' }],
        status: 'CLOSED',
        createdById: admin.id,
        sections: {
          create:
            cycle.sections?.map((section) => ({
              title: section.title,
              description: section.description,
              order: section.order,
              audience: section.audience,
              targetRole: section.targetRole,
              questions: {
                create: section.questions.map((question) => ({
                  questionText: question.questionText,
                  description: question.description,
                  helpText: question.helpText,
                  narrativePrompt: question.narrativePrompt,
                  requiresNarrative: question.requiresNarrative,
                  questionType: question.questionType,
                  scoringMode: question.scoringMode,
                  trueOptionValue: question.trueOptionValue,
                  isRequired: question.isRequired,
                  order: question.order,
                  scaleSize: question.scaleSize,
                  isCustom: true,
                  options: {
                    create: question.options.map((option) => ({
                      label: option.label,
                      value: option.value,
                      score: 1,
                      order: option.order,
                    })),
                  },
                })),
              },
            })) ?? [],
        },
      },
      include: {
        sections: {
          orderBy: { order: 'asc' },
          include: {
            questions: {
              orderBy: { order: 'asc' },
              include: { options: { orderBy: { order: 'asc' } } },
            },
          },
        },
      },
    });

    const previousQuestions =
      previousCycle.sections?.[0]?.questions.sort((left, right) => left.order - right.order) ?? [];

    await prisma.assessmentAttempt.create({
      data: {
        assessmentCycleId: previousCycle.id,
        userId: pm.id,
        audience: 'SELF',
        respondentRole: RoleNames.PM,
        status: 'SUBMITTED',
        totalScore: 3,
        averageScore: 1,
        maxScore: 3,
        submittedAt: new Date(Date.now() - 6 * 86_400_000),
        responses: {
          create: [
            {
              cycleQuestionId: previousQuestions[0].id,
              ratingValue: 1,
              narrativeEvidence: 'Previous cycle evidence for rating question.',
              aiValidationStatus: 'PASSED',
              aiValidationSummary: 'Passed',
              aiFollowUps: [],
            },
            {
              cycleQuestionId: previousQuestions[1].id,
              booleanValue: true,
              narrativeEvidence: 'Previous cycle evidence for boolean question.',
              aiValidationStatus: 'PASSED',
              aiValidationSummary: 'Passed',
              aiFollowUps: [],
            },
            {
              cycleQuestionId: previousQuestions[2].id,
              selectedOptionValue: 'A',
              narrativeEvidence: 'Previous cycle evidence for choice question.',
              aiValidationStatus: 'PASSED',
              aiValidationSummary: 'Passed',
              aiFollowUps: [],
            },
          ],
        },
      },
    });

    await request(app)
      .get('/api/v1/assessment-attempts')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        const attempts = res.body.data as Array<{
          id: string;
          user?: { id: string };
          targetPm?: { id: string };
          progress?: { completionPercentage: number };
        }>;
        expect(attempts.map((attempt) => attempt.id)).toEqual(
          expect.arrayContaining([selfAttempt.body.data.id, stakeholderAttempt.id]),
        );
        expect(attempts[0]).toHaveProperty('progress');
        expect(attempts.some((attempt) => attempt.user?.id === ba.id)).toBe(true);
        expect(attempts.some((attempt) => attempt.targetPm?.id === pm.id)).toBe(true);
      });

    await request(app)
      .get(`/api/v1/assessment-attempts/cycle/${cycle.id}/progress`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.totalAttempts).toBe(2);
      });

    await request(app)
      .get(`/api/v1/assessment-attempts/cycle/${cycle.id}/summary`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toMatchObject({
          overall: {
            assigned: 2,
            completed: 0,
            inProgress: 2,
            notStarted: 0,
          },
          roles: {
            PM: {
              assigned: 1,
              completed: 0,
              inProgress: 1,
              notStarted: 0,
            },
            BA: {
              assigned: 1,
              completed: 0,
              inProgress: 1,
              notStarted: 0,
            },
            LCI: {
              assigned: 0,
              completed: 0,
              inProgress: 0,
              notStarted: 0,
            },
          },
        });
      });

    await request(app)
      .get(`/api/v1/assessment-attempts/cycle/${cycle.id}/summary?respondentRole=PM`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toMatchObject({
          filters: expect.objectContaining({ role: 'PM' }),
          overall: {
            assigned: 1,
            completed: 0,
            inProgress: 1,
            notStarted: 0,
          },
          roles: {
            PM: {
              assigned: 1,
              completed: 0,
              inProgress: 1,
              notStarted: 0,
            },
            BA: {
              assigned: 0,
              completed: 0,
              inProgress: 0,
              notStarted: 0,
            },
            LCI: {
              assigned: 0,
              completed: 0,
              inProgress: 0,
              notStarted: 0,
            },
          },
        });
      });

    await request(app)
      .get(`/api/v1/assessment-attempts/cycle/${cycle.id}`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              sourceType: 'PARTICIPANT',
              progressStatus: 'IN_PROGRESS',
              audience: 'SELF',
              commentaryId: expect.any(String),
              targetPm: expect.objectContaining({ id: pm.id }),
              user: expect.objectContaining({
                region: expect.objectContaining({
                  id: expect.any(String),
                  name: expect.any(String),
                  code: expect.any(String),
                }),
              }),
              progress: expect.objectContaining({
                totalQuestions: expect.any(Number),
                answeredQuestions: expect.any(Number),
              }),
            }),
            expect.objectContaining({
              sourceType: 'FEEDBACK_REQUEST',
              progressStatus: 'IN_PROGRESS',
              audience: 'STAKEHOLDER',
              commentaryId: expect.any(String),
              targetPm: expect.objectContaining({ id: pm.id }),
              user: expect.objectContaining({ id: ba.id }),
              progress: expect.objectContaining({
                totalQuestions: expect.any(Number),
                answeredQuestions: expect.any(Number),
              }),
            }),
          ]),
        );
      });

    await request(app)
      .get(`/api/v1/assessment-attempts/${selfAttempt.body.data.id}/result-breakdown`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toMatchObject({
          id: selfAttempt.body.data.id,
          audience: 'SELF',
          respondentRole: 'PM',
          assessor: expect.objectContaining({
            id: pm.id,
            region: expect.objectContaining({
              id: expect.any(String),
              name: expect.any(String),
              code: expect.any(String),
            }),
          }),
          subjectPm: expect.objectContaining({
            id: pm.id,
          }),
          commentaryId: expect.any(String),
          stakeholderAssessments: [
            expect.objectContaining({
              audience: 'STAKEHOLDER',
              respondentRole: 'BA',
              user: expect.objectContaining({ id: ba.id }),
              targetPm: expect.objectContaining({ id: pm.id }),
            }),
          ],
          stakeholderSummary: expect.objectContaining({
            overall: expect.objectContaining({
              assigned: 1,
              inProgress: 1,
            }),
          }),
          competencyPerformance: expect.objectContaining({
            overallScore: expect.any(Number),
            sections: expect.arrayContaining([
              expect.objectContaining({
                title: expect.any(String),
                totalScore: expect.any(Number),
                maxScore: expect.any(Number),
                normalizedScore: expect.any(Number),
                trend: expect.objectContaining({
                  previousTitle: expect.any(String),
                  previousNormalizedScore: expect.any(Number),
                  currentNormalizedScore: expect.any(Number),
                  scoreChange: expect.any(Number),
                  percentageChange: expect.any(Number),
                  direction: 'DECREASED',
                }),
              }),
            ]),
          }),
          previousCycleCompetencyPerformance: expect.objectContaining({
            assessmentCycle: expect.objectContaining({
              id: previousCycle.id,
            }),
            overallScore: expect.any(Number),
            sections: expect.arrayContaining([
              expect.objectContaining({
                title: expect.any(String),
                normalizedScore: expect.any(Number),
              }),
            ]),
          }),
          sections: expect.arrayContaining([
            expect.objectContaining({
              summary: expect.objectContaining({
                questionCount: expect.any(Number),
                trend: expect.objectContaining({
                  previousTitle: expect.any(String),
                  previousNormalizedScore: expect.any(Number),
                  currentNormalizedScore: expect.any(Number),
                  direction: 'DECREASED',
                }),
              }),
              questions: expect.arrayContaining([
                expect.objectContaining({
                  options: expect.arrayContaining([
                    expect.objectContaining({
                      score: expect.any(Number),
                    }),
                  ]),
                }),
              ]),
            }),
          ]),
        });
      });
  });

  it('preserves an existing pending AI follow-up when the PM resubmits the same answer', async () => {
    const { pm, cycle, questions } = await context();
    const pmToken = getAuthToken(pm.id, RoleNames.PM);

    jest.spyOn(AssessmentAttemptAiService, 'validateQuestion').mockResolvedValue({
      aiValidationStatus: 'NEEDS_FOLLOW_UP',
      aiValidationSummary: 'Need more evidence.',
      confidenceScore: 40,
      discrepancyScore: 8,
      evidenceQuality: 'WEAK',
      reasonCode: 'INSUFFICIENT_DETAIL',
      expectedEvidence: 'A concrete example.',
      followUpQuestion: 'Can you share one specific example?',
    });

    const started = await request(app)
      .post('/api/v1/assessment-attempts/start')
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ assessmentCycleId: cycle.id })
      .expect(201);

    const responsePayload = {
      cycleQuestionId: questions[0].id,
      ratingValue: 4,
      narrativeEvidence:
        'I followed up with partners after each review and documented decisions clearly.',
    };

    const firstSave = await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ response: responsePayload })
      .expect(200);

    const firstFollowUpId = firstSave.body.data.nextQuestion?.id;
    expect(firstSave.body.data.nextAction).toBe('ANSWER_AI_FOLLOW_UP');

    const secondSave = await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ response: responsePayload })
      .expect(200);

    expect(secondSave.body.data.nextAction).toBe('ANSWER_AI_FOLLOW_UP');
    expect(secondSave.body.data.nextQuestion?.id).toBe(firstFollowUpId);

    const savedAttempt = await prisma.assessmentAttempt.findUnique({
      where: { id: started.body.data.id },
      include: { responses: true },
    });
    expect(savedAttempt?.responses[0]?.aiFollowUps).toHaveLength(1);
  });

  it('shows canSubmit true for supervisors when a PM has answered all questions but not submitted', async () => {
    const { supervisor, pm, cycle, questions } = await context();
    const pmToken = getAuthToken(pm.id, RoleNames.PM);

    const started = await request(app)
      .post('/api/v1/assessment-attempts/start')
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ assessmentCycleId: cycle.id })
      .expect(201);

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[0].id,
          ratingValue: 4,
          narrativeEvidence:
            'The PM followed up after review meetings with documented action items.',
        },
      })
      .expect(200);

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[1].id,
          booleanValue: true,
          narrativeEvidence:
            'The response references the review meeting follow-up and action ownership.',
        },
      })
      .expect(200);

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[2].id,
          selectedOptionValue: 'B',
          narrativeEvidence:
            'The selected maturity option is supported by the attached delivery evidence.',
        },
      })
      .expect(200);

    await request(app)
      .get(`/api/v1/assessment-attempts/${started.body.data.id}`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.status).toBe('IN_PROGRESS');
        expect(res.body.data.nextAction).toBe('SUBMIT');
        expect(res.body.data.canSubmit).toBe(true);
      });

    await request(app)
      .get('/api/v1/assessment-attempts')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        const attempt = (
          res.body.data as Array<{ id: string; nextAction: string; canSubmit: boolean }>
        ).find((item) => item.id === started.body.data.id);
        expect(attempt).toBeDefined();
        expect(attempt?.nextAction).toBe('SUBMIT');
        expect(attempt?.canSubmit).toBe(true);
      });
  });

  it('accepts linear-scale and dropdown responses for supported option-based questions', async () => {
    sequence += 1;
    const suffix = `${Date.now()}-${sequence}`;
    const region = await prisma.region.create({
      data: { name: `Option Region ${suffix}`, code: `OPR${suffix}`, isDefault: true },
    });
    const admin = await createTestUser(RoleNames.ADMIN);
    const pm = await createTestUser(RoleNames.PM);
    await prisma.user.update({ where: { id: admin.id }, data: { regionId: region.id } });
    await prisma.user.update({ where: { id: pm.id }, data: { regionId: region.id } });

    const template = await prisma.assessmentTemplate.create({
      data: {
        name: `Option Attempt Template ${suffix}`,
        isActive: true,
        status: 'ACTIVE',
        sections: {
          create: {
            title: 'Google Form Style',
            order: 1,
            questions: {
              create: [
                {
                  questionText: 'How consistent is follow-up?',
                  questionType: 'RATING',
                  isRequired: true,
                  requiresNarrative: true,
                  scaleSize: 5,
                  order: 1,
                  options: {
                    create: [
                      { label: 'Rarely', value: 'rarely', score: 1, order: 1 },
                      { label: 'Sometimes', value: 'sometimes', score: 2, order: 2 },
                      { label: 'Usually', value: 'usually', score: 3, order: 3 },
                      { label: 'Often', value: 'often', score: 4, order: 4 },
                      { label: 'Always', value: 'always', score: 5, order: 5 },
                    ],
                  },
                },
                {
                  questionText: 'Choose the maturity band',
                  questionType: 'DROPDOWN',
                  isRequired: true,
                  requiresNarrative: true,
                  order: 2,
                  options: {
                    create: [
                      { label: 'Basic', value: 'basic', score: 1, order: 1 },
                      { label: 'Advanced', value: 'advanced', score: 3, order: 2 },
                    ],
                  },
                },
                {
                  questionText: 'Does the PM close feedback loops?',
                  questionType: 'BOOLEAN',
                  trueOptionValue: 'true',
                  isRequired: true,
                  requiresNarrative: true,
                  order: 3,
                  options: {
                    create: [
                      { label: 'No', value: 'false', score: 0, order: 1 },
                      { label: 'Yes', value: 'true', score: 1, order: 2 },
                    ],
                  },
                },
              ],
            },
          },
        },
      },
      include: { sections: { include: { questions: { orderBy: { order: 'asc' } } } } },
    });

    const cycle = await AssessmentCycleService.createAssessmentCycle(
      {
        name: `Option Attempt Cycle ${suffix}`,
        frequency: 'QUARTERLY',
        startDate: new Date(Date.now() - 86_400_000),
        endDate: new Date(Date.now() + 86_400_000),
        roleTemplateIds: { PM: template.id },
        targetRoles: [RoleNames.PM],
        status: 'ACTIVE',
      },
      admin.id,
    );

    const questions =
      cycle.sections?.[0].questions.sort((left, right) => left.order - right.order) ?? [];
    const pmToken = getAuthToken(pm.id, RoleNames.PM);
    const started = await request(app)
      .post('/api/v1/assessment-attempts/start')
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ assessmentCycleId: cycle.id })
      .expect(201);

    expect(started.body.data.assessmentCycle.sections[0].questions[0]).toMatchObject({
      questionType: 'RATING',
      scaleSize: 5,
    });
    expect(started.body.data.assessmentCycle.sections[0].questions[0].minScore).toBeUndefined();
    expect(started.body.data.assessmentCycle.sections[0].questions[0].maxScore).toBeUndefined();
    expect(started.body.data.assessmentCycle.sections[0].questions[0].minLabel).toBeUndefined();
    expect(started.body.data.assessmentCycle.sections[0].questions[0].maxLabel).toBeUndefined();
    expect(started.body.data.assessmentCycle.sections[0].questions[1]).toMatchObject({
      questionType: 'DROPDOWN',
      options: [
        expect.objectContaining({ label: 'Basic', value: 'basic' }),
        expect.objectContaining({ label: 'Advanced', value: 'advanced' }),
      ],
    });

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[0].id,
          ratingValue: 4,
          narrativeEvidence: 'Follow-up items are usually tracked and closed within the cycle.',
        },
      })
      .expect(200);

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[1].id,
          selectedOptionValue: 'advanced',
          narrativeEvidence:
            'The delivery evidence shows the PM consistently works at the advanced band.',
        },
      })
      .expect(200);

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[2].id,
          booleanValue: true,
          narrativeEvidence:
            'Feedback loops are closed with meeting notes, action owners, and completion dates.',
        },
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.nextAction).toBe('SUBMIT');
        expect(res.body.data.canSubmit).toBe(true);
      });

    await request(app)
      .post(`/api/v1/assessment-attempts/${started.body.data.id}/submit`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.status).toBe('SUBMITTED');
        expect(res.body.data.nextAction).toBe('NONE');
        expect(res.body.data.canSubmit).toBe(false);
      });

    const submittedAttempt = await prisma.assessmentAttempt.findUniqueOrThrow({
      where: { id: started.body.data.id },
    });
    expect(submittedAttempt.totalScore).toBeCloseTo(8, 5);
    expect(submittedAttempt.maxScore).toBeCloseTo(9, 5);
    expect(submittedAttempt.averageScore).toBeCloseTo(88.89, 1);
  });

  it('returns the consolidated active and closed cycle report to admins and supervisors', async () => {
    const { admin, supervisor, pm, cycle } = await context();
    const supervisorToken = getAuthToken(supervisor.id, RoleNames.SUPERVISOR);

    await request(app)
      .get('/api/v1/assessment-attempts/reports/stats?status=ACTIVE')
      .set('Authorization', `Bearer ${supervisorToken}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toMatchObject({
          cycles: expect.objectContaining({ active: expect.any(Number) }),
          assessments: expect.objectContaining({
            expected: expect.any(Number),
            notStarted: expect.any(Number),
            completionPercentage: expect.any(Number),
          }),
          roles: {
            PM: expect.objectContaining({
              assessments: expect.objectContaining({ expected: expect.any(Number) }),
              questions: expect.objectContaining({ expected: expect.any(Number) }),
            }),
            BA: expect.any(Object),
            LCI: expect.any(Object),
          },
        });
      });

    await request(app)
      .get('/api/v1/assessment-attempts/reports?status=ACTIVE')
      .set('Authorization', `Bearer ${supervisorToken}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              id: cycle.id,
              status: 'ACTIVE',
              links: expect.objectContaining({
                report: `/api/v1/assessment-attempts/reports/${cycle.id}`,
              }),
            }),
          ]),
        );
        const reports = res.body.data as Array<{ id: string; entries?: unknown[] }>;
        expect(reports.find((report) => report.id === cycle.id)).not.toHaveProperty('entries');
      });

    await request(app)
      .get(`/api/v1/assessment-attempts/reports/${cycle.id}`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toMatchObject({
          id: cycle.id,
          status: 'ACTIVE',
          entries: expect.arrayContaining([
            expect.objectContaining({
              targetPm: expect.objectContaining({ id: pm.id }),
              progressStatus: 'PENDING',
              hasCommentary: false,
              commentaryId: expect.any(String),
              progress: expect.objectContaining({
                answeredQuestions: 0,
                completionPercentage: 0,
              }),
            }),
          ]),
        });
      });

    await request(app)
      .get(`/api/v1/assessment-attempts/reports/${cycle.id}/stats`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toMatchObject({
          cycle: { id: cycle.id, status: 'ACTIVE' },
          assessments: expect.objectContaining({
            expected: expect.any(Number),
            notStarted: expect.any(Number),
          }),
          roles: {
            PM: expect.objectContaining({
              assessments: expect.objectContaining({ expected: expect.any(Number) }),
            }),
            BA: expect.any(Object),
            LCI: expect.any(Object),
          },
        });
      });

    await request(app)
      .get('/api/v1/assessment-attempts/reports?status=ACTIVE')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200);

    for (const path of [
      '/api/v1/assessment-attempts/reports',
      '/api/v1/assessment-attempts/reports/stats',
      `/api/v1/assessment-attempts/reports/${cycle.id}`,
      `/api/v1/assessment-attempts/reports/${cycle.id}/stats`,
    ]) {
      await request(app)
        .get(path)
        .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
        .expect(403);
    }
  });

  // it('shows pending cycle participants who have not started yet and supports progress filters', async () => {
  //   const { admin, supervisor, pm, cycle } = await context();

  //   await request(app)
  //     .get(`/api/v1/assessment-attempts/cycle/${cycle.id}?progressStatus=PENDING`)
  //     .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
  //     .expect(200)
  //     .expect((res) => {
  //       expect(res.body.data).toEqual(
  //         expect.arrayContaining([
  //           expect.objectContaining({
  //             sourceType: 'PARTICIPANT',
  //             progressStatus: 'PENDING',
  //             audience: 'SELF',
  //             attemptId: null,
  //             targetPm: expect.objectContaining({ id: pm.id }),
  //             progress: expect.objectContaining({
  //               totalQuestions: expect.any(Number),
  //               answeredQuestions: 0,
  //               completionPercentage: 0,
  //             }),
  //           }),
  //         ]),
  //       );
  //     });

  //   await request(app)
  //     .get(`/api/v1/assessment-attempts/cycle/${cycle.id}`)
  //     .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
  //     .expect(200)
  //     .expect((res) => {
  //       expect(res.body.meta.total).toBeGreaterThanOrEqual(1);
  //     });
  // });
});
