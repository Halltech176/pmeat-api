import { runSeeds, SeedTarget } from '../seeds/seed.runner';

const targetArg = process.argv.find((arg) => arg.startsWith('--target='));
const target = (targetArg?.split('=')[1] ?? 'all') as SeedTarget;

void runSeeds(target)
  .then(() => {
    process.stdout.write(`Seed completed successfully: ${target}\n`);
    process.exit(0);
  })
  .catch((error) => {
    process.stderr.write(`Seed failed:\n${error instanceof Error ? error.stack : String(error)}\n`);
    process.exit(1);
  });
