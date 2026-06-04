import { ConflictError, NotFoundError } from '../../common/errors/http.errors';
import { RoleNames } from '../../common/constants/app.constants';
import { RoleRepository } from '../roles/role.repository';
import { CreatePermissionDto } from './permission.dto';
import { PermissionRepository } from './permission.repository';

async function roleIdsWithAdmin(roleIds: string[] = []): Promise<string[]> {
  const uniqueIds = [...new Set(roleIds)];
  const adminRole = await RoleRepository.findByName(RoleNames.ADMIN);
  if (!adminRole) throw NotFoundError('ADMIN role does not exist');

  const ids = [...new Set([...uniqueIds, adminRole.id])];
  const count = await RoleRepository.countByIds(ids);
  if (count !== ids.length) throw NotFoundError('One or more roles do not exist');
  return ids;
}

export const PermissionService = {
  getAllPermissions() {
    return PermissionRepository.findAll();
  },
  async getPermissionById(id: string) {
    const permission = await PermissionRepository.findById(id);
    if (!permission) throw NotFoundError('Permission not found');
    return permission;
  },
  async getPermissionByAction(action: string) {
    const permission = await PermissionRepository.findByAction(action);
    if (!permission) throw NotFoundError('Permission not found');
    return permission;
  },
  getPermissionsByModule(module: string) {
    return PermissionRepository.findByModule(module);
  },
  async createPermission(dto: CreatePermissionDto) {
    if (await PermissionRepository.findByAction(dto.action))
      throw ConflictError('Permission already exists');
    const roleIds = await roleIdsWithAdmin(dto.roleIds);
    return PermissionRepository.createWithRoles(dto, roleIds);
  },
};
