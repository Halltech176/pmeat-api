import { RoleName, RoleNames } from '../../src/common/constants/app.constants';
import { TokenUtil } from '../../src/common/utils/app.utils';
import { PermissionRepository } from '../../src/modules/permissions/permission.repository';
import { RoleRepository } from '../../src/modules/roles/role.repository';
import { UserRepository } from '../../src/modules/users/user.repository';
import { prisma } from '../../src/database/prisma';

let sequence = 0;

export async function createTestUser(role: RoleName = RoleNames.ADMIN) {
  sequence += 1;
  const suffix = `${Date.now()}-${sequence}-${Math.random().toString(36).slice(2, 8)}`;

  // Create a region for the user with a unique code
  const region = await prisma.region.create({
    data: { name: `Test Region ${suffix}`, code: `TR-${suffix}`, isDefault: true },
  });

  const actions = [
    'users.create',
    'users.read',
    'users.update',
    'users.delete',
    'users.onboard',
    'users.assignSupervisor',
    'users.assignPm',
    'roles.manage',
    'permissions.manage',
    'audit.read',
    'regions.manage',
    'notifications.read',
    'notifications.update',
    'assessmentTemplate.create',
    'assessmentTemplate.read',
    'assessmentTemplate.update',
    'assessmentTemplate.delete',
    'assessmentTemplate.activate',
    'assessmentTemplate.deactivate',
    'assessmentTemplate.clone',
    'assessmentCycle.create',
    'assessmentCycle.read',
    'assessmentCycle.update',
    'assessmentCycle.delete',
    'assessmentCycle.publish',
    'assessmentCycle.cancel',
    'assessmentCycle.complete',
    'assessmentAttempt.create',
    'assessmentAttempt.read',
    'assessmentAttempt.update',
    'assessmentAttempt.submit',
    'assessmentAttempt.aggregate',
    'assessmentAttempt.progress',
    'reports.read',
    'reports.generate',
    'reports.export',
    'commentary.read',
    'commentary.update',
    'risks.acknowledge',
    'workspaces.read',
    'analytics.read',
    'learningResources.read',
    'learningResources.manage',
  ];
  const permissions = await PermissionRepository.createMany(
    actions.map((action) => ({ action, module: action.split('.')[0], description: action })),
  );
  const existingRole = await RoleRepository.findByName(role);
  const roleDoc =
    existingRole ??
    (await RoleRepository.create({
      name: role,
      permissions: permissions.map((permission) => permission.id),
      isSystem: false,
    }));
  return UserRepository.create({
    firstName: 'Test',
    lastName: 'User',
    email: `${role.toLowerCase()}-${suffix}@test.com`,
    password: 'Password1!',
    status: 'active',
    regionId: region.id,
    roles: [roleDoc.id],
  });
}

export function getAuthToken(userId: string, role = 'ADMIN'): string {
  return TokenUtil.generateAccessToken(userId, role);
}
