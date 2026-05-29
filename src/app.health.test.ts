import request from 'supertest';
import { createApp } from '@/app';
describe('health', () => {
  it('returns a root welcome response', async () => {
    const res = await request(createApp()).get('/').expect(200);

    expect(res.body).toMatchObject({
      success: true,
      message: 'Welcome to PMEAT_TEST',
      data: {
        name: 'PMEAT_TEST',
        api: '/api/v1',
        health: '/health',
      },
    });
  });

  it('returns an api index response', async () => {
    const res = await request(createApp()).get('/api/v1').expect(200);

    expect(res.body).toMatchObject({
      success: true,
      message: 'PMEAT_TEST API',
      data: {
        name: 'PMEAT_TEST',
        api: '/api/v1',
        health: '/health',
      },
    });
  });

  it('returns ok', async () => {
    const res = await request(createApp()).get('/health').expect(200);
    expect(res.body.success).toBe(true);
  });
});
