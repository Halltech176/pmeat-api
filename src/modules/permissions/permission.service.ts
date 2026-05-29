import { ConflictError, NotFoundError } from '../../common/errors/http.errors';
import { CreatePermissionDto } from './permission.dto';
import { PermissionRepository } from './permission.repository';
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
    return PermissionRepository.create(dto);
  },
};
