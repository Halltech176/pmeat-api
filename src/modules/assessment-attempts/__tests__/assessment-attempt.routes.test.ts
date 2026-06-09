import request from 'supertest';
import { RoleNames } from '../../../common/constants/app.constants';
import { createApp } from '../../../app';
import { prisma } from '../../../database/prisma';
import { createTestUser, getAuthToken } from '../../../../tests/helpers/auth.helper';

const app = createApp();
let sequence = 0;

function choiceQuestionOptions(payload: Record<string, any>) {
  return payload.assessmentCycle.assessmentTemplate.sections[0].questions.find(
    (question: Record<string, any>) => question.questionType === 'SINGLE_CHOICE',
  ).options as Array<Record<string, unknown>>;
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

  const cycle = await prisma.assessmentCycle.create({
    data: {
      name: `Active Attempt Cycle ${suffix}`,
      frequency: 'QUARTERLY',
      startDate: new Date(Date.now() - 86_400_000),
      endDate: new Date(Date.now() + 86_400_000),
      assessmentTemplateId: template.id,
      targetRoles: [RoleNames.PM],
      status: 'ACTIVE',
      regionId: region.id,
      createdById: admin.id,
    },
  });

  const questions = template.sections[0].questions.sort((left, right) => left.order - right.order);
  return { admin, supervisor, pm, ba, cycle, questions };
}

describe('AssessmentAttempt routes', () => {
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
    expect(choiceQuestionOptions(started.body.data).every((option) => !('score' in option))).toBe(
      true,
    );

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
          questionId: questions[0].id,
          ratingValue: 4,
          narrativeEvidence: 'The PM followed up after review meetings with documented action items.',
        },
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.responses).toHaveLength(1);
        expect(res.body.data.responses[0].aiValidationStatus).toBe('PASSED');
      });

    await request(app)
      .patch(`/api/v1/assessment-attempts/${attemptId}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          questionId: questions[1].id,
          textValue: 'I followed up after review meetings.',
          narrativeEvidence: 'The response references the review meeting follow-up and action ownership.',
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
            questionId: questions[2].id,
            selectedOptionValue: 'B',
            narrativeEvidence: 'The selected option is supported by evidence from the cycle review notes.',
          },
        ],
      })
      .expect(200);
    const savedChoiceResponse = saved.body.data.responses.find(
      (response: Record<string, any>) => response.selectedOptionValue === 'B',
    );
    expect(savedChoiceResponse).toBeTruthy();
    expect(
      savedChoiceResponse.question.options.every(
        (option: Record<string, unknown>) => !('score' in option),
      ),
    ).toBe(true);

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
      .send({ responses: [{ questionId: questions[0].id, ratingValue: 5 }] })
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
      .send({ responses: [{ questionId: questions[0].id, ratingValue: 8 }] })
      .expect(422)
      .expect((res) =>
        expect(res.body.error.message).toBe('Rating value is outside the allowed range.'),
      );

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({ responses: [{ questionId: questions[0].id, textValue: 'Wrong type' }] })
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
          questionId: questions[0].id,
          ratingValue: 1,
          narrativeEvidence: 'Too short but valid evidence text.',
        },
      })
      .expect(200);

    expect(first.body.data.responses[0].aiValidationStatus).toBe('NEEDS_FOLLOW_UP');
    expect(first.body.data.responses[0].aiFollowUpQuestions).toHaveLength(1);

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          questionId: questions[1].id,
          textValue: 'Trying to skip ahead.',
          narrativeEvidence: 'Trying to skip ahead without answering AI follow-up.',
        },
      })
      .expect(422)
      .expect((res) =>
        expect(res.body.error.message).toBe('Answer the current assessment question before moving forward.'),
      );

    await request(app)
      .patch(`/api/v1/assessment-attempts/${started.body.data.id}/responses`)
      .set('Authorization', `Bearer ${pmToken}`)
      .send({
        response: {
          questionId: questions[0].id,
          ratingValue: 1,
          narrativeEvidence: 'The rating is based on missed follow-up after review meetings.',
        },
        aiFollowUpAnswers: [
          {
            question: first.body.data.responses[0].aiFollowUpQuestions[0],
            answer:
              'The PM missed three agreed action items after the February review meeting, which delayed partner confirmation.',
          },
        ],
      })
      .expect(200)
      .expect((res) => expect(res.body.data.responses[0].aiValidationStatus).toBe('PASSED'));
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
