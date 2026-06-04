import request from 'supertest';
import { RoleNames } from '../../../common/constants/app.constants';
import { createApp } from '../../../app';
import { prisma } from '../../../database/prisma';
import { getAuthToken, createTestUser } from '../../../../tests/helpers/auth.helper';
import { RoleRepository } from '../../roles/role.repository';

const app = createApp();
let sequence = 0;

async function authContext() {
  sequence += 1;
  const region = await prisma.region.create({
    data: { name: `Route Region ${sequence}`, code: `RT${sequence}` },
  });
  const user = await createTestUser(RoleNames.ADMIN);
  await prisma.user.update({ where: { id: user.id }, data: { regionId: region.id } });
  return { region, token: getAuthToken(user.id), user };
}

async function tokenWithoutCyclePermission() {
  sequence += 1;
  const role = await RoleRepository.create({ name: RoleNames.PM, isSystem: false });
  const user = await prisma.user.create({
    data: {
      firstName: 'No',
      lastName: 'Permission',
      email: `no-permission-${sequence}@test.com`,
      status: 'active',
      roles: { create: { role: { connect: { id: role.id } } } },
    },
  });
  return getAuthToken(user.id, RoleNames.PM);
}

function payload(regionId: string, overrides: Record<string, unknown> = {}) {
  return {
    name: 'Q1 2026 Cycle',
    frequency: 'QUARTERLY',
    period: 'Q1',
    year: 2026,
    startDate: '2026-01-01T00:00:00.000Z',
    endDate: '2026-03-31T00:00:00.000Z',
    submissionStartDate: '2026-03-31T00:00:00.000Z',
    submissionEndDate: '2026-04-10T00:00:00.000Z',
    reviewStartDate: '2026-04-11T00:00:00.000Z',
    reviewEndDate: '2026-04-20T00:00:00.000Z',
    regionId,
    ...overrides,
  };
}

describe('AssessmentCycle routes', () => {
  it('creates, lists, reads, updates, activates, returns current, cancels, and soft deletes a cycle', async () => {
    const { region, token } = await authContext();

    const created = await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .send(payload(region.id))
      .expect(201);
    const id = created.body.data.id;
    expect(created.body.data.regionId).toBeUndefined();

    await request(app)
      .get('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${token}`)
      .query({
        status: 'DRAFT',
        frequency: 'QUARTERLY',
        period: 'Q1',
        year: '2026',
        regionId: region.id,
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toHaveLength(1);
        expect(res.body.meta.total).toBe(1);
        expect(res.body.data[0].regionId).toBeUndefined();
      });

    await request(app)
      .get(`/api/v1/assessment-cycles/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.id).toBe(id);
        expect(res.body.data.regionId).toBeUndefined();
      });

    await request(app)
      .patch(`/api/v1/assessment-cycles/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Updated Cycle' })
      .expect(200)
      .expect((res) => expect(res.body.data.name).toBe('Updated Cycle'));

    await request(app)
      .patch(`/api/v1/assessment-cycles/${id}/activate`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => expect(res.body.data.status).toBe('ACTIVE'));

    await request(app)
      .get('/api/v1/assessment-cycles/active/current')
      .set('Authorization', `Bearer ${token}`)
      .query({ regionId: region.id })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.id).toBe(id);
        expect(res.body.data.regionId).toBeUndefined();
      });

    await request(app)
      .patch(`/api/v1/assessment-cycles/${id}/close`)
      .set('Authorization', `Bearer ${token}`)
      .expect(422);

    await request(app)
      .patch(`/api/v1/assessment-cycles/${id}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => expect(res.body.data.status).toBe('CANCELLED'));

    await request(app)
      .delete(`/api/v1/assessment-cycles/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect((res) => expect(res.body.data.deletedAt).toBeTruthy());

    await request(app)
      .get(`/api/v1/assessment-cycles/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });

  it('rejects missing auth and users without required permission', async () => {
    const { region } = await authContext();
    const forbiddenToken = await tokenWithoutCyclePermission();

    await request(app).get('/api/v1/assessment-cycles').expect(401);
    await request(app)
      .post('/api/v1/assessment-cycles')
      .set('Authorization', `Bearer ${forbiddenToken}`)
      .send(payload(region.id))
      .expect(403);
  });
});
