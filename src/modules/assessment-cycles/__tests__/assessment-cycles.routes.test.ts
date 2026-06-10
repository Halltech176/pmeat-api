import request from 'supertest';
import { RoleNames } from '../../../common/constants/app.constants';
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
      sections: {
        create: {
          title: 'Route Cycle Section',
          order: 1,
          questions: {
            create: {
              questionText: 'Route cycle question',
              questionType: 'TEXT',
              order: 1,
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
    startDate: new Date(Date.now() + 86_400_000).toISOString(),
    endDate: new Date(Date.now() + 172_800_000).toISOString(),
    assessmentTemplateId: templateId,
    targetRoles: [RoleNames.PM],
    ...overrides,
  };
}

describe('AssessmentCycle routes', () => {
  it('creates, lists, reads, updates, publishes, cancels, and rejects old fields', async () => {
    const { token, template } = await authContext();

    await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...payload(template.id), submissionStartDate: '2026-01-01T00:00:00.000Z' })
      .expect(400);

    const created = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send(payload(template.id))
      .expect(201);
    const id = created.body.data.id;
    expect(created.body.data.regionId).toBeUndefined();
    expect(created.body.data.status).toBe('DRAFT');

    await request(app)
      .get('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .query({ status: 'DRAFT', frequency: 'QUARTERLY' })
      .expect(200)
      .expect((res) => expect(res.body.meta.total).toBeGreaterThanOrEqual(1));

    await request(app)
      .get(`/api/v1/assessment-cycles/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => expect(res.body.data.id).toBe(id));

    await request(app)
      .patch(`/api/v1/assessment-cycles/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Updated Cycle' })
      .expect(200)
      .expect((res) => expect(res.body.data.name).toBe('Updated Cycle'));

    await request(app)
      .post(`/api/v1/assessment-cycles/${id}/publish`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => expect(['SCHEDULED', 'ACTIVE']).toContain(res.body.data.status));

    await request(app)
      .post(`/api/v1/assessment-cycles/${id}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .send({ cancellationReason: 'Changed plan' })
      .expect(200)
      .expect((res) => expect(res.body.data.status).toBe('CANCELLED'));
  });

  it('returns active cycles assigned to the current user role', async () => {
    const { region, token, template } = await authContext();
    const pm = await createTestUser(RoleNames.PM);
    await prisma.user.update({ where: { id: pm.id }, data: { regionId: region.id } });

    const created = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send(
        payload(template.id, {
          name: 'Active PM Cycle',
          startDate: new Date(Date.now() - 86_400_000).toISOString(),
          endDate: new Date(Date.now() + 86_400_000).toISOString(),
        }),
      )
      .expect(201);

    await request(app)
      .post(`/api/v1/assessment-cycles/${created.body.data.id}/publish`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    await request(app)
      .get('/api/v1/assessment-cycles/active/me')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        const cycles = res.body.data as Array<{ id: string }>;
        expect(cycles.map((item) => item.id)).toContain(created.body.data.id as string);
      });
  });
});
