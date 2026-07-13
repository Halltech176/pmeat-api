import request from 'supertest';
import { createApp } from '../../app';
import { RoleNames } from '../../common/constants/app.constants';
import { prisma } from '../../database/prisma';
import { createTestUser, getAuthToken } from '../../../tests/helpers/auth.helper';

const app = createApp();

describe('File routes', () => {
  it('uploads multiple files for a valid category', async () => {
    const user = await createTestUser(RoleNames.PM);

    await request(app)
      .post('/api/v1/files/upload')
      .set('Authorization', `Bearer ${getAuthToken(user.id, RoleNames.PM)}`)
      .field('category', 'document')
      .attach('files', Buffer.from('first test file'), 'one.txt')
      .attach('files', Buffer.from('second test file'), 'two.txt')
      .expect(201)
      .expect((res) => {
        expect(res.body.data.category).toBe('document');
        expect(res.body.data.files).toHaveLength(2);
        expect(res.body.data.files[0]).toMatchObject({
          id: expect.any(String),
          provider: 'mock',
          category: 'document',
          contentType: 'text/plain',
        });
        expect(res.body.data.files[0].url).toContain('https://mock-storage.local/');
        expect(res.body.meta).toMatchObject({ total: 2 });
      });
  });

  it('rejects unsupported avatar file types', async () => {
    const user = await createTestUser(RoleNames.PM);

    await request(app)
      .post('/api/v1/files/upload')
      .set('Authorization', `Bearer ${getAuthToken(user.id, RoleNames.PM)}`)
      .field('category', 'avatar')
      .attach('files', Buffer.from('not an image'), 'avatar.txt')
      .expect(400)
      .expect((res) => {
        expect(res.body.error).toMatchObject({
          code: 'BAD_REQUEST',
          message: 'Unsupported file type for avatar',
        });
      });
  });

  it('uploads video and audio learning-resource media', async () => {
    const user = await createTestUser(RoleNames.ADMIN);

    await request(app)
      .post('/api/v1/files/upload')
      .set('Authorization', `Bearer ${getAuthToken(user.id, RoleNames.ADMIN)}`)
      .field('category', 'video')
      .attach('files', Buffer.from('fake mp4 contents'), {
        filename: 'training.mp4',
        contentType: 'video/mp4',
      })
      .expect(201)
      .expect((res) => expect(res.body.data.files[0].contentType).toBe('video/mp4'));

    await request(app)
      .post('/api/v1/files/upload')
      .set('Authorization', `Bearer ${getAuthToken(user.id, RoleNames.ADMIN)}`)
      .field('category', 'audio')
      .attach('files', Buffer.from('fake mp3 contents'), {
        filename: 'coaching.mp3',
        contentType: 'audio/mpeg',
      })
      .expect(201)
      .expect((res) => expect(res.body.data.files[0].contentType).toBe('audio/mpeg'));
  });

  it('updates the authenticated user avatar from avatarFileId and persists the URL', async () => {
    const user = await createTestUser(RoleNames.PM);
    const uploadResponse = await request(app)
      .post('/api/v1/files/upload')
      .set('Authorization', `Bearer ${getAuthToken(user.id, RoleNames.PM)}`)
      .field('category', 'avatar')
      .attach('files', Buffer.from('fake png contents'), 'avatar.png')
      .expect(201);

    const avatarFileId = uploadResponse.body.data.files[0]?.id as string;

    await request(app)
      .patch(`/api/v1/users/${user.id}`)
      .set('Authorization', `Bearer ${getAuthToken(user.id, RoleNames.PM)}`)
      .send({ avatarFileId })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.avatar).toContain('https://mock-storage.local/');
      });

    const storedUser = await prisma.user.findUnique({ where: { id: user.id } });
    expect(storedUser?.avatar).toContain('https://mock-storage.local/');
  });
});
