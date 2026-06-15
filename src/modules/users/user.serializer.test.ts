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
      failedLoginAttempts: 2,
      lockedUntil: new Date(),
      lastFailedLoginAt: new Date(),
      socialAuthProvider: 'GOOGLE',
      deletedAt: null,
      regionId: 'region-id',
      region: {
        id: 'region-id',
        name: 'Africa',
      },
      supervisorId: 'supervisor-id',
      supervisor: {
        id: 'supervisor-id',
        email: 'supervisor@test.com',
        roles: [{ role: { name: 'SUPERVISOR' } }],
      },
      roles: [{ role: { name: 'ADMIN' } }],
      onboardedBy: {
        id: 'admin-id',
        email: 'admin@test.com',
        password: 'admin-hash',
        regionId: 'admin-region-id',
        region: { id: 'admin-region-id', name: 'Africa' },
        roles: [{ role: { name: 'ADMIN' } }],
      },
    });

    expect(serialized).toMatchObject({
      id: 'user-id',
      email: 'invited@test.com',
      regionId: 'region-id',
      region: { id: 'region-id', name: 'Africa' },
      supervisorId: 'supervisor-id',
      supervisor: {
        id: 'supervisor-id',
        email: 'supervisor@test.com',
        roles: ['SUPERVISOR'],
      },
      roles: ['ADMIN'],
    });
    expect(serialized).not.toHaveProperty('password');
    expect(serialized).not.toHaveProperty('inviteToken');
    expect(serialized).not.toHaveProperty('inviteTokenExpiresAt');
    expect(serialized).not.toHaveProperty('resetPasswordToken');
    expect(serialized).not.toHaveProperty('failedLoginAttempts');
    expect(serialized).not.toHaveProperty('lockedUntil');
    expect(serialized).not.toHaveProperty('lastFailedLoginAt');
    expect(serialized).not.toHaveProperty('socialAuthProvider');
    expect(serialized).not.toHaveProperty('deletedAt');
    expect(serialized).not.toHaveProperty('onboardedBy');
    expect(serialized).not.toHaveProperty('onboardedById');
    expect(serialized).not.toHaveProperty('onboardedByRole');
  });
});
