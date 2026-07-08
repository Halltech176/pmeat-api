import { UserStatus } from '../../common/constants/app.constants';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '../../common/errors/http.errors';
import { DateUtil, PasswordUtil, TokenHashUtil, TokenUtil } from '../../common/utils/app.utils';
import { appConfig, jwtConfig } from '../../config';
import { BackgroundJobService } from '../../jobs/background-job.service';
import { JobEvents } from '../../jobs/job.types';
import { UserRepository } from '../users/user.repository';
import { RegionService } from '../regions/region.service';
import { serializeUser, serializeUserProfile, SerializedUser } from '../users/user.serializer';
import { RoleNames } from '../../common/constants/app.constants';
import {
  AuthMessages,
  LoginDto,
  RegisterDto,
  SocialAcceptInviteDto,
  SocialLoginDto,
} from './auth.dto';
import { AuthRepository } from './auth.repository';
import { SocialAuthService } from './social-auth.service';

async function publicUser(userId: string): Promise<SerializedUser> {
  const user = await UserRepository.findById(userId);
  if (!user) throw UnauthorizedError();
  return serializeUser(user, { affiliations: 'none' });
}

function primaryRole(user: SerializedUser): string {
  return user.roles[0] ?? 'USER';
}

async function issueTokens(userId: string, role: string, ipAddress?: string, userAgent?: string) {
  const accessToken = TokenUtil.generateAccessToken(userId, role);
  const refreshToken = TokenUtil.generateRefreshToken(userId, role);
  await AuthRepository.createRefreshToken(userId, refreshToken, ipAddress, userAgent);
  return { accessToken, refreshToken };
}

function lockoutUntil(): Date {
  return new Date(Date.now() + appConfig.loginLockout.lockoutMinutes * 60 * 1000);
}

function isBlockedStatus(status: string): boolean {
  return [UserStatus.INACTIVE, UserStatus.SUSPENDED].includes(status as never);
}

async function isAdminUser(userId: string): Promise<boolean> {
  const user = await UserRepository.findById(userId);
  return Boolean(user?.roles?.some((assignment) => assignment.role.name === RoleNames.ADMIN));
}

async function isAdminAuthUser(user: { id: string } | null | undefined): Promise<boolean> {
  if (!user) return false;
  return isAdminUser(user.id);
}

function invitationRoleLabel(
  roles: Array<{ role: { name: string } }> | undefined,
): string | undefined {
  if (!roles?.length) return undefined;
  const assessableRoles = new Set<string>(['PM', 'BA', 'LCI']);
  const names = roles.map(({ role }) => role.name);
  const invitedRoles = names.filter((role) => assessableRoles.has(role));
  return (invitedRoles.length > 0 ? invitedRoles : names).join(' / ');
}

function buildInviteUrl(frontendUrl: string | undefined, token: string, email: string) {
  if (!frontendUrl) return undefined;
  const url = new URL(frontendUrl);
  url.searchParams.set('token', token);
  url.searchParams.set('email', email);
  return url.toString();
}

async function recordFailedLogin(user: {
  id: string;
  failedLoginAttempts?: number | null;
}): Promise<void> {
  const failedLoginAttempts = (user.failedLoginAttempts ?? 0) + 1;
  await AuthRepository.updateUser(user.id, {
    failedLoginAttempts,
    lastFailedLoginAt: new Date(),
    lockedUntil:
      failedLoginAttempts >= appConfig.loginLockout.maxFailedAttempts ? lockoutUntil() : null,
  });
}

const successfulLoginReset = {
  failedLoginAttempts: 0,
  lockedUntil: null,
  lastFailedLoginAt: null,
} as const;

