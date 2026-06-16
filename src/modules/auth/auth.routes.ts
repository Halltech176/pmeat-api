import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { appConfig } from '../../config';
import { authenticate } from '../../common/middlewares/authenticate.middleware';
import { validateRequest } from '../../common/middlewares/validate.middleware';
import { AuthController } from './auth.controller';
import {
  acceptInviteSchema,
  forgotPasswordSchema,
  inviteStatusParamsSchema,
  loginSchema,
  refreshTokenSchema,
  requestInviteLinkSchema,
  resetPasswordSchema,
  socialAcceptInviteSchema,
  socialLoginSchema,
} from './auth.dto';
const authRateLimiter = rateLimit({
  windowMs: appConfig.rateLimit.windowMs,
  max: appConfig.rateLimit.authMax,
  standardHeaders: true,
  legacyHeaders: false,
});
export const authRoutes = Router();

authRoutes.post(
  '/login',
  authRateLimiter,
  validateRequest({ body: loginSchema }),
  AuthController.login,
);
authRoutes.post(
  '/login/social',
  authRateLimiter,
  validateRequest({ body: socialLoginSchema }),
  AuthController.socialLogin,
);
authRoutes.post(
  '/logout',
  authenticate,
  validateRequest({ body: refreshTokenSchema }),
  AuthController.logout,
);
authRoutes.post(
  '/refresh-token',
  validateRequest({ body: refreshTokenSchema }),
  AuthController.refresh,
);
authRoutes.post(
  '/forgot-password',
  authRateLimiter,
  validateRequest({ body: forgotPasswordSchema }),
  AuthController.forgotPassword,
);
authRoutes.post(
  '/request-invite-link',
  authRateLimiter,
  validateRequest({ body: requestInviteLinkSchema }),
  AuthController.requestInviteLink,
);
authRoutes.get(
  '/invite-status/:token',
  authRateLimiter,
  validateRequest({ params: inviteStatusParamsSchema }),
  AuthController.inviteStatus,
);
authRoutes.post(
  '/reset-password',
  authRateLimiter,
  validateRequest({ body: resetPasswordSchema }),
  AuthController.resetPassword,
);
authRoutes.post(
  '/accept-invite',
  validateRequest({ body: acceptInviteSchema }),
  AuthController.acceptInvite,
);
authRoutes.post(
  '/accept-invite/social',
  authRateLimiter,
  validateRequest({ body: socialAcceptInviteSchema }),
  AuthController.acceptInviteWithSocial,
);
authRoutes.get('/me', authenticate, AuthController.me);
