import request from 'supertest';
import { RoleNames } from '../../common/constants/app.constants';
import { createApp } from '../../app';
import { prisma } from '../../database/prisma';
import { createTestUser, getAuthToken } from '../../../tests/helpers/auth.helper';

const app = createApp();

describe('Notification routes', () => {
  it('lists, filters, marks, and deletes current user notifications', async () => {
    const user = await createTestUser(RoleNames.PM);
    const other = await createTestUser(RoleNames.BA);
    const ownUnread = await prisma.notification.create({
      data: {
        userId: user.id,
        type: 'assessment_assigned',
        title: 'Assessment assigned',
        message: 'Complete your assessment.',
        entityType: 'assessmentCycle',
        entityId: 'cycle-1',
        actionUrl: 'https://app.test/assessments?cycleId=cycle-1',
      },
    });
    await prisma.notification.create({
      data: {
        userId: user.id,
        type: 'report_generated',
        title: 'Feedback reviewed',
        message: 'Your feedback was reviewed.',
        readAt: new Date(),
      },
    });
    await prisma.notification.create({
      data: {
        userId: other.id,
        type: 'assessment_assigned',
        title: 'Other notification',
        message: 'Hidden from current user.',
      },
    });

    await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${getAuthToken(user.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toHaveLength(2);
        expect(res.body.meta.unreadCount).toBe(1);
      });

    await request(app)
      .get('/api/v1/notifications?read=false&type=assessment_assigned')
      .set('Authorization', `Bearer ${getAuthToken(user.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0]).toMatchObject({ id: ownUnread.id, readAt: null });
      });

    await request(app)
      .get('/api/v1/notifications?q=reviewed')
      .set('Authorization', `Bearer ${getAuthToken(user.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0]).toMatchObject({ title: 'Feedback reviewed' });
      });

    await request(app)
      .patch('/api/v1/notifications/read')
      .set('Authorization', `Bearer ${getAuthToken(user.id, RoleNames.PM)}`)
      .send({ ids: [ownUnread.id] })
      .expect(200)
      .expect((res) => expect(res.body.data.updatedCount).toBe(1));

    await request(app)
      .patch('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${getAuthToken(user.id, RoleNames.PM)}`)
      .expect(200);

    await request(app)
      .delete(`/api/v1/notifications/${ownUnread.id}`)
      .set('Authorization', `Bearer ${getAuthToken(user.id, RoleNames.PM)}`)
      .expect(200);
  });
});
