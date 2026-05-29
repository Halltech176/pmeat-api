import { serializeUser } from './user.serializer';

describe('serializeUser', () => {
  it('removes sensitive fields from users and nested relations', () => {
    const serialized = serializeUser({
      id: 'user-id',
      email: 'invited@test.com',
      password: 'hashed-password',
      inviteToken: 'hashed-invite-token',
      inviteTokenExpiresAt: new Date(),
      resetPasswordToken: 'hashed-reset-token',
      roles: [{ role: { name: 'ADMIN' } }],
      onboardedBy: {
        id: 'admin-id',
        email: 'admin@test.com',
        password: 'admin-hash',
        roles: [{ role: { name: 'ADMIN' } }],
      },
    });

    expect(serialized).toMatchObject({
      id: 'user-id',
      email: 'invited@test.com',
      roles: ['ADMIN'],
      onboardedBy: {
        id: 'admin-id',
        email: 'admin@test.com',
        roles: [{ role: { name: 'ADMIN' } }],
      },
    });
    expect(serialized).not.toHaveProperty('password');
    expect(serialized).not.toHaveProperty('inviteToken');
    expect(serialized).not.toHaveProperty('inviteTokenExpiresAt');
    expect(serialized).not.toHaveProperty('resetPasswordToken');
    expect(serialized.onboardedBy).not.toHaveProperty('password');
  });
});
