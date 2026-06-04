import { z } from 'zod';
import { uuidSchema } from '../../common/middlewares/validate.middleware';
import { descriptionSchema } from '../../common/validation/common.schemas';

export const permissionQuerySchema = z.object({
  module: z.string().trim().min(2).max(60).optional(),
});

export const createPermissionSchema = z.object({
  action: z
    .string()
    .trim()
    .min(3)
    .max(120)
    .regex(/^[a-z0-9-]+\.[a-z0-9-]+$/),
  description: descriptionSchema.optional(),
  module: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/),
  roleIds: z.array(uuidSchema).optional(),
});

export interface IPermission {
  id: string;
  action: string;
  description?: string | null;
  module: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PermissionDefinition {
  action: string;
  description?: string;
  module: string;
}

export type CreatePermissionDto = z.infer<typeof createPermissionSchema>;

export const DefaultPermissions: PermissionDefinition[] = [
  { action: 'users.create', description: 'Create users', module: 'users' },
  { action: 'users.read', description: 'Read users', module: 'users' },
  { action: 'users.update', description: 'Update users', module: 'users' },
  { action: 'users.delete', description: 'Delete users', module: 'users' },
  { action: 'users.onboard', description: 'Onboard users', module: 'users' },
  { action: 'users.assignSupervisor', description: 'Assign supervisors to users', module: 'users' },
  { action: 'users.assignPm', description: 'Assign BA and LCI users to PMs', module: 'users' },
  { action: 'roles.manage', description: 'Manage roles', module: 'roles' },
  { action: 'permissions.manage', description: 'Manage permissions', module: 'permissions' },
  { action: 'audit.read', description: 'Read audit logs', module: 'audit' },
  { action: 'regions.manage', description: 'Manage regions', module: 'regions' },
  { action: 'assessment.create', description: 'Create assessments', module: 'assessment' },
  { action: 'assessment.read', description: 'Read assessments', module: 'assessment' },
  { action: 'assessment.update', description: 'Update assessments', module: 'assessment' },
  { action: 'assessment.delete', description: 'Delete assessments', module: 'assessment' },
  {
    action: 'assessmentCycle.create',
    description: 'Create assessment cycles',
    module: 'assessmentCycle',
  },
  {
    action: 'assessmentCycle.read',
    description: 'Read assessment cycles',
    module: 'assessmentCycle',
  },
  {
    action: 'assessmentCycle.update',
    description: 'Update assessment cycles',
    module: 'assessmentCycle',
  },
  {
    action: 'assessmentCycle.delete',
    description: 'Delete assessment cycles',
    module: 'assessmentCycle',
  },
  {
    action: 'assessmentCycle.publish',
    description: 'Publish assessment cycles',
    module: 'assessmentCycle',
  },
  {
    action: 'assessmentCycle.cancel',
    description: 'Cancel assessment cycles',
    module: 'assessmentCycle',
  },
  {
    action: 'assessmentCycle.close',
    description: 'Close assessment cycles',
    module: 'assessmentCycle',
  },
];
