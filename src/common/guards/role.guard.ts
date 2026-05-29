import { NextFunction, Request, Response } from 'express';
import { RoleName } from '../constants/app.constants';
import { ForbiddenError, UnauthorizedError } from '../errors/http.errors';
import { asyncWrapper } from '../utils/app.utils';
import { RoleRepository } from '../../modules/roles/role.repository';

export interface CurrentUserPermission {
  id: string;
  action: string;
  description?: string | null;
  module: string;
}

export interface CurrentUserRole {
  id: string;
  name: RoleName;
  permissions: CurrentUserPermission[];
}

export async function getCurrentUserRoles(req: Request): Promise<CurrentUserRole[]> {
  if (req.currentUserRoles) return req.currentUserRoles;
  if (!req.currentUser) throw UnauthorizedError();

  const roleIds = (req.currentUser.roles ?? [])
    .map((role) => {
      if (typeof role === 'string') return role;
      if (role && typeof role === 'object' && 'roleId' in role) return String(role.roleId);
      if (role && typeof role === 'object' && 'id' in role) return String(role.id);
      return undefined;
    })
    .filter((id): id is string => Boolean(id));

  const roles = (await Promise.all(roleIds.map((id) => RoleRepository.findById(id)))).filter(
    Boolean,
  ) as CurrentUserRole[];

  req.currentUserRoles = roles;
  req.currentUserRoleNames = roles.map((role) => role.name);

  return roles;
}

export const requireRoles = (...permittedRoles: RoleName[]) =>
  asyncWrapper(async (req: Request, _res: Response, next: NextFunction) => {
    const roleNames = (await getCurrentUserRoles(req)).map((role) => role.name);
    const matchedRole = roleNames.find((role) => permittedRoles.includes(role));

    if (!matchedRole) throw ForbiddenError('Insufficient role');

    req.currentUserRole = matchedRole;
    next();
  });
