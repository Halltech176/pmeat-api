import request from 'supertest';
import { createApp } from '../../app';
import { RoleNames } from '../../common/constants/app.constants';
import { PermissionRepository } from '../permissions/permission.repository';
import { RoleRepository } from './role.repository';
import { UserRepository } from '../users/user.repository';
import { getAuthToken } from '../../../tests/helpers/auth.helper';

const app = createApp();

describe('Role routes', () => {
  async function createLimitedSupervisor() {
    const permissions = await PermissionRepository.createMany([
      { action: 'users.read', module: 'users', description: 'Read users' },
    ]);
    const supervisorRole = await RoleRepository.create({
      name: RoleNames.SUPERVISOR,
      permissions: permissions.map((permission) => permission.id),
      isSystem: false,
    });

    return UserRepository.create({
      firstName: 'Limited',
      lastName: 'Supervisor',
      email: `limited-supervisor-${Date.now()}@test.com`,
      password: 'Password1!',
      status: 'active',
      roles: [supervisorRole.id],
    });
  }

  it('allows authenticated supervisors to fetch the roles list', async () => {
    const supervisor = await createLimitedSupervisor();

    await request(app)
      .get('/api/v1/roles')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.message).toBe('Roles retrieved successfully.');
        expect(Array.isArray(res.body.data)).toBe(true);
      });
  });

  it('still restricts role creation to users with roles.manage', async () => {
    const supervisor = await createLimitedSupervisor();
    const rolesBefore = await RoleRepository.findAll();

    await request(app)
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${getAuthToken(supervisor.id, RoleNames.SUPERVISOR)}`)
      .send({
        name: RoleNames.BA,
      })
      .expect(403);

    const rolesAfter = await RoleRepository.findAll();
    expect(rolesAfter).toHaveLength(rolesBefore.length);
  });
});
