import request from 'supertest';
import { createApp } from '../../app';
import { RoleNames } from '../../common/constants/app.constants';
import { prisma } from '../../database/prisma';
import { RoleRepository } from '../roles/role.repository';
import { createTestUser, getAuthToken } from '../../../tests/helpers/auth.helper';

const app = createApp();

describe('Permission routes', () => {
  it('creates a permission and assigns it to selected roles', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);
    const adminRole = await RoleRepository.findByName(RoleNames.ADMIN);
    const pmRole = await RoleRepository.create({ name: RoleNames.PM, permissions: [] });
    const supervisorRole = await RoleRepository.create({
      name: RoleNames.SUPERVISOR,
      permissions: [],
    });

    const response = await request(app)
      .post('/api/v1/permissions')
      .set('Authorization', `Bearer ${getAuthToken(admin.id)}`)
      .send({
        action: 'integrations.read',
        description: 'Read integrations',
        module: 'integrations',
        roleIds: [pmRole.id, supervisorRole.id, pmRole.id],
      })
      .expect(201);

    const mappings = await prisma.rolePermission.findMany({
      where: { permissionId: response.body.data.id },
      orderBy: { roleId: 'asc' },
    });

    expect(response.body.data.action).toBe('integrations.read');
    expect(mappings.map((mapping) => mapping.roleId).sort()).toEqual(
      [adminRole?.id, pmRole.id, supervisorRole.id].sort(),
    );
  });

  it('assigns new permissions to the admin role when no roles are selected', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);
    const adminRole = await RoleRepository.findByName(RoleNames.ADMIN);

    const response = await request(app)
      .post('/api/v1/permissions')
      .set('Authorization', `Bearer ${getAuthToken(admin.id)}`)
      .send({
        action: 'reports.manage',
        description: 'Manage reports',
        module: 'reports',
      })
      .expect(201);

    const mappings = await prisma.rolePermission.findMany({
      where: { permissionId: response.body.data.id },
    });

    expect(mappings.map((mapping) => mapping.roleId)).toEqual([adminRole?.id]);
  });

  it('rejects permission creation when any selected role does not exist', async () => {
    const admin = await createTestUser(RoleNames.ADMIN);

    await request(app)
      .post('/api/v1/permissions')
      .set('Authorization', `Bearer ${getAuthToken(admin.id)}`)
      .send({
        action: 'integrations.export',
        description: 'Export integrations',
        module: 'integrations',
        roleIds: ['11111111-1111-4111-8111-111111111111'],
      })
      .expect(404);

    await expect(
      prisma.permission.findUnique({ where: { action: 'integrations.export' } }),
    ).resolves.toBe(null);
  });
});
