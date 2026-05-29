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
