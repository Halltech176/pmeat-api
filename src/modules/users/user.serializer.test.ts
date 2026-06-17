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
      pmAssignments: [
        {
          assignee: {
            id: 'assignee-id',
            firstName: 'Lee',
            lastName: 'Contributor',
            email: 'lee@test.com',
            organizationName: 'Acme',
            roles: [{ role: { name: 'LCI' } }],
          },
        },
      ],
      assignedPmAssignments: [
        {
          pm: {
            id: 'pm-id',
            firstName: 'Pat',
            lastName: 'Manager',
            email: 'pat@test.com',
            roles: [{ role: { name: 'PM' } }],
          },
        },
      ],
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
      affiliationCounts: {
        total: 2,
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

  it('can omit affiliation data entirely for auth-focused responses', () => {
    const serialized = serializeUser(
      {
        id: 'user-id',
        email: 'auth@test.com',
        roles: [{ role: { name: 'PM' } }],
        pmAssignments: [{ assignee: { id: 'assignee-id', roles: [{ role: { name: 'BA' } }] } }],
      },
      { affiliations: 'none' },
    );

    expect(serialized).not.toHaveProperty('affiliationCounts');
    expect(serialized).not.toHaveProperty('affiliations');
  });

  it('can include detailed affiliations for full profile responses', () => {
    const serialized = serializeUser(
      {
        id: 'user-id',
        email: 'detail@test.com',
        roles: [{ role: { name: 'PM' } }],
        pmAssignments: [
          {
            assignee: {
              id: 'assignee-id',
              firstName: 'Lee',
              lastName: 'Contributor',
              email: 'lee@test.com',
              organizationName: 'Acme',
              roles: [{ role: { name: 'LCI' } }],
            },
          },
        ],
      },
      { affiliations: 'details' },
    );

    expect(serialized).toMatchObject({
      affiliations: {
        assignedUsers: [
          expect.objectContaining({
            id: 'assignee-id',
            email: 'lee@test.com',
            organizationName: 'Acme',
            roles: ['LCI'],
          }),
        ],
        assignedPms: [],
      },
    });
  });
});
