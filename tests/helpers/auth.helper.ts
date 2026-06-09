import { RoleName, RoleNames } from '../../src/common/constants/app.constants';
import { TokenUtil } from '../../src/common/utils/app.utils';
import { PermissionRepository } from '../../src/modules/permissions/permission.repository';
import { RoleRepository } from '../../src/modules/roles/role.repository';
import { UserRepository } from '../../src/modules/users/user.repository';

export async function createTestUser(role: RoleName = RoleNames.ADMIN) {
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
    'assessment.create',
    'assessment.read',
    'assessment.update',
    'assessment.delete',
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
    'assessmentAttempt.review',
    'assessmentAttempt.aggregate',
    'assessmentAttempt.progress',
  ];
  const permissions = await PermissionRepository.createMany(
    actions.map((action) => ({ action, module: action.split('.')[0], description: action })),
  );
  const roleDoc = await RoleRepository.create({
    name: role,
    permissions: permissions.map((permission) => permission.id),
    isSystem: false,
  });
  return UserRepository.create({
    firstName: 'Test',
    lastName: 'User',
    email: role.toLowerCase() + '@test.com',
    password: 'Password1!',
    status: 'active',
    roles: [roleDoc.id],
  });
}

export function getAuthToken(userId: string, role = 'ADMIN'): string {
  return TokenUtil.generateAccessToken(userId, role);
}
