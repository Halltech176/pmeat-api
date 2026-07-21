import { z } from 'zod';
import { RoleNames, UserStatusType } from '../../common/constants/app.constants';
import {
  labelSchema,
  personNameSchema,
  phoneSchema,
  urlSchema,
} from '../../common/validation/common.schemas';
import { uuidSchema } from '../../common/middlewares/validate.middleware';

const passwordSchema = z
  .string()
  .min(8)
  .regex(/[a-z]/)
  .regex(/[A-Z]/)
  .regex(/\d/)
  .regex(/[^A-Za-z0-9]/);

export const createUserSchema = z.object({
  firstName: personNameSchema,
  lastName: personNameSchema,
  email: z.string().trim().email().toLowerCase(),
  password: passwordSchema.optional(),
  phoneNumber: phoneSchema.optional(),
  organizationName: labelSchema.optional(),
  location: labelSchema.optional(),
  roles: z.array(uuidSchema).optional(),
  regionId: uuidSchema,
  supervisorId: uuidSchema.optional(),
  status: z.enum(['active', 'pending', 'inactive', 'suspended', 'deleted']).optional(),
});

export const updateUserSchema = z.object({
  firstName: personNameSchema.optional(),
  lastName: personNameSchema.optional(),
  phoneNumber: phoneSchema.optional(),
  organizationName: labelSchema.optional(),
  location: labelSchema.optional(),
  avatar: urlSchema.optional(),
  avatarFileId: uuidSchema.optional(),
});

const onboardUserBaseSchema = createUserSchema
  .omit({
    password: true,
    roles: true,
    status: true,
  })
  .partial({ regionId: true })
  .extend({
    firstName: personNameSchema.optional(),
    lastName: personNameSchema.optional(),
  });

const onboardUserInputSchema = onboardUserBaseSchema.extend({
  roleId: uuidSchema.optional(),
  roleIds: z.array(uuidSchema).min(1).optional(),
  supervisorId: uuidSchema.optional(),
  pmId: uuidSchema.optional(),
  lciIds: z.array(uuidSchema).optional(),
  baIds: z.array(uuidSchema).optional(),
  frontendUrl: urlSchema.optional(),
});

export const onboardUserSchema = onboardUserInputSchema
  .superRefine((value, ctx) => {
    if (!value.roleId && !value.roleIds?.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['roleId'],
        message: 'roleId or roleIds is required',
      });
    }

    if ((value.roleIds?.length ?? 0) > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['roleIds'],
        message: 'Only one role can be provided when onboarding a user',
      });
    }

    if (value.roleId && value.roleIds?.length && !value.roleIds.includes(value.roleId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['roleIds'],
        message: 'roleIds must contain the supplied roleId',
      });
    }
  })
  .transform(({ roleIds, roleId, ...rest }) => ({
    ...rest,
    roleId: roleId ?? roleIds![0],
  }));

export const onboardUsersSchema = z.union([
  onboardUserSchema,
  z.array(onboardUserSchema).min(1).max(100),
]);

export const assignRolesSchema = z.object({
  roleIds: z.array(uuidSchema).min(1),
});

export const assignSupervisorSchema = z.object({
  supervisorId: uuidSchema,
});

export const assignPmSchema = z.object({
  pmId: uuidSchema,
  assigneeId: uuidSchema,
});

export const resendInviteSchema = z.object({
  frontendUrl: urlSchema.optional(),
});

export interface IUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  password?: string | null;
  phoneNumber?: string | null;
  organizationName?: string | null;
  location?: string | null;
  avatar?: string | null;
  status: UserStatusType;
  regionId?: string | null;
  supervisorId?: string | null;
  roles: unknown[];
  onboardedBy?: unknown;
  onboardedById?: string | null;
  onboardedByRole?: string | null;
  lastLoginAt?: Date | null;
  deletedAt?: Date | null;
  resetPasswordToken?: string | null;
  resetPasswordTokenExpiresAt?: Date | null;
  inviteToken?: string | null;
  inviteTokenExpiresAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IUserRecord extends IUser {
  fullName: string;
}

export type CreateUserDto = z.infer<typeof createUserSchema>;
export type UpdateUserDto = z.infer<typeof updateUserSchema>;
export type OnboardUserDto = z.infer<typeof onboardUserSchema>;
export type OnboardUsersDto = z.infer<typeof onboardUsersSchema>;
export type AssignPmDto = z.infer<typeof assignPmSchema>;
export type ResendInviteDto = z.infer<typeof resendInviteSchema>;

