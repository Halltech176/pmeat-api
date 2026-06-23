/* eslint-disable no-console */
import request from 'supertest';
import { createApp } from '../../src/app';
import { prisma } from '../../src/database/prisma';
import { getAuthToken, createTestUser } from '../../tests/helpers/auth.helper';
import { RoleNames } from '../../src/common/constants/app.constants';

void (async () => {
  const app = createApp();
  const suffix = `${Date.now()}-debug`;
  const region = await prisma.region.create({ data: { name: `Dbg Region ${suffix}`, code: `DBG${suffix}`, isDefault: true } });
  const user = await createTestUser(RoleNames.ADMIN);
  await prisma.user.update({ where: { id: user.id }, data: { regionId: region.id } });
  const template = await prisma.assessmentTemplate.create({
    data: {
      name: `Dbg Template ${suffix}`,
      isActive: true,
      status: 'ACTIVE',
      sections: {
        create: {
          title: 'Dbg Section',
          order: 1,
          questions: {
            create: {
              questionText: 'Dbg',
              questionType: 'BOOLEAN',
              trueOptionValue: 'true',
              order: 1,
              options: { create: [
                { label: 'No', value: 'false', score: 0, order: 1 },
                { label: 'Yes', value: 'true', score: 1, order: 2 }
              ] },
            },
          },
        },
      },
    },
  });

  const token = getAuthToken(user.id);
  const payload = {
    name: 'Active PM Cycle',
    startDate: new Date(Date.now() - 86_400_000).toISOString(),
    endDate: new Date(Date.now() + 86_400_000).toISOString(),
    roleTemplateIds: { PM: template.id },
    targetRoles: [RoleNames.PM],
    frequency: 'QUARTERLY',
  };

  const created = await request(app).post('/api/v1/assessment-cycles').set('Authorization', `Bearer ${token}`).send(payload);
  console.log('create status', created.status);
  console.log('create body', JSON.stringify(created.body, null, 2));

  const publish = await request(app).post(`/api/v1/assessment-cycles/${created.body.data.id}/publish`).set('Authorization', `Bearer ${token}`);
  console.log('publish status', publish.status);
  console.log('publish body', JSON.stringify(publish.body, null, 2));

  process.exit(0);
})();
