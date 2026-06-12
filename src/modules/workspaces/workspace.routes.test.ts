import request from 'supertest';
import { createApp } from '../../app';
import { RoleNames } from '../../common/constants/app.constants';
import { RoleRepository } from '../roles/role.repository';
import { UserRepository } from '../users/user.repository';
import { createTestUser, getAuthToken } from '../../../tests/helpers/auth.helper';

const app = createApp();

describe('Workspace routes', () => {
  it('allows system PM users to access the workspace even when role permissions are stale', async () => {
    await createTestUser(RoleNames.ADMIN);
    const pmRole = await RoleRepository.create({
      name: RoleNames.PM,
      permissions: [],
      isSystem: true,
    });
    const pm = await UserRepository.create({
      firstName: 'Workspace',
      lastName: 'Pm',
      email: 'workspace-pm@test.com',
      status: 'active',
      roles: [pmRole.id],
    });

    await request(app)
      .get('/api/v1/workspaces/me')
      .set('Authorization', `Bearer ${getAuthToken(pm.id, RoleNames.PM)}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.data.role).toBe(RoleNames.PM);
        expect(Array.isArray(res.body.data.participation)).toBe(true);
      });
  });
});
