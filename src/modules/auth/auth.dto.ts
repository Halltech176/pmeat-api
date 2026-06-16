import { z } from 'zod';
import { personNameSchema, urlSchema } from '../../common/validation/common.schemas';
import { uuidSchema } from '../../common/middlewares/validate.middleware';

const passwordSchema = z
  .string()
  .min(8)
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/\d/, 'Password must contain a number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain a special character');

export const registerSchema = z.object({
  firstName: personNameSchema,
  lastName: personNameSchema,
  email: z.string().trim().email().toLowerCase(),
  password: passwordSchema,
  regionId: uuidSchema,
  frontendUrl: urlSchema.optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});

export const refreshTokenSchema = z.object({ refreshToken: z.string().min(1) });
export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  frontendUrl: urlSchema.optional(),
});
export const requestInviteLinkSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  frontendUrl: urlSchema.optional(),
});
export const resetPasswordSchema = z.object({ token: z.string().min(1), password: passwordSchema });
export const inviteStatusParamsSchema = z.object({
  token: z.string().length(64),
});
export const acceptInviteSchema = z.object({
  token: z.string().min(1),
  password: passwordSchema,
  firstName: personNameSchema.optional(),
  lastName: personNameSchema.optional(),
  frontendUrl: urlSchema.optional(),
});
export const socialAcceptInviteSchema = z.object({
  token: z.string().min(1),
  provider: z.enum(['GOOGLE', 'LINKEDIN']),
  idToken: z.string().min(20),
  frontendUrl: urlSchema.optional(),
});

export const socialLoginSchema = z.object({
  provider: z.enum(['GOOGLE', 'LINKEDIN']),
  idToken: z.string().min(20),
});

export const authUserIdParamSchema = z.object({ id: uuidSchema });

export interface IRefreshToken {
  id: string;
  userId: string;
  tokenHash: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  expiresAt: Date;
  createdAt: Date;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export type RegisterDto = z.infer<typeof registerSchema>;
export type LoginDto = z.infer<typeof loginSchema>;
export type SocialAcceptInviteDto = z.infer<typeof socialAcceptInviteSchema>;
export type SocialLoginDto = z.infer<typeof socialLoginSchema>;

export const AuthMessages = {
  PASSWORD_RESET_SENT: 'If the email exists, a reset link has been sent',
  INVITE_LINK_SENT: 'If the invitation is still pending, a new invite link will be sent',
  LOGGED_OUT: 'Logged out successfully',
} as const;
