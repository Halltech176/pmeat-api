import request from 'supertest';
import { createApp } from '../../app';
import { RoleNames } from '../../common/constants/app.constants';
import { prisma } from '../../database/prisma';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { JobEvents } from '../../jobs/job.types';
import { PermissionRepository } from '../permissions/permission.repository';
import { RoleRepository } from '../roles/role.repository';
import { UserRepository } from './user.repository';
import { createTestUser, getAuthToken } from '../../../tests/helpers/auth.helper';
import { seedTestRegion } from '../../../tests/helpers/db.helper';

const app = createApp();

describe('User routes supervisor assignment', () => {
  it('returns the authenticated user profile with region and access context', async () => {
    const region = await seedTestRegion();
    const user = await createTestUser(RoleNames.PM);
    await prisma.user.update({
      where: { id: user.id },
      data: { regionId: region.id },
    });

    await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${getAuthToken(user.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toMatchObject({
          id: user.id,
          regionId: region.id,
          region: expect.objectContaining({ id: region.id, code: 'AFRICA' }),
          roles: [RoleNames.PM],
        });
        expect(res.body.data).not.toHaveProperty('permissions');
        expect(res.body.data).not.toHaveProperty('assignedUsers');
        expect(res.body.data).not.toHaveProperty('assignedPms');
        expect(res.body.data).not.toHaveProperty('password');
        expect(res.body.data).not.toHaveProperty('inviteToken');
        expect(res.body.data).not.toHaveProperty('resetPasswordToken');
      });
  });

  it('accepts lowercase role filters and rejects unknown roles with a structured error', async () => {
    const permissions = await PermissionRepository.createMany([
      { action: 'users.read', module: 'users', description: 'Read users' },
    ]);
    const usersRead = permissions.find((permission) => permission.action === 'users.read');
    const adminRole = await RoleRepository.create({
      name: RoleNames.ADMIN,
      permissions: usersRead ? [usersRead.id] : [],
    });
    const supervisorRole = await RoleRepository.create({
      name: RoleNames.SUPERVISOR,
      permissions: [],
    });
    const admin = await UserRepository.create({
      firstName: 'Admin',
      lastName: 'Reader',
      email: 'admin-reader@test.com',
      status: 'active',
      roles: [adminRole.id],
    });
    const supervisor = await UserRepository.create({
      firstName: 'Supervisor',
      lastName: 'Reader',
      email: 'supervisor-reader@test.com',
      status: 'active',
      roles: [supervisorRole.id],
    });

    await request(app)
      .get('/api/v1/users?role=supervisor')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toEqual([
          expect.objectContaining({ id: supervisor.id, roles: [RoleNames.SUPERVISOR] }),
        ]);
      });

    await request(app)
      .get('/api/v1/users?roles.name=supervisor')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toEqual([
          expect.objectContaining({ id: supervisor.id, roles: [RoleNames.SUPERVISOR] }),
        ]);
      });

    await request(app)
      .get('/api/v1/users?roles.name=unknown-role')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(400)
      .expect((res) => {
        expect(res.body.error).toMatchObject({
          code: 'VALIDATION_ERROR',
          message: 'Validation failed',
        });
        expect(res.body.error.details).toEqual(
          expect.arrayContaining([expect.objectContaining({ field: 'roles.name' })]),
        );
        expect(JSON.stringify(res.body)).not.toContain('prisma.user.findMany');
      });
  });

  it('lets admins assign supervisors and scopes supervisor user lists', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);
    const supervisor = await createTestUser(RoleNames.SUPERVISOR);
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const lciRole = await RoleRepository.create({ name: RoleNames.LCI, permissions: [] });
    const pm = await UserRepository.create({
      firstName: 'Pat',
      lastName: 'Pm',
      email: 'pm-route@test.com',
      status: 'active',
      roles: [pmRole.id],
    });
    await UserRepository.create({
      firstName: 'Una',
      lastName: 'Assigned',
      email: 'unassigned-route@test.com',
      status: 'active',
      roles: [lciRole.id],
    });

    await request(app)
      .patch(`/api/v1/users/${pm.id}/supervisor`)
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .send({ supervisorId: supervisor.id })
      .expect(200)
      .expect((res) => {
        expect(res.body.data.email).toBe('pm-route@test.com');
        expect(res.body.data).toMatchObject({
          supervisorId: supervisor.id,
          supervisor: expect.objectContaining({
            id: supervisor.id,
            roles: [RoleNames.SUPERVISOR],
          }),
        });
      });

    await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        const users = res.body.data as Array<{ email: string }>;
        expect(users.map((user) => user.email)).toEqual(['pm-route@test.com']);
      });
  });

  it('returns onboarded users for supervisors, stakeholders for PMs, and PMs for BA users', async () => {
    const usersRead = await PermissionRepository.create({
      action: 'users.read',
      module: 'users',
      description: 'Read users',
    });
    const adminRole = await RoleRepository.create({
      name: RoleNames.ADMIN,
      permissions: [usersRead.id],
    });
    const supervisorRole = await RoleRepository.create({
      name: RoleNames.SUPERVISOR,
      permissions: [usersRead.id],
    });
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [usersRead.id] });
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [usersRead.id] });
    const lciRole = await RoleRepository.create({
      name: RoleNames.LCI,
      permissions: [usersRead.id],
    });
    const admin = await UserRepository.create({
      firstName: 'Admin',
      lastName: 'Scoped',
      email: 'scoped-admin@test.com',
      status: 'active',
      roles: [adminRole.id],
    });
    const supervisor = await UserRepository.create({
      firstName: 'Supervisor',
      lastName: 'Scoped',
      email: 'scoped-supervisor@test.com',
      status: 'active',
      roles: [supervisorRole.id],
    });
    const pm = await UserRepository.create({
      firstName: 'Pat',
      lastName: 'Manager',
      email: 'scoped-pm@test.com',
      status: 'active',
      roles: [pmRole.id],
    });
    const ba = await UserRepository.create({
      firstName: 'Bea',
      lastName: 'Analyst',
      email: 'scoped-ba@test.com',
      status: 'active',
      roles: [baRole.id],
    });

    await prisma.user.update({
      where: { id: pm.id },
      data: { supervisorId: supervisor.id },
    });
    await prisma.user.update({
      where: { id: ba.id },
      data: { onboardedById: supervisor.id, onboardedByRole: RoleNames.SUPERVISOR },
    });

    const lci = await UserRepository.create({
      firstName: 'Portia',
      lastName: 'Stakeholder',
      email: 'pm-portfolio-lci@test.com',
      status: 'active',
      roles: [lciRole.id],
      onboardedBy: pm.id,
      onboardedByRole: RoleNames.PM,
    });
    await UserRepository.createPmAssignment(pm.id, ba.id, supervisor.id);
    await UserRepository.createPmAssignment(pm.id, lci.id, pm.id);

    await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        const users = res.body.data as Array<{ email: string }>;
        expect(users.map((user) => user.email).sort()).toEqual(
          ['scoped-pm@test.com', 'scoped-ba@test.com'].sort(),
        );
      });

    await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        const users = res.body.data as Array<Record<string, unknown>>;
        expect(users.map((user) => user.email).sort()).toEqual(
          ['scoped-ba@test.com', 'pm-portfolio-lci@test.com'].sort(),
        );
        const baRow = users.find((user) => user.email === 'scoped-ba@test.com');
        const lciRow = users.find((user) => user.email === 'pm-portfolio-lci@test.com');
        expect(baRow).toMatchObject({
          affiliations: {
            assignedPms: [
              expect.objectContaining({
                id: pm.id,
                roles: [RoleNames.PM],
                supervisor: expect.objectContaining({
                  id: supervisor.id,
                  roles: [RoleNames.SUPERVISOR],
                }),
                assignedUsers: expect.arrayContaining([
                  expect.objectContaining({ id: ba.id, roles: [RoleNames.BA] }),
                  expect.objectContaining({ id: lci.id, roles: [RoleNames.LCI] }),
                ]),
              }),
            ],
          },
        });
        expect(lciRow).toMatchObject({
          affiliations: {
            assignedPms: [
              expect.objectContaining({
                id: pm.id,
                roles: [RoleNames.PM],
                supervisor: expect.objectContaining({
                  id: supervisor.id,
                  roles: [RoleNames.SUPERVISOR],
                }),
                assignedUsers: expect.arrayContaining([
                  expect.objectContaining({ id: ba.id, roles: [RoleNames.BA] }),
                  expect.objectContaining({ id: lci.id, roles: [RoleNames.LCI] }),
                ]),
              }),
            ],
          },
        });
      });

    await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${getAuthToken(ba.id, RoleNames.BA)}`)
      .expect(200)
      .expect((res) => {
        const users = res.body.data as Array<Record<string, unknown>>;
        expect(users).toHaveLength(1);
        expect(users[0]).toEqual(
          expect.objectContaining({
            email: 'scoped-pm@test.com',
            roles: [RoleNames.PM],
            supervisor: expect.objectContaining({
              id: supervisor.id,
              roles: [RoleNames.SUPERVISOR],
            }),
            affiliations: {
              assignedUsers: expect.arrayContaining([
                expect.objectContaining({ email: 'scoped-ba@test.com', roles: [RoleNames.BA] }),
                expect.objectContaining({
                  email: 'pm-portfolio-lci@test.com',
                  roles: [RoleNames.LCI],
                }),
              ]),
              assignedPms: [],
              supervisedPms: [],
            },
          }),
        );
      });

    await request(app)
      .get('/api/v1/users/scoped')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200);
  });

  it('lists supervisor stakeholders through the dedicated endpoint, including unassigned onboarded users', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);
    const supervisor = await createTestUser(RoleNames.SUPERVISOR);
    const otherSupervisor = await createTestUser(RoleNames.SUPERVISOR);
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const lciRole = await RoleRepository.create({ name: RoleNames.LCI, permissions: [] });
    const pm = await UserRepository.create({
      firstName: 'Scoped',
      lastName: 'Pm',
      email: 'scoped-stakeholder-pm@test.com',
      status: 'active',
      roles: [pmRole.id],
      supervisorId: supervisor.id,
    });
    const otherPm = await UserRepository.create({
      firstName: 'Other',
      lastName: 'Pm',
      email: 'other-stakeholder-pm@test.com',
      status: 'active',
      roles: [pmRole.id],
      supervisorId: otherSupervisor.id,
    });
    const onboardedBa = await UserRepository.create({
      firstName: 'Unassigned',
      lastName: 'Ba',
      email: 'unassigned-supervisor-ba@test.com',
      status: 'pending',
      roles: [baRole.id],
      onboardedBy: supervisor.id,
      onboardedByRole: RoleNames.SUPERVISOR,
    });
    const assignedLci = await UserRepository.create({
      firstName: 'Assigned',
      lastName: 'Lci',
      email: 'assigned-supervisor-lci@test.com',
      status: 'active',
      roles: [lciRole.id],
    });
    const externalBa = await UserRepository.create({
      firstName: 'External',
      lastName: 'Ba',
      email: 'external-supervisor-ba@test.com',
      status: 'active',
      roles: [baRole.id],
      onboardedBy: otherSupervisor.id,
      onboardedByRole: RoleNames.SUPERVISOR,
    });

    await UserRepository.createPmAssignment(pm.id, assignedLci.id, supervisor.id);
    await UserRepository.createPmAssignment(otherPm.id, externalBa.id, otherSupervisor.id);

    await request(app)
      .get('/api/v1/users/stakeholders')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        const users = res.body.data as Array<Record<string, unknown>>;
        expect(users.map((user) => user.email)).toEqual([
          'assigned-supervisor-lci@test.com',
          'unassigned-supervisor-ba@test.com',
        ]);

        const unassignedRow = users.find(
          (user) => user.email === 'unassigned-supervisor-ba@test.com',
        );
        const assignedRow = users.find((user) => user.email === 'assigned-supervisor-lci@test.com');

        expect(unassignedRow).toMatchObject({
          roles: [RoleNames.BA],
          affiliationCounts: { total: 0, pms: 0 },
        });
        expect(assignedRow).toMatchObject({
          roles: [RoleNames.LCI],
          affiliationCounts: { total: 1, pms: 1 },
        });
      });

    await request(app)
      .get('/api/v1/users/stakeholders?assigned=false')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        const users = res.body.data as Array<{ email: string }>;
        expect(users.map((user) => user.email)).toEqual(['unassigned-supervisor-ba@test.com']);
      });

    await request(app)
      .get('/api/v1/users/stakeholders?assigned=true&role=lci&pmId=' + pm.id)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        const users = res.body.data as Array<{ email: string }>;
        expect(users.map((user) => user.email)).toEqual(['assigned-supervisor-lci@test.com']);
      });

    await request(app)
      .get('/api/v1/users/stakeholders?pmId=' + otherPm.id)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data).toEqual([]);
      });

    await request(app)
      .get('/api/v1/users/stakeholders')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => {
        const users = res.body.data as Array<{ email: string }>;
        expect(users).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ email: onboardedBa.email }),
            expect.objectContaining({ email: assignedLci.email }),
            expect.objectContaining({ email: externalBa.email }),
          ]),
        );
      });
  });

  it('lets supervisors and admins manage BA and LCI assignments to PMs', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);
    const supervisor = await createTestUser(RoleNames.SUPERVISOR);
    const supervisorRole = await RoleRepository.findByName(RoleNames.SUPERVISOR);
    const usersRead = await PermissionRepository.findByAction('users.read');
    const pmRole = await RoleRepository.create({
      name: RoleNames.PM,
      permissions: usersRead ? [usersRead.id] : [],
    });
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const lciRole = await RoleRepository.create({ name: RoleNames.LCI, permissions: [] });
    const otherSupervisor = await UserRepository.create({
      firstName: 'Other',
      lastName: 'Supervisor',
      email: 'other-route-supervisor@test.com',
      status: 'active',
      roles: supervisorRole ? [supervisorRole.id] : [],
    });
    const pm = await UserRepository.create({
      firstName: 'Pam',
      lastName: 'Manager',
      email: 'assignment-route-pm@test.com',
      status: 'active',
      roles: [pmRole.id],
      supervisorId: supervisor.id,
    });
    const otherPm = await UserRepository.create({
      firstName: 'Other',
      lastName: 'Manager',
      email: 'assignment-route-other-pm@test.com',
      status: 'active',
      roles: [pmRole.id],
      supervisorId: otherSupervisor.id,
    });
    const ba = await UserRepository.create({
      firstName: 'Bea',
      lastName: 'Associate',
      email: 'assignment-route-ba@test.com',
      status: 'active',
      roles: [baRole.id],
    });
    const lci = await UserRepository.create({
      firstName: 'Lee',
      lastName: 'Initiative',
      email: 'assignment-route-lci@test.com',
      status: 'active',
      roles: [lciRole.id],
    });

    await request(app)
      .post('/api/v1/users/pm-assignments')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .send({ pmId: pm.id, assigneeId: ba.id })
      .expect(201)
      .expect((res) => {
        expect(res.body.data.pm).toMatchObject({ id: pm.id, roles: [RoleNames.PM] });
        expect(res.body.data.assignee).toMatchObject({ id: ba.id, roles: [RoleNames.BA] });
      });

    await request(app)
      .post('/api/v1/users/pm-assignments')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .send({ pmId: pm.id, assigneeId: lci.id })
      .expect(201);

    await request(app)
      .post('/api/v1/users/pm-assignments')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .send({ pmId: otherPm.id, assigneeId: ba.id })
      .expect(403);

    await request(app)
      .get(`/api/v1/users/${pm.id}/assigned-users`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        const users = res.body.data as Array<{ email: string }>;
        expect(users.map((user) => user.email).sort()).toEqual([
          'assignment-route-ba@test.com',
          'assignment-route-lci@test.com',
        ]);
      });

    await request(app)
      .get(`/api/v1/users/${ba.id}/assigned-pms`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        const users = res.body.data as Array<{ email: string }>;
        expect(users.map((user) => user.email)).toEqual(['assignment-route-pm@test.com']);
      });

    await request(app)
      .delete('/api/v1/users/pm-assignments')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .send({ pmId: pm.id, assigneeId: ba.id })
      .expect(200);

    await request(app)
      .get(`/api/v1/users/${pm.id}/assigned-users`)
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        const users = res.body.data as Array<{ email: string }>;
        expect(users.map((user) => user.email)).toEqual(['assignment-route-lci@test.com']);
      });
  });

  it('includes detailed affiliations in the users list response', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);
    const supervisor = await createTestUser(RoleNames.SUPERVISOR);
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const lciRole = await RoleRepository.create({ name: RoleNames.LCI, permissions: [] });
    const pm = await UserRepository.create({
      firstName: 'Paula',
      lastName: 'Manager',
      email: 'list-affiliation-pm@test.com',
      status: 'active',
      roles: [pmRole.id],
      supervisorId: supervisor.id,
    });
    const ba = await UserRepository.create({
      firstName: 'Bola',
      lastName: 'Analyst',
      email: 'list-affiliation-ba@test.com',
      status: 'active',
      organizationName: 'Northwind Foods',
      roles: [baRole.id],
    });
    const lci = await UserRepository.create({
      firstName: 'Lina',
      lastName: 'Contributor',
      email: 'list-affiliation-lci@test.com',
      status: 'active',
      roles: [lciRole.id],
    });
    await UserRepository.createPmAssignment(pm.id, ba.id, admin.id);
    await UserRepository.createPmAssignment(pm.id, lci.id, admin.id);

    await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => {
        const users = res.body.data as Array<Record<string, unknown>>;
        const pmRow = users.find((user) => user.email === 'list-affiliation-pm@test.com');
        const baRow = users.find((user) => user.email === 'list-affiliation-ba@test.com');

        expect(pmRow).toMatchObject({
          email: 'list-affiliation-pm@test.com',
          supervisor: expect.objectContaining({
            id: supervisor.id,
            roles: [RoleNames.SUPERVISOR],
          }),
          affiliationCounts: {
            total: 2,
            bas: 1,
            lcis: 1,
          },
          affiliations: {
            assignedUsers: expect.arrayContaining([
              expect.objectContaining({
                id: ba.id,
                email: 'list-affiliation-ba@test.com',
                organizationName: 'Northwind Foods',
                roles: [RoleNames.BA],
              }),
              expect.objectContaining({
                id: lci.id,
                email: 'list-affiliation-lci@test.com',
                roles: [RoleNames.LCI],
              }),
            ]),
            assignedPms: [],
            supervisedPms: [],
          },
        });
        expect(baRow).toMatchObject({
          email: 'list-affiliation-ba@test.com',
          affiliationCounts: {
            total: 1,
            pms: 1,
          },
          affiliations: {
            assignedUsers: [],
            assignedPms: [
              expect.objectContaining({
                id: pm.id,
                roles: [RoleNames.PM],
                supervisor: expect.objectContaining({
                  id: supervisor.id,
                  roles: [RoleNames.SUPERVISOR],
                }),
                assignedUsers: expect.arrayContaining([
                  expect.objectContaining({ id: ba.id, roles: [RoleNames.BA] }),
                  expect.objectContaining({ id: lci.id, roles: [RoleNames.LCI] }),
                ]),
              }),
            ],
            supervisedPms: [],
          },
        });
        expect(users.find((user) => user.email === 'list-affiliation-lci@test.com')).toMatchObject({
          email: 'list-affiliation-lci@test.com',
          affiliationCounts: {
            total: 1,
            pms: 1,
          },
          affiliations: {
            assignedPms: [
              expect.objectContaining({
                id: pm.id,
                roles: [RoleNames.PM],
                supervisor: expect.objectContaining({
                  id: supervisor.id,
                  roles: [RoleNames.SUPERVISOR],
                }),
                assignedUsers: expect.arrayContaining([
                  expect.objectContaining({ id: ba.id, roles: [RoleNames.BA] }),
                  expect.objectContaining({ id: lci.id, roles: [RoleNames.LCI] }),
                ]),
              }),
            ],
          },
        });
      });
  });

  it('returns filtered affiliations for every supported target role and scopes supervisors', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);
    const supervisor = await createTestUser(RoleNames.SUPERVISOR);
    const supervisorRole = await RoleRepository.findByName(RoleNames.SUPERVISOR);
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const lciRole = await RoleRepository.create({ name: RoleNames.LCI, permissions: [] });
    const otherSupervisor = await UserRepository.create({
      firstName: 'Other',
      lastName: 'Supervisor',
      email: 'affiliation-other-supervisor@test.com',
      status: 'active',
      roles: [supervisorRole!.id],
    });
    const pmOne = await UserRepository.create({
      firstName: 'Alpha',
      lastName: 'PM',
      email: 'affiliation-pm-one@test.com',
      status: 'active',
      roles: [pmRole.id],
      supervisorId: supervisor.id,
    });
    const pmTwo = await UserRepository.create({
      firstName: 'Beta',
      lastName: 'PM',
      email: 'affiliation-pm-two@test.com',
      status: 'active',
      roles: [pmRole.id],
      supervisorId: supervisor.id,
    });
    const otherPm = await UserRepository.create({
      firstName: 'Outside',
      lastName: 'PM',
      email: 'affiliation-other-pm@test.com',
      status: 'active',
      roles: [pmRole.id],
      supervisorId: otherSupervisor.id,
    });
    const ba = await UserRepository.create({
      firstName: 'Shared',
      lastName: 'BA',
      email: 'affiliation-ba@test.com',
      status: 'active',
      roles: [baRole.id],
    });
    const lciOne = await UserRepository.create({
      firstName: 'First',
      lastName: 'LCI',
      email: 'affiliation-lci-one@test.com',
      status: 'active',
      roles: [lciRole.id],
    });
    const lciTwo = await UserRepository.create({
      firstName: 'Second',
      lastName: 'LCI',
      email: 'affiliation-lci-two@test.com',
      status: 'inactive',
      roles: [lciRole.id],
    });
    const outsideLci = await UserRepository.create({
      firstName: 'Outside',
      lastName: 'LCI',
      email: 'affiliation-outside-lci@test.com',
      status: 'active',
      roles: [lciRole.id],
    });

    await UserRepository.createPmAssignment(pmOne.id, ba.id, admin.id);
    await UserRepository.createPmAssignment(pmTwo.id, ba.id, admin.id);
    await UserRepository.createPmAssignment(otherPm.id, ba.id, admin.id);
    await UserRepository.createPmAssignment(pmOne.id, lciOne.id, admin.id);
    await UserRepository.createPmAssignment(pmTwo.id, lciTwo.id, admin.id);
    await UserRepository.createPmAssignment(otherPm.id, outsideLci.id, admin.id);

    await request(app)
      .get(`/api/v1/users/${supervisor.id}/affiliations?role=ba`)
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.subject.id).toBe(supervisor.id);
        expect(res.body.data.summary).toEqual({
          total: 5,
          supervisors: 0,
          pms: 2,
          bas: 1,
          lcis: 2,
        });
        expect(res.body.data.affiliations).toEqual([
          expect.objectContaining({
            id: ba.id,
            roles: [RoleNames.BA],
            relationship: {
              userId: ba.id,
              type: 'PM_STAKEHOLDER',
              viaPmIds: expect.arrayContaining([pmOne.id, pmTwo.id]),
            },
          }),
        ]);
        expect(res.body.meta).toMatchObject({ total: 1, page: 1, limit: 20 });
      });

    await request(app)
      .get(`/api/v1/users/${pmOne.id}/affiliations?status=active&sortBy=firstName&sortOrder=asc`)
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => {
        const affiliations = res.body.data.affiliations as Array<{ id: string }>;
        expect(affiliations.map((user) => user.id)).toEqual([lciOne.id, ba.id]);
      });

    await request(app)
      .get(`/api/v1/users/${lciOne.id}/affiliations`)
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.affiliations).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ id: pmOne.id, roles: [RoleNames.PM] }),
            expect.objectContaining({
              id: ba.id,
              roles: [RoleNames.BA],
              relationship: expect.objectContaining({ type: 'SHARED_PM' }),
            }),
          ]),
        );
      });

    await request(app)
      .get(`/api/v1/users/${ba.id}/affiliations`)
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .expect(200)
      .expect((res) => {
        const affiliations = res.body.data.affiliations as Array<{ id: string }>;
        const ids = affiliations.map((user) => user.id);
        expect(ids).toEqual(
          expect.arrayContaining([
            pmOne.id,
            pmTwo.id,
            otherPm.id,
            lciOne.id,
            lciTwo.id,
            outsideLci.id,
          ]),
        );
      });

    await request(app)
      .get(`/api/v1/users/${ba.id}/affiliations`)
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        const affiliations = res.body.data.affiliations as Array<{ id: string }>;
        const ids = affiliations.map((user) => user.id);
        expect(ids).toEqual(expect.arrayContaining([pmOne.id, pmTwo.id, lciOne.id, lciTwo.id]));
        expect(ids).not.toEqual(expect.arrayContaining([otherPm.id, outsideLci.id]));
      });

    await request(app)
      .get(`/api/v1/users/${supervisor.id}/affiliations`)
      .set('Authorization', `Bearer ${getAuthToken(otherSupervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(403);
  });
});