const roleValues = [
  RoleNames.ADMIN,
  RoleNames.SUPERVISOR,
  RoleNames.PM,
  RoleNames.BA,
  RoleNames.LCI,
] as const;
const userStatusValues = ['active', 'pending', 'inactive', 'suspended', 'deleted'] as const;

function normalizeEnum(values: readonly string[]) {
  return (value: unknown) => {
    if (typeof value !== 'string') return value;
    return values.find((item) => item.toLowerCase() === value.toLowerCase()) ?? value;
  };
}

export const userListQuerySchema = z
  .object({
    role: z.preprocess(normalizeEnum(roleValues), z.enum(roleValues)).optional(),
    'roles.name': z.preprocess(normalizeEnum(roleValues), z.enum(roleValues)).optional(),
    status: z.preprocess(normalizeEnum(userStatusValues), z.enum(userStatusValues)).optional(),
    groupBy: z.enum(['region']).optional(),
  })
  .passthrough()
  .transform((query) => {
    if (!query.role) return query;
    if (query['roles.name']) {
      const rest = { ...query };
      delete rest.role;
      return rest;
    }
    const { role, ...rest } = query;
    return { ...rest, 'roles.name': role };
  });

const stakeholderRoleValues = [RoleNames.BA, RoleNames.LCI] as const;

export const stakeholderListQuerySchema = z
  .object({
    role: z
      .preprocess(normalizeEnum(stakeholderRoleValues), z.enum(stakeholderRoleValues))
      .optional(),
    'roles.name': z
      .preprocess(normalizeEnum(stakeholderRoleValues), z.enum(stakeholderRoleValues))
      .optional(),
    status: z.preprocess(normalizeEnum(userStatusValues), z.enum(userStatusValues)).optional(),
    assigned: z
      .preprocess((value) => {
        if (typeof value !== 'string') return value;
        const normalized = value.toLowerCase();
        if (normalized === 'true') return true;
        if (normalized === 'false') return false;
        return value;
      }, z.boolean())
      .optional(),
    pmId: uuidSchema.optional(),
  })
  .passthrough()
  .transform((query) => {
    if (!query.role) return query;
    if (query['roles.name']) {
      const rest = { ...query };
      delete rest.role;
      return rest;
    }
    const { role, ...rest } = query;
    return { ...rest, 'roles.name': role };
  });

export const affiliationListQuerySchema = userListQuerySchema.and(
  z.object({ regionId: uuidSchema.optional() }),
);

export type StakeholderListQuery = z.infer<typeof stakeholderListQuerySchema>;

export const UserAllowedFilters = [
  'id',
  'status',
  'regionId',
  'supervisorId',
  'email',
  'createdAt',
  'roles.name',
  'regionId.name',
  'regionId.code',
  'regionName',
  'regionCode',
  'region',
] as const;

export const UserAllowedSortFields = [
  'createdAt',
  'firstName',
  'lastName',
  'email',
  'status',
  'regionName',
  'regionCode',
] as const;

export const UserSearchableFields = [
  'firstName',
  'lastName',
  'email',
  'phoneNumber',
  'organizationName',
  'location',
  'roles.name',
  'regionId.name',
  'regionId.code',
  'regionName',
  'regionCode',
  'region',
] as const;

export const UserSelectableFields = [
  'id',
  'firstName',
  'lastName',
  'email',
  'phoneNumber',
  'organizationName',
  'location',
  'avatar',
  'status',
  'regionId',
  'supervisorId',
  'lastLoginAt',
  'createdAt',
  'updatedAt',
] as const;

export const UserQueryFieldPathMap = {
  'roles.name': 'roles.role.name',
  'roles.permissions.action': 'roles.role.permissions.permission.action',
  'roles.permissions.module': 'roles.role.permissions.permission.module',
  'regionId.name': 'region.name',
  'regionId.code': 'region.code',
  regionName: 'region.name',
  regionCode: 'region.code',
  region: 'region.name',
  'supervisor.email': 'supervisor.email',
  'supervisor.roles.name': 'supervisor.roles.role.name',
  'onboardedBy.roles.name': 'onboardedBy.roles.role.name',
  'onboardedBy.email': 'onboardedBy.email',
} as const;

export const UserQueryListRelationFields = ['roles', 'permissions'] as const;
