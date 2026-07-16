import request from 'supertest';
import { RoleName, RoleNames } from '../../../common/constants/app.constants';
import { createApp } from '../../../app';
import { prisma } from '../../../database/prisma';
import { getAuthToken, createTestUser } from '../../../../tests/helpers/auth.helper';

const app = createApp();
let sequence = 0;

async function authContext() {
  sequence += 1;
  const suffix = `${Date.now()}-${sequence}`;
  const region = await prisma.region.create({
    data: { name: `Route Cycle Region ${suffix}`, code: `RCY${suffix}`, isDefault: true },
  });
  const user = await createTestUser(RoleNames.ADMIN);
  await prisma.user.update({ where: { id: user.id }, data: { regionId: region.id } });
  const template = await prisma.assessmentTemplate.create({
    data: {
      name: `Route Template ${suffix}`,
      isActive: true,
      status: 'ACTIVE',
      sections: {
        create: {
          title: 'Route Cycle Section',
          order: 1,
          questions: {
            create: {
              questionText: 'Route cycle question',
              questionType: 'BOOLEAN',
              trueOptionValue: 'true',
              order: 1,
              options: {
                create: [
                  { label: 'No', value: 'false', score: 0, order: 1 },
                  { label: 'Yes', value: 'true', score: 1, order: 2 },
                ],
              },
            },
          },
        },
      },
    },
  });
  return { region, token: getAuthToken(user.id), user, template };
}

function payload(templateId: string, overrides: Record<string, unknown> = {}) {
  return {
    name: 'Q1 2026 Cycle',
    frequency: 'QUARTERLY',
    startDate: new Date(Date.now() - 86_400_000).toISOString(),
    endDate: new Date(Date.now() + 172_800_000).toISOString(),
    roleTemplateIds: { PM: templateId },
    targetRoles: [RoleNames.PM],
    ...overrides,
  };
}

