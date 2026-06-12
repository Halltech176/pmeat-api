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
  {
    action: 'notifications.read',
    description: 'Read in-app notifications',
    module: 'notifications',
  },
  {
    action: 'notifications.update',
    description: 'Update in-app notifications',
    module: 'notifications',
  },
  { action: 'regions.manage', description: 'Manage regions', module: 'regions' },
  {
    action: 'assessmentTemplate.create',
    description: 'Create assessment templates',
    module: 'assessmentTemplate',
  },
  {
    action: 'assessmentTemplate.read',
    description: 'Read assessment templates',
    module: 'assessmentTemplate',
  },
  {
    action: 'assessmentTemplate.update',
    description: 'Update assessment templates',
    module: 'assessmentTemplate',
  },
  {
    action: 'assessmentTemplate.delete',
    description: 'Delete assessment templates',
    module: 'assessmentTemplate',
  },
  {
    action: 'assessmentTemplate.activate',
    description: 'Activate assessment templates',
    module: 'assessmentTemplate',
  },
  {
    action: 'assessmentTemplate.deactivate',
    description: 'Deactivate assessment templates',
    module: 'assessmentTemplate',
  },
  {
    action: 'assessmentTemplate.clone',
    description: 'Clone assessment templates',
    module: 'assessmentTemplate',
  },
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
    action: 'assessmentCycle.complete',
    description: 'Complete assessment cycles',
    module: 'assessmentCycle',
  },
  {
    action: 'assessmentAttempt.create',
    description: 'Start assessment attempts',
    module: 'assessmentAttempt',
  },
  {
    action: 'assessmentAttempt.read',
    description: 'Read assessment attempts',
    module: 'assessmentAttempt',
  },
  {
    action: 'assessmentAttempt.update',
    description: 'Update assessment attempt responses',
    module: 'assessmentAttempt',
  },
  {
    action: 'assessmentAttempt.submit',
    description: 'Submit assessment attempts',
    module: 'assessmentAttempt',
  },
  {
    action: 'assessmentAttempt.aggregate',
    description: 'View aggregated feedback scores',
    module: 'assessmentAttempt',
  },
  {
    action: 'assessmentAttempt.progress',
    description: 'View cycle feedback progress',
    module: 'assessmentAttempt',
  },
  { action: 'reports.read', description: 'Read assessment reports', module: 'reports' },
  { action: 'reports.generate', description: 'Generate assessment reports', module: 'reports' },
  { action: 'reports.export', description: 'Export assessment reports', module: 'reports' },
  {
    action: 'commentary.read',
    description: 'Read supervisor commentary tasks',
    module: 'commentary',
  },
  {
    action: 'commentary.update',
    description: 'Save and submit supervisor commentary',
    module: 'commentary',
  },
  {
    action: 'risks.acknowledge',
    description: 'Acknowledge assessment risk alerts',
    module: 'risks',
  },
  {
    action: 'workspaces.read',
    description: 'Read role-specific work queues',
    module: 'workspaces',
  },
  { action: 'analytics.read', description: 'Read role-scoped analytics', module: 'analytics' },
  {
    action: 'learningResources.read',
    description: 'Read curated learning resources',
    module: 'learningResources',
  },
  {
    action: 'learningResources.manage',
    description: 'Manage curated learning resources',
    module: 'learningResources',
  },
];