describe('User routes onboarding', () => {
  it('allows BA onboarding without an explicit region', async () => {
    await seedTestRegion();
    const admin = await createTestUser(RoleNames.ADMIN);
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });

    await request(app)
      .post('/api/v1/users/onboard')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .send({
        firstName: 'Missing',
        lastName: 'Region',
        email: 'missing-region@test.com',
        roleId: baRole.id,
      })
      .expect(201)
      .expect((res) => {
        expect(res.body.data).toMatchObject({
          email: 'missing-region@test.com',
          roles: [RoleNames.BA],
          regionId: null,
        });
      });
  });

  it('onboards a single user object', async () => {
    const region = await seedTestRegion();
    const admin = await createTestUser(RoleNames.ADMIN);
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });

    await request(app)
      .post('/api/v1/users/onboard')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .send({
        firstName: 'Single',
        lastName: 'Invitee',
        email: 'single-invitee@test.com',
        regionId: region.id,
        roleId: baRole.id,
      })
      .expect(201)
      .expect((res) => {
        expect(res.body.data).toMatchObject({
          email: 'single-invitee@test.com',
          status: 'pending',
          regionId: region.id,
          region: expect.objectContaining({ id: region.id, code: 'AFRICA' }),
        });
        expect(res.body.data).not.toBeInstanceOf(Array);
        expect(res.body).not.toHaveProperty('meta');
      });
  });

  it('accepts legacy roleIds payloads during onboarding', async () => {
    const region = await seedTestRegion();
    const admin = await createTestUser(RoleNames.ADMIN);
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });

    await request(app)
      .post('/api/v1/users/onboard')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .send({
        firstName: 'Legacy',
        lastName: 'Invitee',
        email: 'legacy-roleids@test.com',
        regionId: region.id,
        roleIds: [baRole.id],
      })
      .expect(201)
      .expect((res) => {
        expect(res.body.data).toMatchObject({
          email: 'legacy-roleids@test.com',
          status: 'pending',
          roles: [RoleNames.BA],
        });
      });
  });

  it('requires one or more BA assignments when onboarding an LCI', async () => {
    const region = await seedTestRegion();
    const admin = await createTestUser(RoleNames.ADMIN);
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const lciRole = await RoleRepository.create({ name: RoleNames.LCI, permissions: [] });
    const bas = await Promise.all(
      ['One', 'Two'].map((suffix) =>
        UserRepository.create({
          firstName: `BA ${suffix}`,
          lastName: 'Associate',
          email: `lci-onboarding-ba-${suffix.toLowerCase()}@test.com`,
          status: 'active',
          regionId: region.id,
          roles: [baRole.id],
        }),
      ),
    );
    const authorization = `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`;
    const payload = {
      email: 'lci-with-bas@test.com',
      organizationName: 'LCI With BAs',
      regionId: region.id,
      roleId: lciRole.id,
    };

    await request(app)
      .post('/api/v1/users/onboard')
      .set('Authorization', authorization)
      .send(payload)
      .expect(400)
      .expect((res) => {
        expect(res.body.error.message).toBe('At least one BA is required when onboarding an LCI');
      });

    const response = await request(app)
      .post('/api/v1/users/onboard')
      .set('Authorization', authorization)
      .send({ ...payload, baIds: bas.map((ba) => ba.id) })
      .expect(201);

    const assignments = await prisma.lciBaAssignment.findMany({
      where: { lciId: response.body.data.id },
      orderBy: { baId: 'asc' },
    });
    expect(assignments.map(({ baId }) => baId).sort()).toEqual(bas.map(({ id }) => id).sort());

    await request(app)
      .get(`/api/v1/users/${response.body.data.id}/affiliations`)
      .set('Authorization', authorization)
      .expect(200)
      .expect((res) => {
        const affiliations = res.body.data.affiliations as Array<{
          id: string;
          relationship: { type: string };
        }>;
        for (const ba of bas) {
          expect(affiliations).toContainEqual(
            expect.objectContaining({
              id: ba.id,
              relationship: expect.objectContaining({ type: 'LCI_BA' }),
            }),
          );
        }
      });
  });

  it('onboards multiple pending users with explicit regions and invite emails', async () => {
    const region = await seedTestRegion();
    const admin = await createTestUser(RoleNames.ADMIN);
    const supervisor = await createTestUser(RoleNames.SUPERVISOR);
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const lciRole = await RoleRepository.create({ name: RoleNames.LCI, permissions: [] });
    const lci = await UserRepository.create({
      firstName: 'Initial',
      lastName: 'Lci',
      email: 'bulk-initial-lci@test.com',
      status: 'active',
      roles: [lciRole.id],
      regionId: region.id,
    });
    BackgroundJobService.clearRecordedEvents();

    await request(app)
      .post('/api/v1/users/onboard')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .send([
        {
          firstName: 'Bulk',
          lastName: 'One',
          email: 'bulk-one@test.com',
          regionId: region.id,
          phoneNumber: '+2348011111111',
          roleId: pmRole.id,
          supervisorId: supervisor.id,
          lciIds: [lci.id],
          frontendUrl: 'https://bulk.example.com/accept-invite',
        },
        {
          firstName: 'Bulk',
          lastName: 'Two',
          email: 'bulk-two@test.com',
          regionId: region.id,
          roleId: baRole.id,
        },
      ])
      .expect(201)
      .expect((res) => {
        expect(res.body.meta.total).toBe(2);
        expect(res.body.data).toHaveLength(2);
        expect(res.body.data[0]).toMatchObject({
          regionId: region.id,
          region: expect.objectContaining({ id: region.id }),
        });
        const users = res.body.data as Array<{ email: string }>;
        expect(users.map((user) => user.email)).toEqual(['bulk-one@test.com', 'bulk-two@test.com']);
      });

    const users = await prisma.user.findMany({
      where: { email: { in: ['bulk-one@test.com', 'bulk-two@test.com'] } },
      orderBy: { email: 'asc' },
      include: { roles: true },
    });
    expect(users).toHaveLength(2);
    expect(users.every((user) => user.status === 'pending')).toBe(true);
    expect(users.every((user) => user.regionId === region.id)).toBe(true);
    expect(users.every((user) => Boolean(user.inviteToken))).toBe(true);

    const inviteEvents = BackgroundJobService.recordedEvents().filter(
      (event) => event.event === JobEvents.INVITE_SENT,
    );
    expect(inviteEvents.map((event) => event.sideEffects.email?.to).sort()).toEqual([
      'bulk-one@test.com',
      'bulk-two@test.com',
    ]);
    expect(
      inviteEvents.find((event) => event.sideEffects.email?.to === 'bulk-one@test.com'),
    ).toHaveProperty(
      'sideEffects.email.inviteUrl',
      expect.stringMatching(
        /^https:\/\/bulk\.example\.com\/accept-invite\?token=.+&email=bulk-one%40test\.com$/,
      ),
    );
  });

  it('rejects duplicate emails in the same onboarding payload before creating users', async () => {
    await seedTestRegion();
    const admin = await createTestUser(RoleNames.ADMIN);
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });

    await request(app)
      .post('/api/v1/users/onboard')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .send([
        {
          firstName: 'Bulk',
          lastName: 'One',
          email: 'duplicate@test.com',
          roleId: pmRole.id,
        },
        {
          firstName: 'Bulk',
          lastName: 'Two',
          email: 'DUPLICATE@test.com',
          roleId: pmRole.id,
        },
      ])
      .expect(400);

    await expect(
      prisma.user.count({ where: { email: { equals: 'duplicate@test.com' } } }),
    ).resolves.toBe(0);
  });

  it('rejects invalid role ids before creating users', async () => {
    await seedTestRegion();
    const admin = await createTestUser(RoleNames.ADMIN);

    await request(app)
      .post('/api/v1/users/onboard')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .send([
        {
          firstName: 'Bulk',
          lastName: 'One',
          email: 'invalid-role@test.com',
          roleId: '11111111-1111-4111-8111-111111111111',
        },
      ])
      .expect(400);

    await expect(
      prisma.user.count({ where: { email: { equals: 'invalid-role@test.com' } } }),
    ).resolves.toBe(0);
  });

  it('blocks onboarding additional admin users', async () => {
    const region = await seedTestRegion();
    const admin = await createTestUser(RoleNames.ADMIN);
    const adminRole = await prisma.role.upsert({
      where: { name: RoleNames.ADMIN },
      update: {},
      create: { name: RoleNames.ADMIN },
    });

    await request(app)
      .post('/api/v1/users/onboard')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .send({
        firstName: 'Second',
        lastName: 'Admin',
        email: 'second-admin@test.com',
        regionId: region.id,
        roleId: adminRole.id,
      })
      .expect(403)
      .expect((res) => {
        expect(res.body.error.message).toBe('You are not allowed to perform this action.');
      });
  });

  it('validates every user before creating any user in the batch', async () => {
    await seedTestRegion();
    const admin = await createTestUser(RoleNames.ADMIN);
    const baRole = await RoleRepository.create({ name: RoleNames.BA, permissions: [] });
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });

    await request(app)
      .post('/api/v1/users/onboard')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .send([
        {
          firstName: 'Valid',
          lastName: 'Invitee',
          email: 'preflight-valid@test.com',
          roleId: baRole.id,
        },
        {
          firstName: 'Invalid',
          lastName: 'Pm',
          email: 'preflight-invalid@test.com',
          roleId: pmRole.id,
        },
      ])
      .expect(400);

    await expect(
      prisma.user.count({
        where: {
          email: { in: ['preflight-valid@test.com', 'preflight-invalid@test.com'] },
        },
      }),
    ).resolves.toBe(0);
  });

  it('does not expose the removed bulk onboarding route', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);

    await request(app)
      .post('/api/v1/users/bulk-onboard')
      .set('Authorization', `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}`)
      .send([])
      .expect(404);
  });
});

