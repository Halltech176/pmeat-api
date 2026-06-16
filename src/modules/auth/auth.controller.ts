import { Request, Response } from 'express';
import { asyncWrapper } from '../../common/utils/app.utils';
import { ApiResponse } from '../../common/responses/api.response';
import { AuthService } from './auth.service';
const ip = (req: Request) => req.ip;
const ua = (req: Request) => req.headers['user-agent'];
export const AuthController = {
  register: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.created(res, {
      message: 'Your account has been created successfully.',
      data: await AuthService.register(req.body, ip(req), ua(req)),
    }),
  ),
  login: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'You have signed in successfully.',
      data: await AuthService.login(req.body, ip(req), ua(req)),
    }),
  ),
  socialLogin: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'You have signed in successfully.',
      data: await AuthService.socialLogin(req.body, ip(req), ua(req)),
    }),
  ),
  logout: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'You have signed out successfully.',
      data: await AuthService.logout(
        req.currentUser?.id.toString() ?? '',
        req.body.refreshToken as string,
      ),
    }),
  ),
  refresh: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Your session has been refreshed.',
      data: await AuthService.refreshToken(req.body.refreshToken as string, ip(req), ua(req)),
    }),
  ),
  forgotPassword: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'If this email is registered, password reset instructions will be sent.',
      data: await AuthService.forgotPassword(
        req.body.email as string,
        req.body.frontendUrl as string | undefined,
      ),
    }),
  ),
  requestInviteLink: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'If the invitation is still pending, a new invite link will be sent.',
      data: await AuthService.requestInviteLink(
        req.body.email as string,
        req.body.frontendUrl as string | undefined,
      ),
    }),
  ),
  inviteStatus: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Invite status retrieved successfully.',
      data: await AuthService.getInviteStatus(req.params.token),
    }),
  ),
  resetPassword: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Your password has been reset successfully.',
      data: await AuthService.resetPassword(req.body.token as string, req.body.password as string),
    }),
  ),
  acceptInvite: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Your invitation has been accepted. Welcome to PMEAT.',
      data: await AuthService.acceptInvite(
        req.body.token as string,
        req.body.password as string,
        req.body,
      ),
    }),
  ),
  acceptInviteWithSocial: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Your invitation has been accepted. Welcome to PMEAT.',
      data: await AuthService.acceptInviteWithSocial(req.body, ip(req), ua(req)),
    }),
  ),
  me: asyncWrapper(async (req: Request, res: Response) =>
    ApiResponse.success(res, {
      message: 'Your profile was retrieved successfully.',
      data: await AuthService.getCurrentUser(req.currentUser?.id.toString() ?? ''),
    }),
  ),
};
