import { randomUUID } from 'node:crypto';

import { TokenHashUtil } from '@/common/utils/app.utils';
import { RoleNames } from '@/common/constants/app.constants';
import { appConfig } from '@/config';
import { BackgroundJobService } from '@/jobs/background-job.service';
import { JobEvents } from '@/jobs/job.types';
import { AuthService } from '@/modules/auth/auth.service';
import { RoleRepository } from '@/modules/roles/role.repository';
import { SocialAuthService } from '@/modules/auth/social-auth.service';
import { prisma } from '@/database/prisma';
import { UserRepository } from '@/modules/users/user.repository';

describe('AuthService', () => {
  let regionId: string;

  beforeEach(async () => {
    const region = await prisma.region.create({
      data: {
        name: `Auth Test Region ${Date.now()}`,
        code: `AUTH-${randomUUID()}`,
        status: 'active',
      },
    });
    regionId = region.id;
  });

  it('registers a user', async () => {
    const result = await AuthService.register({
      firstName: 'Ada',
      lastName: 'User',
      email: 'a@test.com',
      password: 'Password1!',
      regionId,
      frontendUrl: 'https://portal.example.com/app/',
    });

    expect(result.tokens.accessToken).toBeTruthy();
    expect(result.user.password).toBeUndefined();
    expect(BackgroundJobService.recordedEvents()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: JobEvents.USER_REGISTERED,
          sideEffects: expect.objectContaining({
            email: expect.objectContaining({
              type: 'welcome',
              to: 'a@test.com',
              dashboardUrl: 'https://portal.example.com/app/',
            }),
            audit: expect.objectContaining({ action: 'user.registered' }),
          }),
        }),
      ]),
    );
  });

  it('rejects duplicate email', async () => {
    await AuthService.register({
      firstName: 'Ada',
      lastName: 'User',
      email: 'a@test.com',
      password: 'Password1!',
      regionId,
    });
    await expect(
      AuthService.register({
        firstName: 'Ada',
        lastName: 'User',
        email: 'a@test.com',
        password: 'Password1!',
        regionId,
      }),
    ).rejects.toThrow('Email already registered');
  });

  it('logs in and emits an audit domain event', async () => {
    await AuthService.register({
      firstName: 'Ada',
      lastName: 'User',
      email: 'a@test.com',
      password: 'Password1!',
      regionId,
    });
    BackgroundJobService.clearRecordedEvents();

    const result = await AuthService.login(
      { email: 'a@test.com', password: 'Password1!' },
      '127.0.0.1',
      'jest',
    );

    expect(result.tokens.refreshToken).toBeTruthy();
    expect(BackgroundJobService.recordedEvents()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: JobEvents.USER_LOGGED_IN,
          data: expect.objectContaining({ ipAddress: '127.0.0.1', userAgent: 'jest' }),
          sideEffects: expect.objectContaining({
            audit: expect.objectContaining({ action: 'user.logged_in' }),
          }),
        }),
      ]),
    );
  });

  it('does not populate onboardedBy on login responses', async () => {
    const admin = await UserRepository.create({
      firstName: 'Admin',
      lastName: 'User',
      email: 'admin@test.com',
      password: 'Password1!',
      status: 'active',
    });
    await UserRepository.create({
      firstName: 'Ada',
      lastName: 'User',
      email: 'a@test.com',
      password: 'Password1!',
      regionId,
      status: 'active',
      onboardedBy: admin.id.toString(),
      onboardedByRole: 'ADMIN',
    });

    const result = await AuthService.login({ email: 'a@test.com', password: 'Password1!' });

    expect(result.user).not.toHaveProperty('onboardedBy');
    expect(result.user).not.toHaveProperty('onboardedById');
    expect(result.user).not.toHaveProperty('onboardedByRole');
    expect(result.user).not.toHaveProperty('affiliationCounts');
    expect(result.user).not.toHaveProperty('affiliations');
  });

  it('rejects bad passwords and inactive accounts', async () => {
    await AuthService.register({
      firstName: 'Ada',
      lastName: 'User',
      email: 'a@test.com',
      password: 'Password1!',
      regionId,
    });
    await expect(AuthService.login({ email: 'a@test.com', password: 'bad' })).rejects.toThrow(
      'Invalid email or password',
    );
    await prisma.user.update({ where: { email: 'a@test.com' }, data: { status: 'inactive' } });
    await expect(
      AuthService.login({ email: 'a@test.com', password: 'Password1!' }),
    ).rejects.toThrow('Account inactive');
  });

  it('locks non-admin users after too many failed logins', async () => {
    await AuthService.register({
      firstName: 'Ada',
      lastName: 'User',
      email: 'locked-user@test.com',
      password: 'Password1!',
      regionId,
    });

    for (let attempt = 0; attempt < appConfig.loginLockout.maxFailedAttempts; attempt += 1) {
      await expect(
        AuthService.login({ email: 'locked-user@test.com', password: 'bad-password' }),
      ).rejects.toThrow('Invalid email or password');
    }

    await expect(
      AuthService.login({ email: 'locked-user@test.com', password: 'Password1!' }),
    ).rejects.toThrow('Account temporarily locked. Reset your password to regain access.');

    const updated = await prisma.user.findUnique({ where: { email: 'locked-user@test.com' } });
    expect(updated?.lockedUntil).toBeTruthy();
  });

  it('never locks admin users and clears stale lockout state on login', async () => {
    const adminRole = await RoleRepository.create({ name: RoleNames.ADMIN, permissions: [] });
    const admin = await UserRepository.create({
      firstName: 'Admin',
      lastName: 'User',
      email: 'never-locked-admin@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [adminRole.id],
      regionId,
    });

    await prisma.user.update({
      where: { id: admin.id },
      data: {
        failedLoginAttempts: 99,
        lockedUntil: new Date(Date.now() + 60_000),
        lastFailedLoginAt: new Date(),
      },
    });

    await expect(
      AuthService.login({ email: 'never-locked-admin@test.com', password: 'bad-password' }),
    ).rejects.toThrow('Invalid email or password');

    let updated = await prisma.user.findUnique({ where: { id: admin.id } });
    expect(updated?.failedLoginAttempts).toBe(99);
    expect(updated?.lockedUntil).toBeTruthy();

    const result = await AuthService.login({
      email: 'never-locked-admin@test.com',
      password: 'Password1!',
    });

    expect(result.tokens.refreshToken).toBeTruthy();

    updated = await prisma.user.findUnique({ where: { id: admin.id } });
    expect(updated?.failedLoginAttempts).toBe(0);
    expect(updated?.lockedUntil).toBeNull();
    expect(updated?.lastFailedLoginAt).toBeNull();
  });

  it('logs out and refreshes tokens using hashed refresh-token storage', async () => {
    const registered = await AuthService.register({
      firstName: 'Ada',
      lastName: 'User',
      email: 'a@test.com',
      password: 'Password1!',
      regionId,
    });
    BackgroundJobService.clearRecordedEvents();

    const refreshed = await AuthService.refreshToken(registered.tokens.refreshToken);
    expect(refreshed.accessToken).toBeTruthy();

    await expect(AuthService.refreshToken(registered.tokens.refreshToken)).rejects.toThrow(
      'Refresh token revoked',
    );

    await expect(
      AuthService.logout(registered.user.id.toString(), refreshed.refreshToken),
    ).resolves.toHaveProperty('message', 'Logged out successfully');
    expect(BackgroundJobService.recordedEvents().map((item) => item.event)).toEqual([
      JobEvents.TOKEN_REFRESHED,
      JobEvents.USER_LOGGED_OUT,
    ]);
  });

  it('forgot password is enumeration safe and emits reset email only for existing users', async () => {
    await expect(AuthService.forgotPassword('none@test.com')).resolves.toHaveProperty('message');
    expect(BackgroundJobService.recordedEvents()).toHaveLength(0);

    await UserRepository.create({
      firstName: 'Ada',
      lastName: 'User',
      email: 'a@test.com',
      password: 'Password1!',
      status: 'active',
    });

    await expect(
      AuthService.forgotPassword('a@test.com', 'https://portal.example.com/app/'),
    ).resolves.toHaveProperty('message');
    expect(BackgroundJobService.recordedEvents()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: JobEvents.PASSWORD_RESET_REQUESTED,
          sideEffects: expect.objectContaining({
            email: expect.objectContaining({
              type: 'password_reset',
              to: 'a@test.com',
              frontendUrl: 'https://portal.example.com/app/',
            }),
          }),
        }),
      ]),
    );
  });

  it('does not issue forgot-password tokens for admin users', async () => {
    const adminRole = await prisma.role.upsert({
      where: { name: 'ADMIN' },
      update: {},
      create: { name: 'ADMIN' },
    });
    const admin = await UserRepository.create({
      firstName: 'Seeded',
      lastName: 'Admin',
      email: 'seeded-admin@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [adminRole.id],
      regionId,
    });
    BackgroundJobService.clearRecordedEvents();

    await expect(
      AuthService.forgotPassword('seeded-admin@test.com', 'https://portal.example.com/app/'),
    ).resolves.toHaveProperty('message');

    const unchanged = await prisma.user.findUnique({ where: { id: admin.id } });
    expect(unchanged?.resetPasswordToken).toBeNull();
    expect(unchanged?.resetPasswordTokenExpiresAt).toBeNull();
    expect(BackgroundJobService.recordedEvents()).toHaveLength(0);
  });

  it('requests a fresh invite link for pending users without leaking whether an account exists', async () => {
    await expect(AuthService.requestInviteLink('missing-invite@test.com')).resolves.toHaveProperty(
      'message',
      'If the invitation is still pending, a new invite link will be sent',
    );
    expect(BackgroundJobService.recordedEvents()).toHaveLength(0);

    const pendingUser = await UserRepository.create({
      firstName: 'Pending',
      lastName: 'Invitee',
      email: 'pending-invite@test.com',
      status: 'pending',
    });
    BackgroundJobService.clearRecordedEvents();

    await expect(
      AuthService.requestInviteLink(
        'pending-invite@test.com',
        'https://portal.example.com/app/accept-invite',
      ),
    ).resolves.toHaveProperty(
      'message',
      'If the invitation is still pending, a new invite link will be sent',
    );

    const updatedPendingUser = await prisma.user.findUnique({ where: { id: pendingUser.id } });
    expect(updatedPendingUser?.inviteToken).toBeTruthy();
    expect(updatedPendingUser?.inviteTokenExpiresAt).toBeTruthy();
    expect(BackgroundJobService.recordedEvents()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: JobEvents.INVITE_SENT,
          sideEffects: expect.objectContaining({
            email: expect.objectContaining({
              type: 'invite',
              to: 'pending-invite@test.com',
              inviteUrl: expect.stringMatching(
                /^https:\/\/portal\.example\.com\/app\/accept-invite\?token=.+&email=pending-invite%40test\.com$/,
              ),
            }),
          }),
        }),
      ]),
    );

    BackgroundJobService.clearRecordedEvents();
    await UserRepository.create({
      firstName: 'Active',
      lastName: 'User',
      email: 'active-invite@test.com',
      status: 'active',
    });

    await expect(AuthService.requestInviteLink('active-invite@test.com')).resolves.toHaveProperty(
      'message',
      'If the invitation is still pending, a new invite link will be sent',
    );
    expect(BackgroundJobService.recordedEvents()).toHaveLength(0);
  });

  it('reports whether an invite token is valid, expired, or invalid', async () => {
    const validToken = TokenHashUtil.generate();
    await UserRepository.create({
      firstName: 'Valid',
      lastName: 'Invitee',
      email: 'valid-invite@test.com',
      status: 'pending',
      inviteToken: validToken.hashed,
      inviteTokenExpiresAt: new Date(Date.now() + 10000),
    });

    await expect(AuthService.getInviteStatus(validToken.raw)).resolves.toMatchObject({
      status: 'valid',
      isValid: true,
      isExpired: false,
      email: 'valid-invite@test.com',
    });

    const expiredToken = TokenHashUtil.generate();
    await UserRepository.create({
      firstName: 'Expired',
      lastName: 'Invitee',
      email: 'expired-invite@test.com',
      status: 'pending',
      inviteToken: expiredToken.hashed,
      inviteTokenExpiresAt: new Date(Date.now() - 10000),
    });

    await expect(AuthService.getInviteStatus(expiredToken.raw)).resolves.toMatchObject({
      status: 'expired',
      isValid: false,
      isExpired: true,
      email: 'expired-invite@test.com',
    });

    await expect(AuthService.getInviteStatus(TokenHashUtil.generate().raw)).resolves.toMatchObject({
      status: 'invalid',
      isValid: false,
      isExpired: false,
      expiresAt: null,
    });
  });

  it('resets password with valid token and rejects expired token', async () => {
    const token = TokenHashUtil.generate();
    const user = await UserRepository.create({
      firstName: 'Ada',
      lastName: 'User',
      email: 'a@test.com',
      password: 'Password1!',
      status: 'active',
    });
    await prisma.user.update({
      where: { id: user.id },
      data: {
        resetPasswordToken: token.hashed,
        resetPasswordTokenExpiresAt: new Date(Date.now() + 10000),
      },
    });

    await expect(AuthService.resetPassword(token.raw, 'Password2!')).resolves.toHaveProperty(
      'message',
    );
    expect(BackgroundJobService.recordedEvents()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: JobEvents.PASSWORD_RESET_COMPLETED,
          sideEffects: expect.objectContaining({
            email: expect.objectContaining({ type: 'password_changed', to: 'a@test.com' }),
          }),
        }),
      ]),
    );
    await expect(AuthService.resetPassword('missing', 'Password2!')).rejects.toThrow(
      'Invalid or expired token',
    );
  });

  it('blocks admin password resets even when a reset token exists', async () => {
    const token = TokenHashUtil.generate();
    const adminRole = await RoleRepository.create({ name: RoleNames.ADMIN, permissions: [] });
    const user = await UserRepository.create({
      firstName: 'Admin',
      lastName: 'User',
      email: 'admin-reset@test.com',
      password: 'Password1!',
      status: 'active',
      roles: [adminRole.id],
    });
    await prisma.user.update({
      where: { id: user.id },
      data: {
        resetPasswordToken: token.hashed,
        resetPasswordTokenExpiresAt: new Date(Date.now() + 10000),
      },
    });

    await expect(AuthService.resetPassword(token.raw, 'Password2!')).rejects.toThrow(
      'Admin users cannot change their password through this flow.',
    );
  });

  it('accepts an invite with a password and records the automatic login timestamp', async () => {
    const token = TokenHashUtil.generate();
    const user = await UserRepository.create({
      firstName: 'Invited',
      lastName: 'User',
      email: 'invite-password@test.com',
      status: 'pending',
      inviteToken: token.hashed,
      inviteTokenExpiresAt: new Date(Date.now() + 10_000),
    });
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 3,
        lockedUntil: new Date(Date.now() + 10_000),
        lastFailedLoginAt: new Date(),
      },
    });

    const result = await AuthService.acceptInvite(token.raw, 'Password2!', {
      firstName: 'Accepted',
      lastName: 'Invite',
      frontendUrl: 'https://portal.example.com/accept-invite',
    });

    expect(result.tokens.accessToken).toBeTruthy();
    expect(result.tokens.refreshToken).toBeTruthy();
    expect(result.user.firstName).toBe('Accepted');
    expect(result.user.lastName).toBe('Invite');

    const updated = await prisma.user.findUnique({ where: { id: user.id } });
    expect(updated?.status).toBe('active');
    expect(updated?.inviteToken).toBeNull();
    expect(updated?.inviteTokenExpiresAt).toBeNull();
    expect(updated?.failedLoginAttempts).toBe(0);
    expect(updated?.lockedUntil).toBeNull();
    expect(updated?.lastFailedLoginAt).toBeNull();
    expect(updated?.lastLoginAt).toBeTruthy();
  });

  it('accepts an invite with a verified social identity', async () => {
    const token = TokenHashUtil.generate();
    const user = await UserRepository.create({
      firstName: 'Invited',
      lastName: 'User',
      email: 'social@test.com',
      status: 'pending',
      inviteToken: token.hashed,
      inviteTokenExpiresAt: new Date(Date.now() + 10000),
    });
    jest.spyOn(SocialAuthService, 'verifyIdToken').mockResolvedValueOnce({
      provider: 'GOOGLE',
      email: 'social@test.com',
      firstName: 'Google',
      lastName: 'Profile',
    });

    const result = await AuthService.acceptInviteWithSocial({
      token: token.raw,
      provider: 'GOOGLE',
      idToken: 'verified.google.id.token',
    });

    expect(result.tokens.accessToken).toBeTruthy();
    expect(result.user.firstName).toBe('Google');
    expect(result.user.lastName).toBe('Profile');
    const updated = await prisma.user.findUnique({ where: { id: user.id } });
    expect(updated?.status).toBe('active');
    expect(updated?.socialAuthProvider).toBe('GOOGLE');
  });

  it('logs in with a linked social identity', async () => {
    const user = await UserRepository.create({
      firstName: 'Social',
      lastName: 'User',
      email: 'social-login@test.com',
      status: 'active',
    });
    await prisma.user.update({
      where: { id: user.id },
      data: {
        socialAuthProvider: 'GOOGLE',
        failedLoginAttempts: 2,
        lastFailedLoginAt: new Date(),
      },
    });
    jest.spyOn(SocialAuthService, 'verifyIdToken').mockResolvedValueOnce({
      provider: 'GOOGLE',
      email: 'social-login@test.com',
      firstName: 'Google',
      lastName: 'Profile',
    });
    BackgroundJobService.clearRecordedEvents();

    const result = await AuthService.socialLogin(
      {
        provider: 'GOOGLE',
        idToken: 'verified.google.id.token',
      },
      '127.0.0.1',
      'jest',
    );

    expect(result.tokens.accessToken).toBeTruthy();
    expect(result.tokens.refreshToken).toBeTruthy();
    expect(result.user.email).toBe('social-login@test.com');
    const updated = await prisma.user.findUnique({ where: { id: user.id } });
    expect(updated?.failedLoginAttempts).toBe(0);
    expect(updated?.lastFailedLoginAt).toBeNull();
    expect(updated?.lastLoginAt).toBeTruthy();
    expect(BackgroundJobService.recordedEvents()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          event: JobEvents.USER_LOGGED_IN,
          data: expect.objectContaining({
            ipAddress: '127.0.0.1',
            userAgent: 'jest',
            newValue: { provider: 'GOOGLE' },
          }),
        }),
      ]),
    );
  });

  it('lets admin social logins bypass stale lockout state and clears it', async () => {
    const adminRole = await RoleRepository.create({ name: RoleNames.ADMIN, permissions: [] });
    const user = await UserRepository.create({
      firstName: 'Social',
      lastName: 'Admin',
      email: 'social-admin@test.com',
      status: 'active',
      roles: [adminRole.id],
    });
    await prisma.user.update({
      where: { id: user.id },
      data: {
        socialAuthProvider: 'GOOGLE',
        failedLoginAttempts: 4,
        lockedUntil: new Date(Date.now() + 60_000),
        lastFailedLoginAt: new Date(),
      },
    });
    jest.spyOn(SocialAuthService, 'verifyIdToken').mockResolvedValueOnce({
      provider: 'GOOGLE',
      email: 'social-admin@test.com',
      firstName: 'Google',
      lastName: 'Admin',
    });

    const result = await AuthService.socialLogin({
      provider: 'GOOGLE',
      idToken: 'verified.google.id.token',
    });

    expect(result.tokens.refreshToken).toBeTruthy();

    const updated = await prisma.user.findUnique({ where: { id: user.id } });
    expect(updated?.failedLoginAttempts).toBe(0);
    expect(updated?.lockedUntil).toBeNull();
    expect(updated?.lastFailedLoginAt).toBeNull();
  });

  it('rejects social login for unlinked pending inactive or mismatched provider users', async () => {
    jest.spyOn(SocialAuthService, 'verifyIdToken').mockResolvedValueOnce({
      provider: 'GOOGLE',
      email: 'password-only@test.com',
    });
    await UserRepository.create({
      firstName: 'Password',
      lastName: 'Only',
      email: 'password-only@test.com',
      password: 'Password1!',
      status: 'active',
    });
    await expect(
      AuthService.socialLogin({ provider: 'GOOGLE', idToken: 'verified.google.id.token' }),
    ).rejects.toThrow('Social login is not enabled for this provider');

    jest.spyOn(SocialAuthService, 'verifyIdToken').mockResolvedValueOnce({
      provider: 'GOOGLE',
      email: 'pending-social@test.com',
    });
    await UserRepository.create({
      firstName: 'Invited',
      lastName: 'Social',
      email: 'pending-social@test.com',
      status: 'pending',
    });
    await expect(
      AuthService.socialLogin({ provider: 'GOOGLE', idToken: 'verified.google.id.token' }),
    ).rejects.toThrow('Please accept your invitation first');

    jest.spyOn(SocialAuthService, 'verifyIdToken').mockResolvedValueOnce({
      provider: 'LINKEDIN',
      email: 'mismatch-social@test.com',
    });
    const mismatch = await UserRepository.create({
      firstName: 'Mismatch',
      lastName: 'Social',
      email: 'mismatch-social@test.com',
      status: 'active',
    });
    await prisma.user.update({
      where: { id: mismatch.id },
      data: { socialAuthProvider: 'GOOGLE' },
    });
    await expect(
      AuthService.socialLogin({ provider: 'LINKEDIN', idToken: 'verified.linkedin.id.token' }),
    ).rejects.toThrow('Social login is not enabled for this provider');

    jest.spyOn(SocialAuthService, 'verifyIdToken').mockResolvedValueOnce({
      provider: 'GOOGLE',
      email: 'inactive-social@test.com',
    });
    const inactive = await UserRepository.create({
      firstName: 'Inactive',
      lastName: 'Social',
      email: 'inactive-social@test.com',
      status: 'inactive',
    });
    await prisma.user.update({
      where: { id: inactive.id },
      data: { socialAuthProvider: 'GOOGLE' },
    });
    await expect(
      AuthService.socialLogin({ provider: 'GOOGLE', idToken: 'verified.google.id.token' }),
    ).rejects.toThrow('Account inactive');
  });

  it('rejects social invite acceptance when verified email does not match invite', async () => {
    const token = TokenHashUtil.generate();
    await UserRepository.create({
      firstName: 'Invited',
      lastName: 'User',
      email: 'social@test.com',
      status: 'pending',
      inviteToken: token.hashed,
      inviteTokenExpiresAt: new Date(Date.now() + 10000),
    });
    jest.spyOn(SocialAuthService, 'verifyIdToken').mockResolvedValueOnce({
      provider: 'LINKEDIN',
      email: 'different@test.com',
      firstName: 'LinkedIn',
      lastName: 'Profile',
    });

    await expect(
      AuthService.acceptInviteWithSocial({
        token: token.raw,
        provider: 'LINKEDIN',
        idToken: 'verified.linkedin.id.token',
      }),
    ).rejects.toThrow('Social account email must match the invited email');
  });
});
