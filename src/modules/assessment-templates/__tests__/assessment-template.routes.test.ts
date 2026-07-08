import request from 'supertest';
import { RoleName, RoleNames } from '../../../common/constants/app.constants';
import { createApp } from '../../../app';
import { prisma } from '../../../database/prisma';
import { createTestUser, getAuthToken } from '../../../../tests/helpers/auth.helper';
import { AssessmentTemplateRepository } from '../assessment-template.repository';

const app = createApp();
let sequence = 0;

function ratingOptions() {
  return [
    { label: 'Very Poor', value: 'very_poor', score: 1, order: 1 },
    { label: 'Poor', value: 'poor', score: 2, order: 2 },
    { label: 'Average', value: 'average', score: 3, order: 3 },
    { label: 'Good', value: 'good', score: 4, order: 4 },
    { label: 'Excellent', value: 'excellent', score: 5, order: 5 },
  ];
}

function booleanOptions() {
  return [
    { label: 'No', value: 'false', score: 0, order: 1 },
    { label: 'Yes', value: 'true', score: 1, order: 2 },
  ];
}

async function authContext(role: RoleName = RoleNames.ADMIN) {
  sequence += 1;
  const user = await createTestUser(role);
  return { user, token: getAuthToken(user.id, role) };
}

function payload(overrides: Record<string, unknown> = {}) {
  sequence += 1;
  return {
    name: `Route Template ${Date.now()}-${sequence}`,
    description: 'Route template',
    targetRoles: [RoleNames.PM],
    sections: [
      {
        title: 'Performance',
        order: 1,
        questions: [
          {
            questionText: 'Rate the performance',
            questionType: 'RATING',
            isRequired: true,
            requiresNarrative: true,
            order: 1,
            scaleSize: 5,
            options: ratingOptions(),
          },
          {
            questionText: 'Any comments?',
            questionType: 'BOOLEAN',
            isRequired: false,
            requiresNarrative: true,
            trueOptionValue: 'true',
            order: 2,
            options: booleanOptions(),
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe('AssessmentTemplate routes', () => {
  it('creates, lists, reads, updates, deactivates, activates, and deletes templates', async () => {
    const { token } = await authContext();

    const created = await request(app)
      .post('/api/v1/assessment-templates')
      .set('Authorization', `Bearer ${token}`)
      .send(payload())
      .expect(201);

    const id = created.body.data.id;
    expect(created.body.data.sections[0].questions).toHaveLength(2);
    expect(created.body.data.status).toBe('DRAFT');
    expect(created.body.data.isActive).toBe(false);
    expect(created.body.data.classificationThresholds).toBeUndefined();

    await request(app)
      .get('/api/v1/assessment-templates')
      .set('Authorization', `Bearer ${token}`)
      .query({ search: 'Route Template', status: 'DRAFT', targetRole: RoleNames.PM })
      .expect(200)
      .expect((res) => {
        expect(res.body.meta.total).toBeGreaterThanOrEqual(1);
        expect(res.body.data[0].sections).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              title: 'Performance',
              order: 1,
            }),
          ]),
        );
        expect(res.body.data[0].sections[0].questions).toBeUndefined();
        expect(res.body.data[0].targetRoles).toContain(RoleNames.PM);
        expect(res.body.data[0].classificationThresholds).toBeUndefined();
      });

    await request(app)
      .get(`/api/v1/assessment-templates/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.id).toBe(id);
        expect(res.body.data.classificationThresholds).toBeUndefined();
      });

    await request(app)
      .patch(`/api/v1/assessment-templates/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Route Template Updated' })
      .expect(200)
      .expect((res) => expect(res.body.data.name).toBe('Route Template Updated'));

    await request(app)
      .post(`/api/v1/assessment-templates/${id}/activate`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.status).toBe('ACTIVE');
        expect(res.body.data.isActive).toBe(true);
        expect(res.body.data.sections).toBeUndefined();
        expect(res.body.data.classificationThresholds).toBeUndefined();
      });

    await request(app)
      .post(`/api/v1/assessment-templates/${id}/draft`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.status).toBe('DRAFT');
        expect(res.body.data.isActive).toBe(false);
        expect(res.body.data.sections).toBeUndefined();
        expect(res.body.data.classificationThresholds).toBeUndefined();
      });

    await request(app)
      .delete(`/api/v1/assessment-templates/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });

  it('creates empty templates as inactive and rejects activation until structure is added', async () => {
    const { token } = await authContext();

    const created = await request(app)
      .post('/api/v1/assessment-templates')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: `Empty Route Template ${Date.now()}`, targetRoles: [RoleNames.PM] })
      .expect(201);

    expect(created.body.data.sections).toHaveLength(0);
    expect(created.body.data.status).toBe('DRAFT');
    expect(created.body.data.isActive).toBe(false);

    await request(app)
      .post(`/api/v1/assessment-templates/${created.body.data.id}/activate`)
      .set('Authorization', `Bearer ${token}`)
      .expect(422)
      .expect((res) => {
        expect(res.body.error.message).toBe(
          'Assessment template must have at least one section and one question before activation.',
        );
      });
  });

  it('creates templates with empty sections as inactive', async () => {
    const { token } = await authContext();

    await request(app)
      .post('/api/v1/assessment-templates')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: `Section Only Route Template ${Date.now()}`,
        sections: [
          {
            title: 'Communication',
            description: 'This is to assess how well the user communicates',
            order: 1,
          },
        ],
      })
      .expect(201)
      .expect((res) => {
        expect(res.body.data.isActive).toBe(false);
        expect(res.body.data.sections).toHaveLength(1);
        expect(res.body.data.sections[0].questions).toHaveLength(0);
      });
  });

  it('accepts long option labels and values with special characters', async () => {
    const { token } = await authContext();
    const longValue = `value-${'x'.repeat(960)}!@#$%^&*()[]{}?/|+=:,.;`;
    const longLabel = `Label ${'y'.repeat(960)} <>?/\\\\|~\``;

    await request(app)
      .post('/api/v1/assessment-templates')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: `Special Option Template ${Date.now()}`,
        targetRoles: [RoleNames.PM],
        sections: [
          {
            title: 'Delivery',
            order: 1,
            questions: [
              {
                questionText: 'Pick the closest description',
                questionType: 'SINGLE_CHOICE',
                order: 1,
                options: [
                  { label: longLabel, value: longValue, score: 5, order: 1 },
                  { label: 'Fallback option', value: 'fallback', score: 3, order: 2 },
                ],
              },
            ],
          },
        ],
      })
      .expect(201)
      .expect((res) => {
        expect(res.body.data.sections[0].questions[0].options[0]).toMatchObject({
          label: longLabel,
          value: longValue,
        });
      });
  });

  it('adds sections and questions directly while the template is unlocked', async () => {
    const { token } = await authContext();
    const created = await request(app)
      .post('/api/v1/assessment-templates')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: `Builder Template ${Date.now()}` })
      .expect(201);

    const withSection = await request(app)
      .post(`/api/v1/assessment-templates/${created.body.data.id}/sections`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Communication',
        description: 'Communication skills',
        order: 1,
      })
      .expect(201);

    expect(withSection.body.data.isActive).toBe(false);
    expect(withSection.body.data.sections).toHaveLength(1);
    const sectionId = withSection.body.data.sections[0].id;

    const withFirstQuestion = await request(app)
      .post(`/api/v1/assessment-templates/sections/${sectionId}/questions`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        questionText: 'Does the user communicate clearly?',
        questionType: 'SINGLE_CHOICE',
        isRequired: true,
        requiresNarrative: true,
        order: 1,
        narrativePrompt: 'Explain why the selected answer fits.',
        options: [
          { label: 'Yes', value: 'yes', score: 2, order: 1 },
          { label: 'No', value: 'no', score: 1, order: 2 },
        ],
      })
      .expect(201);

    expect(withFirstQuestion.body.data.sections[0].questions).toHaveLength(1);

    const withSecondQuestion = await request(app)
      .post(`/api/v1/assessment-templates/sections/${sectionId}/questions`)
      .set('Authorization', `Bearer ${token}`)
      .send([
        {
          questionText: 'Rate communication quality',
          questionType: 'RATING',
          requiresNarrative: true,
          order: 2,
          scaleSize: 5,
          options: ratingOptions(),
        },
        {
          questionText: 'Describe communication blockers',
          questionType: 'BOOLEAN',
          isRequired: false,
          requiresNarrative: true,
          trueOptionValue: 'true',
          order: 3,
          options: booleanOptions(),
        },
      ])
      .expect(201);

    expect(withSecondQuestion.body.data.sections[0].questions).toHaveLength(3);
    const firstQuestionId = withSecondQuestion.body.data.sections[0].questions[0].id;

    await request(app)
      .patch(`/api/v1/assessment-templates/questions/${firstQuestionId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ description: 'Metadata for choice question', helpText: 'Answer yes or no' })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.sections[0].questions[0].description).toBe(
          'Metadata for choice question',
        );
      });

    await request(app)
      .delete(`/api/v1/assessment-templates/questions/${firstQuestionId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.sections[0].questions).toHaveLength(2);
      });

    await request(app)
      .delete(`/api/v1/assessment-templates/sections/${sectionId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.sections).toHaveLength(0);
        expect(res.body.data.isActive).toBe(false);
      });
  });

  it('blocks direct structural builder changes on locked templates', async () => {
    const { token, user } = await authContext();
    const created = await request(app)
      .post('/api/v1/assessment-templates')
      .set('Authorization', `Bearer ${token}`)
      .send(payload())
      .expect(201);

    sequence += 1;
    const suffix = `${Date.now()}-${sequence}`;
    await prisma.region.create({
      data: { name: `Locked Builder Region ${suffix}`, code: `LBR${suffix}`, isDefault: true },
    });
    await prisma.assessmentCycle.create({
      data: {
        name: `Locked Builder Cycle ${suffix}`,
        frequency: 'QUARTERLY',
        period: 'Q3',
        year: new Date(Date.now() + 86_400_000).getUTCFullYear(),
        startDate: new Date(Date.now() + 86_400_000),
        endDate: new Date(Date.now() + 172_800_000),
        roleTemplateIds: { PM: created.body.data.id },
        targetRoles: [RoleNames.PM],
        status: 'DRAFT',
        createdById: user.id,
      },
    });

    const sectionId = created.body.data.sections[0].id;
    const questionId = created.body.data.sections[0].questions[0].id;

    await request(app)
      .post(`/api/v1/assessment-templates/sections/${sectionId}/questions`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        questionText: 'New locked question',
        questionType: 'BOOLEAN',
        trueOptionValue: 'true',
        order: 3,
        options: booleanOptions(),
      })
      .expect(422)
      .expect((res) =>
        expect(res.body.error.message).toBe(
          'This template is already used by one or more assessment cycles. Create a clone to make structural changes.',
        ),
      );

    await request(app)
      .patch(`/api/v1/assessment-templates/sections/${sectionId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Locked title edit' })
      .expect(200)
      .expect((res) => expect(res.body.data.sections[0].title).toBe('Locked title edit'));

    await request(app)
      .patch(`/api/v1/assessment-templates/questions/${questionId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ helpText: 'Allowed locked metadata' })
      .expect(200)
      .expect((res) =>
        expect(res.body.data.sections[0].questions[0].helpText).toBe('Allowed locked metadata'),
      );

    await request(app)
      .patch(`/api/v1/assessment-templates/questions/${questionId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ questionType: 'TEXT' })
      .expect(400);
  });

  it('validates nested order and rating score rules', async () => {
    const { token } = await authContext();

    await request(app)
      .post('/api/v1/assessment-templates')
      .set('Authorization', `Bearer ${token}`)
      .send(
        payload({
          sections: [
            {
              title: 'Bad Rating',
              order: 1,
              questions: [
                {
                  questionText: 'Missing max score',
                  questionType: 'RATING',
                  requiresNarrative: true,
                  order: 1,
                  scaleSize: 5,
                  options: [],
                },
              ],
            },
          ],
        }),
      )
      .expect(400);

    await request(app)
      .post('/api/v1/assessment-templates')
      .set('Authorization', `Bearer ${token}`)
      .send(
        payload({
          sections: [
            {
              title: 'Duplicate Questions',
              order: 1,
              questions: [
                {
                  questionText: 'First question',
                  questionType: 'BOOLEAN',
                  requiresNarrative: true,
                  trueOptionValue: 'true',
                  order: 1,
                  options: booleanOptions(),
                },
                {
                  questionText: 'Second question',
                  questionType: 'BOOLEAN',
                  requiresNarrative: true,
                  trueOptionValue: 'true',
                  order: 1,
                  options: booleanOptions(),
                },
              ],
            },
          ],
        }),
      )
      .expect(400);
  });

  it('creates rating and dropdown questions with the expected metadata', async () => {
    const { token } = await authContext();

    await request(app)
      .post('/api/v1/assessment-templates')
      .set('Authorization', `Bearer ${token}`)
      .send(
        payload({
          sections: [
            {
              title: 'Google Form Style',
              order: 1,
              questions: [
                {
                  questionText: 'How consistent is follow-up?',
                  questionType: 'RATING',
                  isRequired: true,
                  requiresNarrative: true,
                  order: 1,
                  scaleSize: 5,
                  options: [
                    { label: 'Rarely', value: 'rarely', score: 1, order: 1 },
                    { label: 'Sometimes', value: 'sometimes', score: 2, order: 2 },
                    { label: 'Usually', value: 'usually', score: 3, order: 3 },
                    { label: 'Often', value: 'often', score: 4, order: 4 },
                    { label: 'Always', value: 'always', score: 5, order: 5 },
                  ],
                },
                {
                  questionText: 'Select the current maturity band',
                  questionType: 'DROPDOWN',
                  isRequired: true,
                  requiresNarrative: true,
                  order: 2,
                  options: [
                    { label: 'Basic', value: 'basic', score: 1, order: 1 },
                    { label: 'Strong', value: 'strong', score: 2, order: 2 },
                  ],
                },
                {
                  questionText: 'Pick all evidence sources used',
                  questionType: 'MULTIPLE_CHOICE',
                  isRequired: true,
                  requiresNarrative: true,
                  order: 3,
                  options: [
                    { label: 'Tracker', value: 'tracker', score: 1, order: 1 },
                    { label: 'Meeting Notes', value: 'notes', score: 2, order: 2 },
                  ],
                },
              ],
            },
          ],
        }),
      )
      .expect(201)
      .expect((res) => {
        const questions = res.body.data.sections[0].questions as Array<Record<string, unknown>>;
        expect(questions).toHaveLength(3);
        expect(questions[0]).toMatchObject({
          questionType: 'RATING',
          scaleSize: 5,
        });
        expect(questions[0].minScore).toBeUndefined();
        expect(questions[0].maxScore).toBeUndefined();
        expect(questions[0].minLabel).toBeUndefined();
        expect(questions[0].maxLabel).toBeUndefined();
        expect(questions[1]).toMatchObject({
          questionType: 'DROPDOWN',
          options: [
            expect.objectContaining({ label: 'Basic', value: 'basic' }),
            expect.objectContaining({ label: 'Strong', value: 'strong' }),
          ],
        });
        expect(questions[2]).toMatchObject({
          questionType: 'MULTIPLE_CHOICE',
        });
      });
  });

  it('rejects deprecated behavioral-scale question types', async () => {
    const { token } = await authContext();

    await request(app)
      .post('/api/v1/assessment-templates')
      .set('Authorization', `Bearer ${token}`)
      .send(
        payload({
          sections: [
            {
              title: 'Legacy',
              order: 1,
              questions: [
                {
                  questionText: 'Legacy scale',
                  questionType: 'BEHAVIORAL_SCALE',
                  isRequired: true,
                  requiresNarrative: true,
                  order: 1,
                  scaleSize: 5,
                  options: ratingOptions(),
                },
              ],
            },
          ],
        }),
      )
      .expect(400);
  });

  it('requires admin role for write actions', async () => {
    const { token } = await authContext(RoleNames.PM);

    await request(app)
      .post('/api/v1/assessment-templates')
      .set('Authorization', `Bearer ${token}`)
      .send(payload())
      .expect(403);
  });

  it('blocks deactivation when the template is used by a scheduled cycle', async () => {
    const { token, user } = await authContext();
    const created = await request(app)
      .post('/api/v1/assessment-templates')
      .set('Authorization', `Bearer ${token}`)
      .send(payload())
      .expect(201);

    sequence += 1;
    const suffix = `${Date.now()}-${sequence}`;
    await prisma.region.create({
      data: { name: `Template Route Region ${suffix}`, code: `TMR${suffix}`, isDefault: true },
    });
    await prisma.assessmentCycle.create({
      data: {
        name: `Scheduled Template Cycle ${suffix}`,
        frequency: 'QUARTERLY',
        period: 'Q3',
        year: new Date(Date.now() + 86_400_000).getUTCFullYear(),
        startDate: new Date(Date.now() + 86_400_000),
        endDate: new Date(Date.now() + 172_800_000),
        roleTemplateIds: { PM: created.body.data.id },
        targetRoles: [RoleNames.PM],
        status: 'SCHEDULED',
        createdById: user.id,
      },
    });

    await request(app)
      .post(`/api/v1/assessment-templates/${created.body.data.id}/draft`)
      .set('Authorization', `Bearer ${token}`)
      .expect(422);
  });

  it('clones used templates and blocks locked structural route updates with a clear message', async () => {
    const { token, user } = await authContext();
    const created = await request(app)
      .post('/api/v1/assessment-templates')
      .set('Authorization', `Bearer ${token}`)
      .send(payload())
      .expect(201);

    sequence += 1;
    const suffix = `${Date.now()}-${sequence}`;
    await prisma.region.create({
      data: { name: `Clone Route Region ${suffix}`, code: `CLR${suffix}`, isDefault: true },
    });
    await prisma.assessmentCycle.createMany({
      data: [
        {
          name: `Clone Route Q1 ${suffix}`,
          frequency: 'QUARTERLY',
          period: 'Q3',
          year: new Date(Date.now() + 86_400_000).getUTCFullYear(),
          startDate: new Date(Date.now() + 86_400_000),
          endDate: new Date(Date.now() + 172_800_000),
          roleTemplateIds: { PM: created.body.data.id },
          targetRoles: [RoleNames.PM],
          status: 'DRAFT',
          createdById: user.id,
        },
        {
          name: `Clone Route Q2 ${suffix}`,
          frequency: 'QUARTERLY',
          period: 'Q3',
          year: new Date(Date.now() + 259_200_000).getUTCFullYear(),
          startDate: new Date(Date.now() + 259_200_000),
          endDate: new Date(Date.now() + 345_600_000),
          roleTemplateIds: { PM: created.body.data.id },
          targetRoles: [RoleNames.BA],
          status: 'DRAFT',
          createdById: user.id,
        },
      ],
    });

    await request(app)
      .patch(`/api/v1/assessment-templates/${created.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        sections: [
          {
            title: 'New structure',
            order: 1,
            questions: [
              {
                questionText: 'New question',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                options: booleanOptions(),
              },
            ],
          },
        ],
      })
      .expect(422)
      .expect((res) => {
        expect(res.body.error.message).toBe(
          'This template is already used by one or more assessment cycles. Create a clone to make structural changes.',
        );
      });

    const cloned = await request(app)
      .post(`/api/v1/assessment-templates/${created.body.data.id}/clone`)
      .set('Authorization', `Bearer ${token}`)
      .expect(201);

    expect(cloned.body.data.id).not.toBe(created.body.data.id);
    expect(cloned.body.data.name).toBe(`${created.body.data.name} (Copy)`);
    expect(cloned.body.data.sections[0].id).not.toBe(created.body.data.sections[0].id);
    expect(cloned.body.data.sections[0].questions[0].id).not.toBe(
      created.body.data.sections[0].questions[0].id,
    );
    await expect(AssessmentTemplateRepository.countCycles(cloned.body.data.id)).resolves.toBe(0);

    await request(app)
      .patch(`/api/v1/assessment-templates/${cloned.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        sections: [
          {
            title: 'Modified Clone',
            order: 1,
            questions: [
              ...(
                cloned.body.data as {
                  sections: Array<{ questions: Array<Record<string, unknown>> }>;
                }
              ).sections[0].questions.map((question) => ({
                questionText: question.questionText,
                description: question.description,
                helpText: question.helpText,
                questionType: question.questionType,
                scoringMode: question.scoringMode,
                trueOptionValue: question.trueOptionValue ?? undefined,
                isRequired: question.isRequired,
                requiresNarrative: question.requiresNarrative,
                order: question.order,
                scaleSize: question.scaleSize ?? undefined,
                options: Array.isArray(question.options)
                  ? question.options.map((option: Record<string, unknown>) => ({
                      label: option.label,
                      value: option.value,
                      score: option.score,
                      order: option.order,
                    }))
                  : [],
              })),
              {
                questionText: 'Clone-only question',
                questionType: 'SINGLE_CHOICE',
                requiresNarrative: true,
                order: 3,
                options: [
                  { label: 'Yes', value: 'yes', score: 2, order: 1 },
                  { label: 'No', value: 'no', score: 1, order: 2 },
                ],
              },
            ],
          },
        ],
      })
      .expect(200)
      .expect((res) => expect(res.body.data.sections[0].questions).toHaveLength(3));

    await request(app)
      .get(`/api/v1/assessment-templates/${created.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => expect(res.body.data.sections[0].questions).toHaveLength(2));
  });
});
