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

const app = createApp();
let sequence = 0;

type ValidateQuestionInput = Parameters<typeof AssessmentAttemptAiService.validateQuestion>[0];
type RecommendForSubmissionInput = Parameters<
  typeof AssessmentAttemptAiService.recommendForSubmission
>[0];

type AttemptQuestion = {
  id: string;
  questionType: string;
  options: Array<Record<string, unknown>>;
};

type FullAttemptResponseBody = {
  nextAction?: string;
  nextQuestion?: {
    id: string;
    source?: string;
    answerEndpoint?: string;
  } | null;
  canSubmit?: boolean;
  assessmentCycle: {
    sections: Array<{ questions: AttemptQuestion[] }>;
  };
  responses?: CompactAttemptResponseBody['responses'];
};

type CompactAttemptResponseBody = {
  aiValidationStatus?: string;
  nextAction?: string;
  nextQuestion?: {
    id: string;
    source?: string;
    answerEndpoint?: string;
  } | null;
  canSubmit?: boolean;
  responses: Array<{
    selectedOptionValue?: string | null;
    aiValidationStatus?: string;
    aiFollowUps?: Array<{
      id: string;
      questionText: string;
      questionType: string;
      status: string;
      textValue?: string | null;
    }>;
  }>;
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
                minScore: 1,
                maxScore: 5,
                order: 1,
              },
              {
                questionText: 'Give an example',
                questionType: 'TEXT',
                isRequired: true,
                order: 2,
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
      assessmentTemplateId: template.id,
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

    const started = await request(app)
      .post('/api/v1/assessment-attempts/start')
      .set('Authorization', `Bearer ${pmToken}`)

      .send({ assessmentCycleId: cycle.id })
      .expect(201);
    const attemptId = started.body.data.id;
    expect(started.body.data.status).toBe('IN_PROGRESS');
    const startedData = started.body.data as FullAttemptResponseBody;
    expect(choiceQuestionOptions(startedData).every((option) => !('score' in option))).toBe(true);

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
        expect(res.body.data.responses).toHaveLength(1);
        expect(res.body.data.responses[0].aiValidationStatus).toBe('PASSED');
        expect(res.body.data.aiValidationStatus).toBeUndefined();
        expect(res.body.data.nextAction).toBe('ANSWER_ASSESSMENT_QUESTION');
        expect(res.body.data.nextQuestion.id).toBe(questions[1].id);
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
        expect(data.responses).toHaveLength(1);
      });

    await request(app)
      .patch(`/api/v1/assessment-attempts/${attemptId}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[1].id,
          textValue: 'I followed up after review meetings.',
          narrativeEvidence:
            'The response references the review meeting follow-up and action ownership.',
        },
      })
      .expect(200)
      .expect((res) => expect(res.body.data.responses).toHaveLength(2));

    await request(app)
      .post(`/api/v1/assessment-attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(422)
      .expect((res) => expect(res.body.error.message).toBe('Required questions are missing.'));

    const saved = await request(app)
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
    const savedData = saved.body.data as CompactAttemptResponseBody;
    const savedChoiceResponse = savedData.responses.find(
      (response) => response.selectedOptionValue === 'B',
    );
    expect(savedChoiceResponse).toBeTruthy();
    if (!savedChoiceResponse) throw new Error('Saved choice response not found');
    expect(saved.body.data.assessmentCycle).toBeUndefined();

    await request(app)
      .post(`/api/v1/assessment-attempts/${attemptId}/submit`)
      .set('Authorization', `Bearer ${pmToken}`)
      .expect(200)
      .expect((res) => expect(res.body.data.status).toBe('SUBMITTED'));

    await request(app)
      .post(`/api/v1/assessment-attempts/${attemptId}/review`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .send({ reviewStatus: 'APPROVED', notes: 'Looks ready for cycle review.' })
      .expect(422)
      .expect((res) =>
        expect(res.body.error.message).toBe(
          'Supervisor review is available only after the assessment cycle closes.',
        ),
      );

    await prisma.assessmentCycle.update({
      where: { id: cycle.id },
      data: { status: 'UNDER_REVIEW' },
    });

    await request(app)
      .post(`/api/v1/assessment-attempts/${attemptId}/review`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .send({ reviewStatus: 'APPROVED', notes: 'Looks ready for cycle review.' })
      .expect(200)
      .expect((res) => expect(res.body.data.reviewStatus).toBe('APPROVED'));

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
      .expect(422)
      .expect((res) => expect(res.body.error.message).toBe('Invalid response type for question.'));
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

    expect(first.body.data.responses[0].aiValidationStatus).toBe('NEEDS_FOLLOW_UP');
    const firstData = first.body.data as CompactAttemptResponseBody;
    const followUp = firstData.responses[0].aiFollowUps?.[0];
    expect(firstData.aiValidationStatus).toBeUndefined();
    expect(firstData.nextAction).toBe('ANSWER_AI_FOLLOW_UP');
    expect(firstData.nextQuestion?.id).toBe(followUp?.id);
    expect(followUp).toMatchObject({
      questionType: 'TEXT',
      status: 'PENDING',
      textValue: null,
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
        expect(data.responses?.[0].aiFollowUps?.[0].status).toBe('PENDING');
      });

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          cycleQuestionId: questions[1].id,
          textValue: 'Trying to skip ahead.',
          narrativeEvidence: 'Trying to skip ahead without answering AI follow-up.',
        },
      })
      .expect(422)
      .expect((res) =>
        expect(res.body.error.message).toBe(
          'Answer the current assessment question before moving forward.',
        ),
      );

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
      .expect(422)
      .expect((res) => {
        expect(res.body.error.message).toBe(
          'Answer the pending AI follow-up question before resubmitting this response.',
        );
        expect(res.body.error.details.followUpQuestion.id).toBe(followUp?.id);
      });

    if (!followUp) throw new Error('AI follow-up question not found');
    await request(app)
      .patch(
        `/api/v1/assessment-attempts/${started.body.data.id}/follow-up-responses/${followUp.id}`,
      )
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        textValue:
          'The PM missed three agreed action items after the February review meeting, which delayed partner confirmation. The evidence includes the review notes, the action tracker, and the partner escalation record showing that two blockers were not followed up until the next monthly check-in.',
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.responses[0].aiValidationStatus).toBe('PASSED');
        expect(res.body.data.responses[0].aiFollowUps[0]).toMatchObject({
          id: followUp.id,
          status: 'ANSWERED',
        });
        expect(res.body.data.aiValidationStatus).toBeUndefined();
        expect(res.body.data.nextAction).toBe('ANSWER_ASSESSMENT_QUESTION');
        expect(res.body.data.nextQuestion.id).toBe(questions[1].id);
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
});
