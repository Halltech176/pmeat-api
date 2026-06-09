import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { jwtConfig } from '../../config';
import { UnauthorizedError } from '../errors/http.errors';
import { ErrorCodes } from '../constants/error.codes';
import { AppError } from '../errors/AppError';
import { UserRepository } from '../../modules/users/user.repository';
import { asyncWrapper } from '../utils/app.utils';
export const authenticate = asyncWrapper(
  async (req: Request, _res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) throw UnauthorizedError('Access token required');
    const token = authHeader.split(' ')[1];
    let decoded: { sub: string; role: string; jti: string };
    try {
      decoded = jwt.verify(token, jwtConfig.accessSecret) as {
        sub: string;
        role: string;
        jti: string;
      };
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError)
        throw new AppError('Access token expired', 401, ErrorCodes.TOKEN_EXPIRED);
      throw UnauthorizedError('Invalid access token');
    }
    const user = await UserRepository.findById(decoded.sub);
    if (!user || user.deletedAt || ['inactive', 'suspended'].includes(user.status))
      throw UnauthorizedError('User account is not accessible');
    req.currentUser = user;
    next();
  },
);