describe('AssessmentCycle routes', () => {
  it('filters by multiple target roles and participant IDs', async () => {
    const { token, user, region } = await authContext();
    const pm = await createTestUser(RoleNames.PM);
    const stakeholder = await createTestUser(RoleNames.BA);
    const now = new Date();
    const createCycle = (name: string, targetRoles: RoleName[]) =>
      prisma.assessmentCycle.create({
        data: {
          name,
          frequency: 'AD_HOC',
          creationMode: 'CUSTOM',
          period: 'Q3',
          year: now.getUTCFullYear(),
          startDate: new Date(now.getTime() - 86_400_000),
          endDate: new Date(now.getTime() + 86_400_000),
          targetRoles,
          createdById: user.id,
          regions: { create: { regionId: region.id } },
        },
      });
    const pmOnly = await createCycle('PM only filter cycle', [RoleNames.PM]);
    const pmAndBa = await createCycle('PM and BA filter cycle', [RoleNames.PM, RoleNames.BA]);
    const baAndLci = await createCycle('BA and LCI filter cycle', [RoleNames.BA, RoleNames.LCI]);

    await prisma.assessmentParticipant.createMany({
      data: [
        { assessmentCycleId: pmOnly.id, userId: pm.id, role: RoleNames.PM },
        { assessmentCycleId: pmAndBa.id, userId: pm.id, role: RoleNames.PM },
      ],
    });
    await prisma.feedbackRequest.create({
      data: {
        assessmentCycleId: pmAndBa.id,
        stakeholderId: stakeholder.id,
        targetPmId: pm.id,
        dueAt: pmAndBa.endDate,
      },
    });

    await request(app)
      .get('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .query({ targetRoles: 'PM,BA', roleMatch: 'all' })
      .expect(200)
      .expect((res) => {
        const cycles = res.body.data as Array<{ id: string }>;
        expect(cycles.map(({ id }) => id)).toEqual([pmAndBa.id]);
      });

    await request(app)
      .get('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .query({ targetRoles: 'PM,BA' })
      .expect(200)
      .expect((res) => {
        const cycles = res.body.data as Array<{ id: string }>;
        expect(cycles.map(({ id }) => id).sort()).toEqual(
          [pmOnly.id, pmAndBa.id, baAndLci.id].sort(),
        );
      });

    await request(app)
      .get('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .query({ participantIds: `${pm.id},${stakeholder.id}`, targetRoles: 'BA' })
      .expect(200)
      .expect((res) => {
        const cycles = res.body.data as Array<{ id: string }>;
        expect(cycles.map(({ id }) => id)).toEqual([pmAndBa.id]);
      });

    await request(app)
      .get('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .query({ targetRoles: 'PM,INVALID' })
      .expect(400);
    await request(app)
      .get('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .query({ participantIds: 'not-a-uuid' })
      .expect(400);
  });

  it('bulk restores and permanently deletes selected trashed cycles', async () => {
    const { token, template } = await authContext();
    const createCycle = (name: string, dayOffset: number) =>
      request(app)
        .post('/api/v1/assessment-cycles')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ...payload(template.id),
          name,
          startDate: new Date(Date.now() + dayOffset * 86_400_000).toISOString(),
          endDate: new Date(Date.now() + (dayOffset + 5) * 86_400_000).toISOString(),
        });
    const first = await createCycle('Bulk trash route cycle one', 10).expect(201);
    const second = await createCycle('Bulk trash route cycle two', 40).expect(201);
    const ids = [first.body.data.id, second.body.data.id];

    await Promise.all(
      ids.map((id) =>
        request(app)
          .delete(`/api/v1/assessment-cycles/${id}`)
          .set('Authorization', `Bearer ${token}`)
          .expect(200),
      ),
    );
    await request(app)
      .post('/api/v1/assessment-cycles/trash/restore')
      .set('Authorization', `Bearer ${token}`)
      .send({ ids })
      .expect(200)
      .expect(({ body }) => expect(body.data).toEqual({ restoredCount: 2 }));

    await Promise.all(
      ids.map((id) =>
        request(app)
          .delete(`/api/v1/assessment-cycles/${id}`)
          .set('Authorization', `Bearer ${token}`)
          .expect(200),
      ),
    );
    await request(app)
      .delete('/api/v1/assessment-cycles/trash/permanent')
      .set('Authorization', `Bearer ${token}`)
      .send({ ids })
      .expect(200)
      .expect(({ body }) => expect(body.data).toEqual({ deletedCount: 2 }));
  });

  it('supports trash listing, restore, permanent delete, restore-all, and clear-all', async () => {
    const { token, template } = await authContext();
    const createCycle = (name: string, dayOffset: number) =>
      request(app)
        .post('/api/v1/assessment-cycles')
        .set('Authorization', `Bearer ${token}`)
        .send({
          ...payload(template.id),
          name,
          startDate: new Date(Date.now() + dayOffset * 86_400_000).toISOString(),
          endDate: new Date(Date.now() + (dayOffset + 5) * 86_400_000).toISOString(),
        });
    const first = await createCycle('Trash route cycle one', 10).expect(201);
    const second = await createCycle('Trash route cycle two', 40).expect(201);

    const trashedFirst = await request(app)
      .delete(`/api/v1/assessment-cycles/${first.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(trashedFirst.body.data).toEqual(
      expect.objectContaining({
        deletedAt: expect.any(String),
        expiresAt: expect.any(String),
        daysRemaining: 30,
      }),
    );

    const trash = await request(app)
      .get('/api/v1/assessment-cycles/trash')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const trashBody = trash.body as { data: Array<{ id: string }> };
    expect(trashBody.data.map(({ id }) => id)).toEqual([first.body.data.id]);

    await request(app)
      .get(`/api/v1/assessment-cycles/trash/${first.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect(({ body }) => {
        expect(body.data.sections).toHaveLength(1);
        expect(body.data.sections[0].questions).toHaveLength(1);
        expect(body.data.sections[0].questions[0].options[0]).toHaveProperty('score');
      });
    await request(app)
      .get(`/api/v1/assessment-cycles/trash/${second.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);

    await request(app)
      .post(`/api/v1/assessment-cycles/${first.body.data.id}/restore`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    await request(app)
      .delete(`/api/v1/assessment-cycles/${first.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    await request(app)
      .delete(`/api/v1/assessment-cycles/${first.body.data.id}/permanent`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    await request(app)
      .delete(`/api/v1/assessment-cycles/${second.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    await request(app)
      .post('/api/v1/assessment-cycles/trash/restore-all')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect(({ body }) => expect(body.data.restoredCount).toBe(1));
    await request(app)
      .delete(`/api/v1/assessment-cycles/${second.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    await request(app)
      .delete('/api/v1/assessment-cycles/trash')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect(({ body }) => expect(body.data.deletedCount).toBe(1));
  });

  it('creates, lists, reads, updates, publishes, rejects removed cancel, and rejects old fields', async () => {
    const { token, template, region } = await authContext();

    await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...payload(template.id), submissionStartDate: '2026-01-01T00:00:00.000Z' })
      .expect(400);

    await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...payload(template.id),
        creationMode: 'CUSTOM',
        roleTemplateIds: undefined,
        sections: [
          {
            title: 'Legacy',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'Legacy scale',
                questionType: 'BEHAVIORAL_SCALE',
                order: 1,
                scaleSize: 5,
                options: [
                  { label: 'Very Poor', value: 'very_poor', score: 1, order: 1 },
                  { label: 'Poor', value: 'poor', score: 2, order: 2 },
                  { label: 'Average', value: 'average', score: 3, order: 3 },
                  { label: 'Good', value: 'good', score: 4, order: 4 },
                  { label: 'Excellent', value: 'excellent', score: 5, order: 5 },
                ],
              },
            ],
          },
        ],
      })
      .expect(400);

    await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...payload(template.id),
        startDate: new Date(Date.now() - 2 * 86_400_000).toISOString(),
        endDate: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      })
      .expect(201);

    await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...payload(template.id),
        startDate: new Date(Date.now() - 3 * 86_400_000).toISOString(),
        endDate: new Date(Date.now() - 86_400_000).toISOString(),
      })
      .expect(400)
      .expect((res) => {
        expect(res.body.error.details).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              field: 'endDate',
              message: 'Assessment cycle end date cannot be in the past.',
            }),
          ]),
        );
      });

    const created = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send(
        payload(template.id, {
          frontendUrl: 'https://portal.example.com/custom-assessment',
          regionIds: [region.id],
        }),
      )
      .expect(201);
    const id = created.body.data.id;
    expect(created.body.data.regionIds).toEqual([region.id]);
    expect(created.body.data.regions).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: region.id })]),
    );
    expect(created.body.data.classificationThresholds).toBeUndefined();
    expect(created.body.data.status).toBe('DRAFT');
    expect(created.body.data.period).toBe('Q3');
    expect(created.body.data.year).toBe(new Date(created.body.data.startDate).getUTCFullYear());
    expect(created.body.data.frontendUrl).toBe('https://portal.example.com/custom-assessment');

    await request(app)
      .get('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .query({ status: 'DRAFT', frequency: 'QUARTERLY' })
      .expect(200)
      .expect((res) => {
        expect(res.body.meta.total).toBeGreaterThanOrEqual(1);
        const cycles = res.body.data as unknown as Array<{
          id: string;
          sections: Array<{
            questions: Array<{ options: Array<{ value: string; score: number }> }>;
          }>;
        }>;
        const listedCycle = cycles.find((cycle) => cycle.id === id);
        expect(listedCycle?.sections[0].questions[0].options).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ value: 'false', score: 0 }),
            expect.objectContaining({ value: 'true', score: 1 }),
          ]),
        );
      });

    await request(app)
      .get(`/api/v1/assessment-cycles/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.id).toBe(id);
        expect(res.body.data.targetRoleSummaries).toEqual([
          expect.objectContaining({
            role: RoleNames.PM,
            totalSections: 1,
            totalQuestions: 1,
          }),
        ]);
        expect(res.body.data.sections[0].questions[0].options[0].score).toBe(0);
      });

    await request(app)
      .patch(`/api/v1/assessment-cycles/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Updated Cycle' })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.name).toBe('Updated Cycle');
        expect(res.body.data.frontendUrl).toBe('https://portal.example.com/custom-assessment');
      });

    await request(app)
      .post(`/api/v1/assessment-cycles/${id}/publish`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.status).toBe('ACTIVE');
        expect(res.body.data.sections).toBeUndefined();
        expect(res.body.data.classificationThresholds).toBeUndefined();
      });

    await request(app)
      .post(`/api/v1/assessment-cycles/${id}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .send({ cancellationReason: 'Changed plan' })
      .expect(404);
  });

  it('allows template-based drafts without roleTemplateIds, supports updating them later, and accepts multi-role custom sections', async () => {
    const { token, template } = await authContext();

    const draft = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Draft Without Templates',
        frequency: 'QUARTERLY',
        creationMode: 'TEMPLATE_BASED',
        startDate: new Date(Date.now() - 86_400_000).toISOString(),
        endDate: new Date(Date.now() + 172_800_000).toISOString(),
        targetRoles: [RoleNames.PM, RoleNames.BA],
      })
      .expect(201);

    expect(draft.body.data.roleTemplateIds).toEqual({});

    const lightweightDraft = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Lightweight Draft',
        description: 'Created before roles or mode are selected.',
        frequency: 'AD_HOC',
        startDate: new Date(Date.now() - 86_400_000).toISOString(),
        endDate: new Date(Date.now() + 172_800_000).toISOString(),
      })
      .expect(201);

    expect(lightweightDraft.body.data.creationMode).toBe('TEMPLATE_BASED');
    expect(lightweightDraft.body.data.period).toBe('Q3');
    expect(lightweightDraft.body.data.targetRoles).toEqual([]);

    await request(app)
      .patch(`/api/v1/assessment-cycles/${lightweightDraft.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        creationMode: 'CUSTOM',
        targetRoles: [RoleNames.PM],
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.creationMode).toBe('CUSTOM');
        expect(res.body.data.targetRoles).toEqual([RoleNames.PM]);
      });

    await request(app)
      .post(`/api/v1/assessment-cycles/${lightweightDraft.body.data.id}/sections`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Late Custom Section',
        order: 1,
        audience: 'SELF',
        questions: [
          {
            questionText: 'Was the draft flexible enough?',
            questionType: 'BOOLEAN',
            trueOptionValue: 'true',
            order: 1,
            options: [
              { label: 'No', value: 'false', score: 0, order: 1 },
              { label: 'Yes', value: 'true', score: 1, order: 2 },
            ],
          },
        ],
      })
      .expect(201);

    await request(app)
      .post(`/api/v1/assessment-cycles/${lightweightDraft.body.data.id}/publish`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.creationMode).toBe('CUSTOM');
        expect(res.body.data.status).toBe('ACTIVE');
      });

    await request(app)
      .post(`/api/v1/assessment-cycles/${draft.body.data.id}/publish`)
      .set('Authorization', `Bearer ${token}`)
      .expect(422);

    await request(app)
      .patch(`/api/v1/assessment-cycles/${draft.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ roleTemplateIds: { PM: template.id, BA: template.id } })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.roleTemplateIds).toEqual({ PM: template.id, BA: template.id });
      });

    await request(app)
      .patch(`/api/v1/assessment-cycles/${draft.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ creationMode: 'CUSTOM' })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.creationMode).toBe('CUSTOM');
        expect(res.body.data.roleTemplateIds).toEqual({});
      });

    const custom = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Custom Multi Role Draft',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        startDate: new Date(Date.now() + 86_400_000).toISOString(),
        endDate: new Date(Date.now() + 172_800_000).toISOString(),
        targetRoles: [RoleNames.PM, RoleNames.BA, RoleNames.LCI],
        sections: [
          {
            title: 'Self Review',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'Describe your delivery progress.',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                requiresNarrative: true,
                isRequired: true,
                options: [
                  { label: 'No', value: 'false', score: 0, order: 1 },
                  { label: 'Yes', value: 'true', score: 1, order: 2 },
                ],
              },
            ],
          },
        ],
      })
      .expect(201);

    await request(app)
      .post(`/api/v1/assessment-cycles/${custom.body.data.id}/sections`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Shared Stakeholder Feedback',
        order: 1,
        audience: 'STAKEHOLDER',
        targetRoles: [RoleNames.BA, RoleNames.LCI],
        questions: [
          {
            questionText: 'How effectively did the PM coordinate delivery?',
            questionType: 'RATING',
            order: 1,
            scaleSize: 5,
            requiresNarrative: true,
            isRequired: true,
            options: [
              { label: 'Very Poor', value: 'very_poor', score: 1, order: 1 },
              { label: 'Poor', value: 'poor', score: 2, order: 2 },
              { label: 'Average', value: 'average', score: 3, order: 3 },
              { label: 'Good', value: 'good', score: 4, order: 4 },
              { label: 'Excellent', value: 'excellent', score: 5, order: 5 },
            ],
          },
        ],
      })
      .expect(201)
      .expect((res) => {
        const stakeholderSections = (
          res.body.data.sections as Array<Record<string, unknown>>
        ).filter((section) => section.audience === 'STAKEHOLDER');
        expect(stakeholderSections).toHaveLength(2);
        expect(res.body.data.targetRoleSummaries).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              role: RoleNames.PM,
              totalSections: 1,
              totalQuestions: 1,
            }),
            expect.objectContaining({
              role: RoleNames.BA,
              totalSections: 1,
              totalQuestions: 1,
            }),
            expect.objectContaining({
              role: RoleNames.LCI,
              totalSections: 1,
              totalQuestions: 1,
            }),
          ]),
        );
      });

    const batchDraft = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Custom Batch Route Draft',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        startDate: new Date(Date.now() + 86_400_000).toISOString(),
        endDate: new Date(Date.now() + 172_800_000).toISOString(),
        targetRoles: [RoleNames.PM, RoleNames.BA],
        sections: [
          {
            title: 'Self Review',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'Describe your delivery progress.',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                requiresNarrative: true,
                isRequired: true,
                options: [
                  { label: 'No', value: 'false', score: 0, order: 1 },
                  { label: 'Yes', value: 'true', score: 1, order: 2 },
                ],
              },
            ],
          },
        ],
      })
      .expect(201);

    await request(app)
      .post(`/api/v1/assessment-cycles/${batchDraft.body.data.id}/sections`)
      .set('Authorization', `Bearer ${token}`)
      .send([
        {
          title: 'BA Stakeholder Feedback',
          order: 1,
          audience: 'STAKEHOLDER',
          targetRole: RoleNames.BA,
        },
        {
          title: 'BA Follow-up',
          order: 2,
          audience: 'STAKEHOLDER',
          targetRole: RoleNames.BA,
          questions: [
            {
              questionText: 'How effectively did the PM coordinate delivery?',
              questionType: 'RATING',
              order: 1,
              scaleSize: 5,
              requiresNarrative: true,
              isRequired: true,
              options: [
                { label: 'Very Poor', value: 'very_poor', score: 1, order: 1 },
                { label: 'Poor', value: 'poor', score: 2, order: 2 },
                { label: 'Average', value: 'average', score: 3, order: 3 },
                { label: 'Good', value: 'good', score: 4, order: 4 },
                { label: 'Excellent', value: 'excellent', score: 5, order: 5 },
              ],
            },
          ],
        },
      ])
      .expect(201)
      .expect((res) => {
        const stakeholderSections = (
          res.body.data.sections as Array<Record<string, unknown>>
        ).filter((section) => section.audience === 'STAKEHOLDER');
        expect(stakeholderSections).toHaveLength(2);
        expect(stakeholderSections.map((section) => section.order).sort()).toEqual([1, 2]);
      });

    const duplicateTitleDraft = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Duplicate Section Title Route Draft',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        startDate: new Date(Date.now() + 86_400_000).toISOString(),
        endDate: new Date(Date.now() + 172_800_000).toISOString(),
        targetRoles: [RoleNames.PM, RoleNames.BA],
        sections: [
          {
            title: 'Shared Title',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'Describe your delivery progress.',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                requiresNarrative: true,
                isRequired: true,
                options: [
                  { label: 'No', value: 'false', score: 0, order: 1 },
                  { label: 'Yes', value: 'true', score: 1, order: 2 },
                ],
              },
            ],
          },
        ],
      })
      .expect(201);

    await request(app)
      .post(`/api/v1/assessment-cycles/${duplicateTitleDraft.body.data.id}/sections`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Shared Title',
        order: 1,
        audience: 'STAKEHOLDER',
        targetRole: RoleNames.BA,
        questions: [
          {
            questionText: 'How effectively did the PM coordinate delivery?',
            questionType: 'RATING',
            order: 1,
            scaleSize: 5,
            requiresNarrative: true,
            isRequired: true,
            options: [
              { label: 'Very Poor', value: 'very_poor', score: 1, order: 1 },
              { label: 'Poor', value: 'poor', score: 2, order: 2 },
              { label: 'Average', value: 'average', score: 3, order: 3 },
              { label: 'Good', value: 'good', score: 4, order: 4 },
              { label: 'Excellent', value: 'excellent', score: 5, order: 5 },
            ],
          },
        ],
      })
      .expect(201)
      .expect((res) => {
        const duplicateTitles = (res.body.data.sections as Array<Record<string, unknown>>).filter(
          (section) => section.title === 'Shared Title',
        );
        expect(duplicateTitles).toHaveLength(2);
      });
  });

  it('returns active cycles assigned to the current user role', async () => {
    const { token, template } = await authContext();
    const pm = await createTestUser(RoleNames.PM);
    const otherRegion = await prisma.region.create({
      data: {
        name: `Other Route Region ${Date.now()}`,
        code: `OTHER-${Date.now()}`,
      },
    });
    await prisma.user.update({ where: { id: pm.id }, data: { regionId: otherRegion.id } });

    const created = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send(payload(template.id, { name: 'Active PM Cycle' }))
      .expect(201);

    await request(app)
      .post(`/api/v1/assessment-cycles/${created.body.data.id}/publish`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    await prisma.assessmentCycle.update({
      where: { id: created.body.data.id as string },
      data: {
        startDate: new Date(Date.now() - 86_400_000),
        endDate: new Date(Date.now() + 86_400_000),
        status: 'ACTIVE',
      },
    });

    await request(app)
      .get('/api/v1/assessment-cycles/active/me')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        const cycles = res.body.data as Array<{
          id: string;
          myAssessmentStatus: { overall: string; selfAssessment: string };
        }>;
        expect(cycles.map((item) => item.id)).toContain(created.body.data.id as string);
        expect(cycles.find((item) => item.id === created.body.data.id)?.myAssessmentStatus).toEqual(
          expect.objectContaining({ overall: 'PENDING', selfAssessment: 'PENDING' }),
        );
      });

    const shared = await request(app)
      .post(`/api/v1/assessment-cycles/${created.body.data.id}/share`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const shareUrl = new URL(shared.body.data.shareUrl);
    const publicPath = `${shareUrl.pathname}${shareUrl.search}`;

    await prisma.assessmentTemplateQuestion.updateMany({
      where: { section: { templateId: template.id } },
      data: { questionText: 'Edited after cycle publication' },
    });

    await request(app)
      .get(publicPath)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.id).toBe(created.body.data.id);
        expect(res.body.data.sections[0].questions[0].questionText).toBe('Route cycle question');
        expect(res.body.data.classificationThresholds).toBeDefined();
        expect(res.body.data.createdById).toBeUndefined();
      });

    await request(app)
      .delete(`/api/v1/assessment-cycles/${created.body.data.id}/share`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    await request(app).get(publicPath).expect(404);

    await request(app)
      .post(`/api/v1/assessment-cycles/${created.body.data.id}/review`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });

  it('hides region-scoped active cycles from users outside the selected region', async () => {
    const { token, template, region } = await authContext();
    const pm = await createTestUser(RoleNames.PM);
    const otherRegion = await prisma.region.create({
      data: { name: `Hidden Route Region ${Date.now()}`, code: `HIDDEN-${Date.now()}` },
    });
    await prisma.user.update({ where: { id: pm.id }, data: { regionId: otherRegion.id } });

    const created = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send(payload(template.id, { name: 'Regional Only Cycle', regionIds: [region.id] }))
      .expect(201);

    await request(app)
      .post(`/api/v1/assessment-cycles/${created.body.data.id}/publish`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    await prisma.assessmentCycle.update({
      where: { id: created.body.data.id as string },
      data: {
        startDate: new Date(Date.now() - 86_400_000),
        endDate: new Date(Date.now() + 86_400_000),
        status: 'ACTIVE',
      },
    });

    await request(app)
      .get('/api/v1/assessment-cycles/active/me')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        const cycles = res.body.data as Array<{ id: string }>;
        expect(cycles.map((item) => item.id)).not.toContain(created.body.data.id as string);
      });
  });

  it('allows publishing when a date-only end date is today', async () => {
    const { token, template } = await authContext();
    const created = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send(
        payload(template.id, {
          name: 'Ends Today Cycle',
          startDate: new Date(Date.now() - 86_400_000).toISOString(),
          endDate: new Date().toISOString().slice(0, 10),
        }),
      )
      .expect(201);

    await request(app)
      .post(`/api/v1/assessment-cycles/${created.body.data.id}/publish`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => expect(res.body.data.status).toBe('ACTIVE'));
  });

  it('supports template-free custom drafts with inline or incrementally added questions', async () => {
    const { token, template } = await authContext();
    const dates = {
      startDate: new Date(Date.now() - 86_400_000).toISOString(),
      endDate: new Date(Date.now() + 172_800_000).toISOString(),
    };

    await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...dates,
        name: 'Invalid Mixed Cycle',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        roleTemplateIds: { PM: template.id },
        targetRoles: [RoleNames.PM],
      })
      .expect(400);

    const created = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...dates,
        name: 'Custom Inline Cycle',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        targetRoles: [RoleNames.PM],
        sections: [
          {
            title: 'Delivery',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'How would you rate delivery consistency?',
                questionType: 'RATING',
                order: 1,
                scaleSize: 5,
                options: [
                  { label: 'Very Poor', value: 'very_poor', score: 1, order: 1 },
                  { label: 'Poor', value: 'poor', score: 2, order: 2 },
                  { label: 'Average', value: 'average', score: 3, order: 3 },
                  { label: 'Good', value: 'good', score: 4, order: 4 },
                  { label: 'Excellent', value: 'excellent', score: 5, order: 5 },
                ],
              },
            ],
          },
        ],
      })
      .expect(201);

    expect(created.body.data).toMatchObject({
      creationMode: 'CUSTOM',
      roleTemplateIds: {},
    });
    expect(created.body.data.sections[0]).toMatchObject({
      title: 'Delivery',
      audience: 'SELF',
    });

    await request(app)
      .post(`/api/v1/assessment-cycles/${created.body.data.id}/publish`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const emptyDraft = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...dates,
        name: 'Custom Empty Draft',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        targetRoles: [RoleNames.PM],
      })
      .expect(201);

    await request(app)
      .post(`/api/v1/assessment-cycles/${emptyDraft.body.data.id}/publish`)
      .set('Authorization', `Bearer ${token}`)
      .expect(422);

    await request(app)
      .post(`/api/v1/assessment-cycles/${emptyDraft.body.data.id}/sections`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Incremental Section',
        order: 1,
        questions: [
          {
            questionText: 'What outcome did you deliver?',
            questionType: 'BOOLEAN',
            trueOptionValue: 'true',
            order: 1,
            options: [
              { label: 'No', value: 'false', score: 0, order: 1 },
              { label: 'Yes', value: 'true', score: 1, order: 2 },
            ],
          },
        ],
      })
      .expect(201)
      .expect((res) => expect(res.body.data.sections[0].audience).toBe('SELF'));
  });

  it('imports one target role structure from an existing cycle into a custom draft', async () => {
    const { token } = await authContext();
    const dates = {
      startDate: new Date(Date.now() + 86_400_000).toISOString(),
      endDate: new Date(Date.now() + 172_800_000).toISOString(),
    };

    const source = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...dates,
        name: 'Source Import Cycle',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        targetRoles: [RoleNames.PM, RoleNames.BA, RoleNames.LCI],
        sections: [
          {
            title: 'Source PM Section',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'Source PM question',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                options: [
                  { label: 'No', value: 'false', score: 0, order: 1 },
                  { label: 'Yes', value: 'true', score: 1, order: 2 },
                ],
              },
            ],
          },
          {
            title: 'Shared Stakeholder Import',
            order: 1,
            audience: 'STAKEHOLDER',
            targetRoles: [RoleNames.BA, RoleNames.LCI],
            questions: [
              {
                questionText: 'Shared import question',
                questionType: 'RATING',
                order: 1,
                scaleSize: 5,
                options: [
                  { label: 'Very Poor', value: 'very_poor', score: 1, order: 1 },
                  { label: 'Poor', value: 'poor', score: 2, order: 2 },
                  { label: 'Average', value: 'average', score: 3, order: 3 },
                  { label: 'Good', value: 'good', score: 4, order: 4 },
                  { label: 'Excellent', value: 'excellent', score: 5, order: 5 },
                ],
              },
            ],
          },
        ],
      })
      .expect(201);

    const destination = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...dates,
        name: 'Destination Import Cycle',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        targetRoles: [RoleNames.PM, RoleNames.BA],
        sections: [
          {
            title: 'Destination PM Section',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'Destination PM question',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                options: [
                  { label: 'No', value: 'false', score: 0, order: 1 },
                  { label: 'Yes', value: 'true', score: 1, order: 2 },
                ],
              },
            ],
          },
          {
            title: 'Old BA Route Section',
            order: 1,
            audience: 'STAKEHOLDER',
            targetRole: RoleNames.BA,
            questions: [
              {
                questionText: 'Old BA route question',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                options: [
                  { label: 'No', value: 'false', score: 0, order: 1 },
                  { label: 'Yes', value: 'true', score: 1, order: 2 },
                ],
              },
            ],
          },
        ],
      })
      .expect(201);

    await request(app)
      .post(`/api/v1/assessment-cycles/${destination.body.data.id}/import-from-cycle`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        sourceCycleId: source.body.data.id,
        targetRole: RoleNames.BA,
      })
      .expect(200)
      .expect((res) => {
        const pmSections = (res.body.data.sections as Array<Record<string, unknown>>).filter(
          (section) => section.targetRole === RoleNames.PM,
        );
        const baSections = (res.body.data.sections as Array<Record<string, unknown>>).filter(
          (section) => section.targetRole === RoleNames.BA,
        );

        expect(pmSections).toEqual(
          expect.arrayContaining([expect.objectContaining({ title: 'Destination PM Section' })]),
        );
        expect(baSections).toEqual(
          expect.arrayContaining([expect.objectContaining({ title: 'Shared Stakeholder Import' })]),
        );
        expect(baSections).toHaveLength(1);
      });
  });

  it('defaults BA section audience to stakeholder when omitted on incremental add', async () => {
    const { token } = await authContext();
    const dates = {
      startDate: new Date(Date.now() + 86_400_000).toISOString(),
      endDate: new Date(Date.now() + 172_800_000).toISOString(),
    };

    const draft = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...dates,
        name: 'Incremental BA Audience Draft',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        targetRoles: [RoleNames.PM, RoleNames.BA],
      })
      .expect(201);

    await request(app)
      .post(`/api/v1/assessment-cycles/${draft.body.data.id}/sections`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'BA Stakeholder Feedback',
        order: 1,
        targetRole: RoleNames.BA,
        questions: [
          {
            questionText: 'Did the PM communicate clearly?',
            questionType: 'BOOLEAN',
            trueOptionValue: 'true',
            order: 1,
            options: [
              { label: 'No', value: 'false', score: 0, order: 1 },
              { label: 'Yes', value: 'true', score: 1, order: 2 },
            ],
          },
        ],
      })
      .expect(201)
      .expect((res) => {
        expect(
          (res.body.data.sections as Array<{ targetRole?: string; audience: string }>).find(
            (section) => section.targetRole === RoleNames.BA,
          )?.audience,
        ).toBe('STAKEHOLDER');
      });
  });

  it('replaces custom draft sections through cycle patch without requiring name', async () => {
    const { token } = await authContext();
    const dates = {
      startDate: new Date(Date.now() + 86_400_000).toISOString(),
      endDate: new Date(Date.now() + 172_800_000).toISOString(),
    };

    const created = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...dates,
        name: 'Patch Replace Draft',
        frequency: 'AD_HOC',
        creationMode: 'CUSTOM',
        targetRoles: [RoleNames.PM, RoleNames.BA],
        sections: [
          {
            title: 'Original Self Section',
            order: 1,
            audience: 'SELF',
            questions: [
              {
                questionText: 'Original self question',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                options: [
                  { label: 'No', value: 'false', score: 0, order: 1 },
                  { label: 'Yes', value: 'true', score: 1, order: 2 },
                ],
              },
            ],
          },
        ],
      })
      .expect(201);

    await request(app)
      .patch(`/api/v1/assessment-cycles/${created.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        sections: [
          {
            title: 'Updated Self Section',
            description: 'Questions answered by the PM.',
            order: 1,
            audience: 'SELF',
            targetRole: RoleNames.PM,
            questions: [
              {
                questionText: 'Updated self question',
                questionType: 'RATING',
                order: 1,
                scaleSize: 5,
                options: [
                  { label: 'Very Poor', value: 'very_poor', score: 1, order: 1 },
                  { label: 'Poor', value: 'poor', score: 2, order: 2 },
                  { label: 'Average', value: 'average', score: 3, order: 3 },
                  { label: 'Good', value: 'good', score: 4, order: 4 },
                  { label: 'Excellent', value: 'excellent', score: 5, order: 5 },
                ],
              },
            ],
          },
          {
            title: 'Updated BA Section',
            description: 'Questions answered by BA stakeholders.',
            order: 1,
            audience: 'STAKEHOLDER',
            targetRole: RoleNames.BA,
            questions: [
              {
                questionText: 'Updated BA question',
                questionType: 'BOOLEAN',
                trueOptionValue: 'true',
                order: 1,
                options: [
                  { label: 'No', value: 'false', score: 0, order: 1 },
                  { label: 'Yes', value: 'true', score: 1, order: 2 },
                ],
              },
            ],
          },
        ],
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.name).toBe('Patch Replace Draft');
        expect(res.body.data.sections).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              title: 'Updated Self Section',
              targetRole: RoleNames.PM,
            }),
            expect.objectContaining({
              title: 'Updated BA Section',
              targetRole: RoleNames.BA,
            }),
          ]),
        );
        expect(
          (res.body.data.sections as Array<Record<string, unknown>>).some(
            (section) => section.title === 'Original Self Section',
          ),
        ).toBe(false);
      });
  });
});