describe('User routes admin self-protection', () => {
  it('blocks admins from updating, deactivating, deleting, or re-assigning their own account', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const authHeader = { Authorization: `Bearer ${getAuthToken(admin.id, RoleNames.ADMIN)}` };

    await request(app)
      .patch(`/api/v1/users/${admin.id}`)
      .set(authHeader)
      .send({ firstName: 'Changed' })
      .expect(403)
      .expect((res) => {
        expect(res.body.error.message).toBe('Admin users cannot update themselves.');
      });

    await request(app)
      .patch(`/api/v1/users/${admin.id}/suspend`)
      .set(authHeader)
      .expect(403)
      .expect((res) => {
        expect(res.body.error.message).toBe('Admin users cannot deactivate themselves.');
      });

    await request(app)
      .post(`/api/v1/users/${admin.id}/roles`)
      .set(authHeader)
      .send({ roleIds: [pmRole.id] })
      .expect(403)
      .expect((res) => {
        expect(res.body.error.message).toBe('Admin users cannot change roles for themselves.');
      });

    await request(app)
      .delete(`/api/v1/users/${admin.id}`)
      .set(authHeader)
      .expect(403)
      .expect((res) => {
        expect(res.body.error.message).toBe('Admin users cannot delete themselves.');
      });
  });
});
