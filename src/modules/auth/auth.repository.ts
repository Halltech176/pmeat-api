import { TokenHashUtil } from '../../common/utils/app.utils';
import { DateUtil } from '../../common/utils/app.utils';
import { jwtConfig } from '../../config';
import { prisma } from '../../database/prisma';
import { IRefreshToken } from './auth.dto';

interface DeleteResultLike {
  acknowledged: boolean;
  deletedCount: number;
}

export const AuthRepository = {
  findUserByEmail(email: string) {
    return prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  },

  findPendingUserByEmail(email: string) {
    return prisma.user.findFirst({
      where: {
        email: email.toLowerCase(),
        deletedAt: null,
        status: 'pending',
      },
      include: {
        roles: { include: { role: true } },
      },
    });
  },

  findUserByResetToken(tokenHash: string) {
    return prisma.user.findFirst({
      where: {
        resetPasswordToken: tokenHash,
        resetPasswordTokenExpiresAt: { gt: new Date() },
      },
    });
  },

  findPendingInvite(tokenHash: string) {
    return prisma.user.findFirst({
      where: {
        inviteToken: tokenHash,
        inviteTokenExpiresAt: { gt: new Date() },
        status: 'pending',
      },
    });
  },

  findPendingInviteByTokenHash(tokenHash: string) {
    return prisma.user.findFirst({
      where: {
        inviteToken: tokenHash,
        status: 'pending',
      },
      include: {
        roles: { include: { role: true } },
      },
    });
  },

  updateUser(id: string, data: Prisma.UserUpdateInput) {
    return prisma.user.update({ where: { id }, data });
  },

  async createRefreshToken(
    userId: string,
    refreshToken: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<IRefreshToken> {
    const token = await prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: TokenHashUtil.hash(refreshToken),
        ipAddress,
        userAgent,
        expiresAt: DateUtil.addDuration(jwtConfig.refreshExpiresIn),
      },
    });
    return token;
  },

  async findRefreshToken(refreshToken: string): Promise<IRefreshToken | null> {
    const token = await prisma.refreshToken.findUnique({
      where: { tokenHash: TokenHashUtil.hash(refreshToken) },
    });
    return token;
  },

  async deleteRefreshToken(refreshToken: string): Promise<DeleteResultLike> {
    const result = await prisma.refreshToken.deleteMany({
      where: { tokenHash: TokenHashUtil.hash(refreshToken) },
    });
    return { acknowledged: true, deletedCount: result.count };
  },
};
import { Prisma } from '@prisma/client';
