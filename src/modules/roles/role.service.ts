import { ConflictError, ForbiddenError, NotFoundError } from '../../common/errors/http.errors';
import { RoleName } from '../../common/constants/app.constants';
import { PermissionRepository } from '../permissions/permission.repository';
import { RoleRepository } from './role.repository';

async function assertPermissionsExist(permissionIds: string[] = []): Promise<void> {
  if (permissionIds.length === 0) return;
  const uniqueIds = [...new Set(permissionIds)];
  const count = await PermissionRepository.countByIds(uniqueIds);
  if (count !== uniqueIds.length) throw NotFoundError('One or more permissions do not exist');
}

export const RoleService = {
  getRoles() {
    return RoleRepository.findAll();
  },
  async getRoleById(id: string) {
    const role = await RoleRepository.findById(id);
    if (!role) throw NotFoundError('Role not found');
    return role;
  },
  async getRoleByName(name: RoleName) {
    const role = await RoleRepository.findByName(name);
    if (!role) throw NotFoundError('Role not found');
    return role;
  },
  async createRole(dto: { name: RoleName; description?: string; permissions?: string[] }) {
    if (await RoleRepository.findByName(dto.name)) throw ConflictError('Role already exists');
    await assertPermissionsExist(dto.permissions);
    return RoleRepository.create({
      name: dto.name,
      description: dto.description,
      permissions: dto.permissions,
    });
  },
  async updateRole(id: string, dto: { description?: string }) {
    const existing = await this.getRoleById(id);
    if (existing.isSystem) throw ForbiddenError('System roles cannot be modified');
    const role = await RoleRepository.update(id, dto as never);
    if (!role) throw NotFoundError('Role not found');
    return role;
  },
  async assignPermissionsToRole(id: string, permissionIds: string[]) {
    const existing = await this.getRoleById(id);
    if (existing.isSystem) throw ForbiddenError('System roles cannot be modified');
    await assertPermissionsExist(permissionIds);
    const role = await RoleRepository.addPermissions(id, permissionIds);
    if (!role) throw NotFoundError('Role not found');
    return role;
  },
  async removePermissionsFromRole(id: string, permissionIds: string[]) {
    const existing = await this.getRoleById(id);
    if (existing.isSystem) throw ForbiddenError('System roles cannot be modified');
    const role = await RoleRepository.removePermissions(id, permissionIds);
    if (!role) throw NotFoundError('Role not found');
    return role;
  },
};
