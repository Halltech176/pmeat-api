import { connectDatabase, disconnectDatabase } from '../database/connection';
import { logger } from '../common/logging/logger';
import { seedAdmin } from './admin.seed';
import { seedPermissions } from './permission.seed';
import { seedRegions } from './region.seed';
import { seedRoles } from './role.seed';
import { seedAssessmentTemplates } from './assessment-template.seed';
import { seedLearningResources } from './learning-resource.seed';
import { clearLocalDatabase } from './clear-local-db.seed';



export type SeedTarget =
  | 'regions'
  | 'permissions'
  | 'roles'
  | 'admin'
  | 'assessment-templates'
  | 'learning-resources'
  | 'clear-local'
  | 'all';
    

export async function runSeeds(target: SeedTarget = 'all'): Promise<void> {
  await connectDatabase();
  try {
    if (target === 'clear-local') await clearLocalDatabase();
    if (target === 'regions' || target === 'all') await seedRegions();
    if (target === 'permissions' || target === 'all') await seedPermissions();
    if (target === 'roles' || target === 'all') {
      if (target === 'roles') await seedPermissions();
      await seedRoles();
    }
    if (target === 'admin' || target === 'all') {
      if (target === 'admin') {
        await seedPermissions();
        await seedRoles();
      }
      await seedAdmin();
    }
    if (target === 'assessment-templates' || target === 'all') {
      await seedAssessmentTemplates();
    }
    if (target === 'learning-resources' || target === 'all') {
      await seedLearningResources();
    }
  } catch (err) {
    logger.error({ err }, 'Seed failed');
    throw err;
  } finally {
    await disconnectDatabase();
  }
}
