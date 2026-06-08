import { runSeeds, SeedTarget } from '../seeds/seed.runner';
const targetArg = process.argv.find((arg) => arg.startsWith('--target='));
const target = (targetArg?.split('=')[1] ?? 'all') as SeedTarget;
void runSeeds(target)
  .then(() => {
    console.log(`Seed completed successfully: ${target}`);
    process.exit(0);
  })
  .catch((error) => {
    console.error('Seed failed:');
    console.error(error);
    process.exit(1);
  });
