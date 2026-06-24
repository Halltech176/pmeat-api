import { z } from 'zod';
import { RoleName, RoleNames } from '../../common/constants/app.constants';
import { descriptionSchema } from '../../common/validation/common.schemas';
import { uuidSchema } from '../../common/middlewares/validate.middleware';

export const createRoleSchema = z.object({
  name: z.nativeEnum(RoleNames),
  description: descriptionSchema.optional(),
  permissions: z.array(uuidSchema).optional(),
});

export const updateRoleSchema = z.object({
  description: descriptionSchema.optional(),
});

export const rolePermissionsSchema = z.object({
  permissionIds: z.array(uuidSchema).min(1),
});

export interface IRole {
  id: string;
  name: RoleName;
  description?: string | null;
  permissions: unknown[];
  isSystem: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface RoleDefinition {
  name: RoleName;
  description: string;
  permissions: string[];
}

export const DefaultRoles: RoleDefinition[] = [
  {
    name: RoleNames.ADMIN,
    description: 'System administrator',
    permissions: [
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
      'notifications.read',
      'notifications.update',
      'regions.manage',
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
    ],
  },
  {
    name: RoleNames.SUPERVISOR,
    description: 'Regional supervisor',
    permissions: [
      'users.read',
      'users.update',
      'users.onboard',
      'users.assignPm',
      'audit.read',
      'notifications.read',
      'notifications.update',
      'assessmentTemplate.read',
      'assessmentCycle.read',
      'assessmentAttempt.read',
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
    ],
  },
  {
    name: RoleNames.PM,
    description: 'Partnership manager',
    permissions: [
      'users.read',
      'users.onboard',
      'notifications.read',
      'notifications.update',
      'assessmentTemplate.read',
      'assessmentCycle.read',
      'assessmentAttempt.create',
      'assessmentAttempt.read',
      'assessmentAttempt.update',
      'assessmentAttempt.submit',
      'assessmentAttempt.progress',
      'reports.read',
      'reports.export',
      'risks.acknowledge',
      'workspaces.read',
      'analytics.read',
      'learningResources.read',
    ],
  },
  {
    name: RoleNames.BA,
    description: 'Business associate',
    permissions: [
      'users.read',
      'notifications.read',
      'notifications.update',
      'assessmentTemplate.read',
      'assessmentCycle.read',
      'assessmentAttempt.create',
      'assessmentAttempt.read',
      'assessmentAttempt.update',
      'assessmentAttempt.submit',
      'workspaces.read',
      'learningResources.read',
      'analytics.read',
    ],
  },
  {
    name: RoleNames.LCI,
    description: 'Local Community Institution',
    permissions: [
      'users.read',
      'notifications.read',
      'notifications.update',
      'assessmentTemplate.read',
      'assessmentCycle.read',
      'assessmentAttempt.create',
      'assessmentAttempt.read',
      'assessmentAttempt.update',
      'assessmentAttempt.submit',
      'workspaces.read',
      'learningResources.read',
      'analytics.read',
    ],
  },
];
