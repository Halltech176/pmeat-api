import fs from 'fs';
import path from 'path';

const root = process.cwd();

function read(relativePath: string): string {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

function assertIncludes(source: string, expected: string, label: string): void {
  if (!source.includes(expected)) {
    throw new Error(`Plop check failed: ${label} is missing "${expected}".`);
  }
}

const plopfile = read('plopfile.js');
const dtoTemplate = read('plop-templates/module/module.dto.hbs');
const controllerTemplate = read('plop-templates/module/module.controller.hbs');

assertIncludes(plopfile, "choices: ['ADMIN', 'SUPERVISOR', 'PM', 'BA', 'LCI']", 'role choices');
assertIncludes(
  plopfile,
  "path: 'prisma/models/{{dashCase name}}.prisma'",
  'modular Prisma model output',
);
assertIncludes(plopfile, "path: 'src/modules/{{dashCase name}}", 'module output');
assertIncludes(dtoTemplate, '}).strict();', 'strict create DTO validation');
assertIncludes(dtoTemplate, '.partial().strict();', 'strict update DTO validation');
assertIncludes(controllerTemplate, 'retrieved successfully.', 'standard response messages');

if (plopfile.includes("'PARTNER'")) {
  throw new Error('Plop check failed: obsolete PARTNER role is still present.');
}
if (plopfile.includes("path: 'prisma/schema.prisma'")) {
  throw new Error('Plop check failed: generator still modifies the root Prisma schema.');
}

process.stdout.write('Plop generator structure check passed.\n');
