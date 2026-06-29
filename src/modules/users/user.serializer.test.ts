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
      affiliationCounts: {
        total: 1,
        bas: 0,
        lcis: 1,
      },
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
        supervisedPms: [],
      },
    });
  });

  it('can omit supervisor details when requested', () => {
    const serialized = serializeUser(
      {
        id: 'pm-id',
        email: 'pm@test.com',
        supervisorId: 'supervisor-id',
        supervisor: {
          id: 'supervisor-id',
          email: 'supervisor@test.com',
          roles: [{ role: { name: 'SUPERVISOR' } }],
        },
        roles: [{ role: { name: 'PM' } }],
      },
      { includeSupervisor: false },
    );

    expect(serialized).not.toHaveProperty('supervisor');
    expect(serialized).not.toHaveProperty('supervisorId');
  });

  it('rolls up supervisor affiliations across supervised PMs and their assignees', () => {
    const user = {
      id: 'supervisor-id',
      email: 'supervisor@test.com',
      roles: [{ role: { name: 'SUPERVISOR' } }],
      supervisees: [
        {
          id: 'pm-1',
          firstName: 'Pat',
          lastName: 'One',
          email: 'pm1@test.com',
          roles: [{ role: { name: 'PM' } }],
          pmAssignments: [
            {
              assignee: {
                id: 'ba-1',
                firstName: 'Bea',
                lastName: 'One',
                email: 'ba1@test.com',
                roles: [{ role: { name: 'BA' } }],
              },
            },
            {
              assignee: {
                id: 'lci-1',
                firstName: 'Lee',
                lastName: 'One',
                email: 'lci1@test.com',
                roles: [{ role: { name: 'LCI' } }],
              },
            },
          ],
        },
        {
          id: 'pm-2',
          firstName: 'Pat',
          lastName: 'Two',
          email: 'pm2@test.com',
          roles: [{ role: { name: 'PM' } }],
          pmAssignments: [
            {
              assignee: {
                id: 'ba-1',
                firstName: 'Bea',
                lastName: 'One',
                email: 'ba1@test.com',
                roles: [{ role: { name: 'BA' } }],
              },
            },
          ],
        },
      ],
    };
    const serialized = serializeUser(user, { affiliations: 'details' });

    expect(serialized).toMatchObject({
      affiliationCounts: {
        total: 4,
        pms: 2,
        bas: 1,
        lcis: 1,
      },
      affiliations: {
        supervisedPms: [
          expect.objectContaining({
            id: 'pm-1',
            email: 'pm1@test.com',
            assignedUsers: expect.arrayContaining([
              expect.objectContaining({ id: 'ba-1', roles: ['BA'] }),
              expect.objectContaining({ id: 'lci-1', roles: ['LCI'] }),
            ]),
          }),
          expect.objectContaining({
            id: 'pm-2',
            email: 'pm2@test.com',
            assignedUsers: [expect.objectContaining({ id: 'ba-1', roles: ['BA'] })],
          }),
        ],
      },
    });
  });
});
