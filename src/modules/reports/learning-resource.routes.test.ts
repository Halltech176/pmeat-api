import request from 'supertest';
import { createApp } from '../../app';
import { RoleNames } from '../../common/constants/app.constants';
import { prisma } from '../../database/prisma';
import { createTestUser, getAuthToken } from '../../../tests/helpers/auth.helper';

const app = createApp();

describe('Learning resource routes', () => {
  it('allows only an admin to create a resource and requires canonical competency tags', async () => {
    const pm = await createTestUser(RoleNames.PM);
    const payload = {
      title: 'Communication practice guide',
      description: 'A practical guide for clearer partnership communication.',
      provider: 'PMEAT Academy',
      url: 'https://example.com/communication-guide',
      resourceType: 'GUIDE',
      competencyTags: ['communication-and-collaboration'],
    };

    await request(app)
      .post('/api/v1/learning-resources')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .set('Idempotency-Key', 'pm-cannot-create-resource')
      .send(payload)
      .expect(403);

    const admin = await createTestUser(RoleNames.ADMIN);
    await request(app)
      .post('/api/v1/learning-resources')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .set('Idempotency-Key', 'invalid-resource-tag')
      .send({ ...payload, competencyTags: ['Communication Quality'] })
      .expect(400);

    await request(app)
      .post('/api/v1/learning-resources')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .set('Idempotency-Key', 'valid-resource')
      .send(payload)
      .expect(201)
      .expect((res) => {
        expect(res.body.data).toMatchObject({
          url: payload.url,
          resourceType: 'GUIDE',
          competencyTags: ['communication-and-collaboration'],
          createdById: admin.id,
        });
      });
  });

  it('creates a resource from an uploaded file and exposes structured metadata', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);
    const upload = await request(app)
      .post('/api/v1/files/upload')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .field('category', 'document')
      .attach('files', Buffer.from('resource contents'), 'resource.txt')
      .expect(201);
    const storedFileId = upload.body.data.files[0].id as string;

    const created = await request(app)
      .post('/api/v1/learning-resources')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .set('Idempotency-Key', 'stored-resource')
      .send({
        title: 'Internal delivery checklist',
        description: 'An internal checklist for reliable delivery.',
        provider: 'PMEAT Academy',
        storedFileId,
        resourceType: 'DOCUMENT',
        competencyTags: ['delivery-accountability-and-impact'],
      })
      .expect(201);

    expect(created.body.data).toMatchObject({
      storedFileId,
      url: expect.stringContaining('https://mock-storage.local/'),
    });
    expect(await prisma.learningResource.count({ where: { storedFileId } })).toBe(1);

    await request(app)
      .get('/api/v1/learning-resources/metadata')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.competencyTags).toContain('delivery-accountability-and-impact');
        expect(res.body.data.resourceTypes).toContain('DOCUMENT');
      });
  });
});
