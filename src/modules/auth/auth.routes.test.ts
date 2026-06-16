import request from 'supertest';
import { createApp } from '../../app';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { JobEvents } from '../../jobs/job.types';
import { UserRepository } from '../users/user.repository';
import { TokenHashUtil } from '../../common/utils/app.utils';

const app = createApp();

describe('Auth invite helper routes', () => {
  it('allows invited users to request a fresh invite link', async () => {
    await UserRepository.create({
      firstName: 'Pending',
      lastName: 'Invitee',
      email: 'route-pending-invite@test.com',
      status: 'pending',
    });
    BackgroundJobService.clearRecordedEvents();

    await request(app)
      .post('/api/v1/auth/request-invite-link')
      .send({
        email: 'route-pending-invite@test.com',
        frontendUrl: 'https://portal.example.com/accept-invite',
      })
      .expect(200)
      .expect((res) => {
        expect(res.body.message).toBe(
          'If the invitation is still pending, a new invite link will be sent.',
        );
        expect(res.body.data.message).toBe(
          'If the invitation is still pending, a new invite link will be sent',
        );
      });

    expect(BackgroundJobService.recordedEvents()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: JobEvents.INVITE_SENT,
          sideEffects: expect.objectContaining({
            email: expect.objectContaining({ to: 'route-pending-invite@test.com' }),
          }),
        }),
      ]),
    );
  });

  it('returns explicit invite token status for the frontend', async () => {
    const token = TokenHashUtil.generate();
    await UserRepository.create({
      firstName: 'Token',
      lastName: 'Invitee',
      email: 'route-valid-invite@test.com',
      status: 'pending',
      inviteToken: token.hashed,
      inviteTokenExpiresAt: new Date(Date.now() + 60_000),
    });

    await request(app)
      .get(`/api/v1/auth/invite-status/${token.raw}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toMatchObject({
          status: 'valid',
          isValid: true,
          isExpired: false,
          email: 'route-valid-invite@test.com',
        });
      });
  });
});
