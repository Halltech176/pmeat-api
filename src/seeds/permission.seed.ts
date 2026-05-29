import { logger } from '../common/logging/logger';
import { DefaultPermissions } from '../modules/permissions/permission.dto';
import { PermissionRepository } from '../modules/permissions/permission.repository';

export async function seedPermissions(): Promise<void> {
  let created = 0;
  let existing = 0;
  for (const permission of DefaultPermissions) {
    const found = await PermissionRepository.findByAction(permission.action);
    await PermissionRepository.upsertByAction(permission);
    if (found) existing += 1;
    else created += 1;
  }
  logger.info({ created, existing }, 'Permissions seeded');
}
