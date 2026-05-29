import { Request, Response, NextFunction } from 'express';
import { ForbiddenError, UnauthorizedError } from '../errors/http.errors';
import { asyncWrapper } from '../utils/app.utils';
import { getCurrentUserRoles } from '../guards/role.guard';
export const authorize = (...requiredPermissions: string[]) =>
  asyncWrapper(async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.currentUser) throw UnauthorizedError();
    const userRoles = await getCurrentUserRoles(req);
    const userPermissions = new Set(
      userRoles.flatMap((role) => role.permissions.map((permission) => permission.action)),
    );
    if (!requiredPermissions.every((permission) => userPermissions.has(permission)))
      throw ForbiddenError('Insufficient permissions');
    next();
  });
