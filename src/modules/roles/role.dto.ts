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
      'roles.manage',
      'permissions.manage',
      'audit.read',
      'regions.manage',
      'assessment.create',
      'assessment.read',
      'assessment.update',
      'assessment.delete',
    ],
  },
  {
    name: RoleNames.SUPERVISOR,
    description: 'Regional supervisor',
    permissions: [
      'users.read',
      'users.update',
      'users.onboard',
      'audit.read',
      'assessment.read',
      'assessment.update',
    ],
  },
  {
    name: RoleNames.PM,
    description: 'Partnership manager',
    permissions: ['users.read', 'users.onboard', 'assessment.create', 'assessment.read'],
  },
  {
    name: RoleNames.PARTNER,
    description: 'Partner organization user',
    permissions: ['users.read'],
  },
  {
    name: RoleNames.LCI,
    description: 'Local capacity initiative user',
    permissions: ['users.read'],
  },
];
