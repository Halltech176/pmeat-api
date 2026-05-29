import { runSeeds, SeedTarget } from '../seeds/seed.runner';
const targetArg = process.argv.find((arg) => arg.startsWith('--target='));
const target = (targetArg?.split('=')[1] ?? 'all') as SeedTarget;
void runSeeds(target)
  .then(() => process.exit(0))
  .catch(() => process.exit(1));