export const AuthService = {
  async register(dto: RegisterDto, ipAddress?: string, userAgent?: string) {
    if (await AuthRepository.findUserByEmail(dto.email))
      throw ConflictError('Email already registered');
    const region = await RegionService.getRegionById(dto.regionId);
    if (region.status !== 'active') throw BadRequestError('Region is not active');

    const user = await UserRepository.create({ ...dto, status: UserStatus.ACTIVE });
    const responseUser = await publicUser(user.id);
    const tokens = await issueTokens(user.id, primaryRole(responseUser), ipAddress, userAgent);

    await BackgroundJobService.emit(JobEvents.USER_REGISTERED, {
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      frontendUrl: dto.frontendUrl,
      ipAddress,
      userAgent,
    });

    return { user: responseUser, tokens };
  },

  async login(dto: LoginDto, ipAddress?: string, userAgent?: string) {
    const user = await AuthRepository.findUserByEmail(dto.email);
    const isAdmin = await isAdminAuthUser(user);

    if (!isAdmin && user?.lockedUntil && user.lockedUntil > new Date()) {
      throw UnauthorizedError('Account temporarily locked. Reset your password to regain access.');
    }

    if (user?.status === UserStatus.PENDING)
      throw UnauthorizedError('Please accept your invitation first');

    if (!user?.password || !(await PasswordUtil.compare(dto.password, user.password))) {
      if (user && !isAdmin) await recordFailedLogin(user);
      throw UnauthorizedError('Invalid email or password');
    }
    if (isBlockedStatus(user.status)) throw UnauthorizedError('Account inactive');

    await AuthRepository.updateUser(user.id, {
      lastLoginAt: new Date(),
      ...successfulLoginReset,
    });

    const responseUser = await publicUser(user.id);
    const tokens = await issueTokens(user.id, primaryRole(responseUser), ipAddress, userAgent);

    await BackgroundJobService.emit(JobEvents.USER_LOGGED_IN, {
      userId: user.id,
      ipAddress,
      userAgent,
    });

    return { user: responseUser, tokens };
  },

  async socialLogin(dto: SocialLoginDto, ipAddress?: string, userAgent?: string) {
    const socialProfile = await SocialAuthService.verifyIdToken(dto.provider, dto.idToken);
    const user = await AuthRepository.findUserByEmail(socialProfile.email);
    const isAdmin = await isAdminAuthUser(user);

    if (!user) throw UnauthorizedError('Invalid social login');
    if (!isAdmin && user.lockedUntil && user.lockedUntil > new Date()) {
      throw UnauthorizedError('Account temporarily locked. Reset your password to regain access.');
    }
    if (user.status === UserStatus.PENDING)
      throw UnauthorizedError('Please accept your invitation first');
    if (isBlockedStatus(user.status)) throw UnauthorizedError('Account inactive');
    if (user.status === UserStatus.DELETED || user.deletedAt)
      throw UnauthorizedError('Invalid social login');
    if (user.socialAuthProvider !== dto.provider) {
      throw UnauthorizedError('Social login is not enabled for this provider');
    }

    await AuthRepository.updateUser(user.id, {
      lastLoginAt: new Date(),
      ...successfulLoginReset,
    });

    const responseUser = await publicUser(user.id);
    const tokens = await issueTokens(user.id, primaryRole(responseUser), ipAddress, userAgent);

    await BackgroundJobService.emit(JobEvents.USER_LOGGED_IN, {
      userId: user.id,
      ipAddress,
      userAgent,
      newValue: { provider: dto.provider },
    });

    return { user: responseUser, tokens };
  },

  async logout(userId: string, refreshToken: string) {
    await AuthRepository.deleteRefreshToken(refreshToken);
    await BackgroundJobService.emit(JobEvents.USER_LOGGED_OUT, { userId });
    return { message: AuthMessages.LOGGED_OUT };
  },

  async refreshToken(incomingToken: string, ipAddress?: string, userAgent?: string) {
    const decoded = TokenUtil.verifyRefreshToken(incomingToken);
    const stored = await AuthRepository.findRefreshToken(incomingToken);
    if (!stored) throw UnauthorizedError('Refresh token revoked');

    await AuthRepository.deleteRefreshToken(incomingToken);
    const tokens = await issueTokens(decoded.sub, decoded.role, ipAddress, userAgent);
    await BackgroundJobService.emit(JobEvents.TOKEN_REFRESHED, { userId: decoded.sub });

    return tokens;
  },

  async forgotPassword(email: string, frontendUrl?: string) {
    const user = await AuthRepository.findUserByEmail(email);
    if (user && !(await isAdminUser(user.id))) {
      const token = TokenHashUtil.generate();
      await AuthRepository.updateUser(user.id, {
        resetPasswordToken: token.hashed,
        resetPasswordTokenExpiresAt: DateUtil.addDuration(jwtConfig.passwordResetExpiresIn),
      });

      await BackgroundJobService.emit(JobEvents.PASSWORD_RESET_REQUESTED, {
        userId: user.id,
        email: user.email,
        firstName: user.firstName,
        token: token.raw,
        frontendUrl,
      });
    }

    return { message: AuthMessages.PASSWORD_RESET_SENT };
  },

  async requestInviteLink(email: string, frontendUrl?: string) {
    const user = await AuthRepository.findPendingUserByEmail(email);
    if (user && !user.roles.some((assignment) => assignment.role.name === RoleNames.ADMIN)) {
      const token = TokenHashUtil.generate();
      const inviteTokenExpiresAt = DateUtil.addDuration(jwtConfig.inviteExpiresIn);
      await AuthRepository.updateUser(user.id, {
        inviteToken: token.hashed,
        inviteTokenExpiresAt,
      });

      await BackgroundJobService.emit(JobEvents.INVITE_SENT, {
        userId: user.id,
        email: user.email,
        firstName: user.firstName,
        token: token.raw,
        inviteUrl: buildInviteUrl(frontendUrl, token.raw, user.email),
        newValue: { resent: true, selfService: true },
        metadata: {
          roleLabel: invitationRoleLabel(user.roles),
          expiryDate: inviteTokenExpiresAt.toISOString(),
        },
      });
    }

    return { message: AuthMessages.INVITE_LINK_SENT };
  },

  async getInviteStatus(token: string) {
    const hashed = TokenHashUtil.hash(token);
    const user = await AuthRepository.findPendingInviteByTokenHash(hashed);
    if (!user) {
      return {
        status: 'invalid' as const,
        isValid: false,
        isExpired: false,
        expiresAt: null,
      };
    }

    const expiresAt = user.inviteTokenExpiresAt;
    const isExpired = !expiresAt || expiresAt <= new Date();

    return {
      status: isExpired ? ('expired' as const) : ('valid' as const),
      isValid: !isExpired,
      isExpired,
      expiresAt: expiresAt?.toISOString() ?? null,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
    };
  },

  async resetPassword(token: string, newPassword: string) {
    const hashed = TokenHashUtil.hash(token);
    const user = await AuthRepository.findUserByResetToken(hashed);
    if (!user) throw BadRequestError('Invalid or expired token');
    if (await isAdminUser(user.id)) {
      throw ForbiddenError('Admin users cannot change their password through this flow.');
    }

    await AuthRepository.updateUser(user.id, {
      password: await PasswordUtil.hash(newPassword),
      resetPasswordToken: null,
      resetPasswordTokenExpiresAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastFailedLoginAt: null,
    });

    await BackgroundJobService.emit(JobEvents.PASSWORD_RESET_COMPLETED, {
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
    });

    return { message: 'Password reset successful' };
  },

  async acceptInvite(
    token: string,
    password: string,
    dto: { firstName?: string; lastName?: string; frontendUrl?: string },
  ) {
    const hashed = TokenHashUtil.hash(token);
    const user = await AuthRepository.findPendingInvite(hashed);
    if (!user) throw BadRequestError('Invalid or expired invite token');

    await AuthRepository.updateUser(user.id, {
      firstName: dto.firstName ?? user.firstName,
      lastName: dto.lastName ?? user.lastName,
      password: await PasswordUtil.hash(password),
      status: UserStatus.ACTIVE,
      inviteToken: null,
      inviteTokenExpiresAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastFailedLoginAt: null,
      lastLoginAt: new Date(),
    });

    const responseUser = await publicUser(user.id);
    const tokens = await issueTokens(user.id, primaryRole(responseUser));

    const roleLabel = primaryRole(responseUser);

    await BackgroundJobService.emit(JobEvents.INVITE_ACCEPTED, {
      userId: user.id,
      email: user.email,
      firstName: dto.firstName ?? user.firstName,
      frontendUrl: dto.frontendUrl,
      metadata: { roleLabel },
    });

    return { user: responseUser, tokens };
  },

  async acceptInviteWithSocial(dto: SocialAcceptInviteDto, ipAddress?: string, userAgent?: string) {
    const socialProfile = await SocialAuthService.verifyIdToken(dto.provider, dto.idToken);
    const hashed = TokenHashUtil.hash(dto.token);
    const user = await AuthRepository.findPendingInvite(hashed);
    if (!user) throw BadRequestError('Invalid or expired invite token');
    if (user.email.toLowerCase() !== socialProfile.email) {
      throw BadRequestError('Social account email must match the invited email');
    }

    await AuthRepository.updateUser(user.id, {
      firstName: socialProfile.firstName ?? user.firstName,
      lastName: socialProfile.lastName ?? user.lastName,
      status: UserStatus.ACTIVE,
      socialAuthProvider: dto.provider,
      inviteToken: null,
      inviteTokenExpiresAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastFailedLoginAt: null,
      lastLoginAt: new Date(),
    });

    const responseUser = await publicUser(user.id);
    const tokens = await issueTokens(user.id, primaryRole(responseUser), ipAddress, userAgent);

    const socialAcceptRoleLabel = primaryRole(responseUser);

    await BackgroundJobService.emit(JobEvents.INVITE_ACCEPTED, {
      userId: user.id,
      email: user.email,
      firstName: socialProfile.firstName ?? user.firstName,
      frontendUrl: dto.frontendUrl,
      ipAddress,
      userAgent,
      newValue: { provider: dto.provider },
      metadata: { roleLabel: socialAcceptRoleLabel },
    });

    return { user: responseUser, tokens };
  },

  async getCurrentUser(userId: string) {
    const profile = await UserRepository.findProfileById(userId);
    if (!profile) throw UnauthorizedError();
    return serializeUserProfile(profile);
  },
};
