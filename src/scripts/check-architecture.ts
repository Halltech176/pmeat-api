import fs from 'fs';
import path from 'path';

const sourceRoot = path.resolve(__dirname, '..');
const moduleRoot = path.join(sourceRoot, 'modules');

function sourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(target);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [target] : [];
  });
}

const files = sourceFiles(sourceRoot);
const fileSet = new Set(files.map((file) => path.normalize(file)));
const graph = new Map<string, string[]>();
const violations: string[] = [];

function resolveImport(source: string, specifier: string): string | null {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(source), specifier);
  return (
    [base + '.ts', path.join(base, 'index.ts')]
      .map((candidate) => path.normalize(candidate))
      .find((candidate) => fileSet.has(candidate)) ?? null
  );
}

function moduleName(file: string): string | null {
  const relative = path.relative(moduleRoot, file);
  return relative.startsWith('..') ? null : relative.split(path.sep)[0];
}

for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  const dependencies = [...content.matchAll(/from\s+['"]([^'"]+)['"]/g)]
    .map((match) => resolveImport(file, match[1]))
    .filter((dependency): dependency is string => Boolean(dependency));
  graph.set(path.normalize(file), dependencies);

  const owner = moduleName(file);
  for (const dependency of dependencies) {
    const dependencyOwner = moduleName(dependency);
    const dependencyBase = path.basename(dependency);
    const display = `${path.relative(sourceRoot, file)} -> ${path.relative(sourceRoot, dependency)}`;

    if (
      file.endsWith('.repository.ts') &&
      /\.(service|controller|routes)\.ts$/.test(dependencyBase)
    ) {
      violations.push(`Repository depends on an upper layer: ${display}`);
    }
    if (
      /\.(controller|routes)\.ts$/.test(path.basename(file)) &&
      owner &&
      dependencyOwner &&
      owner !== dependencyOwner
    ) {
      violations.push(`Presentation layer crosses module boundary: ${display}`);
    }
    if (owner === 'outbox' && dependencyOwner && dependencyOwner !== 'outbox') {
      violations.push(`Generic outbox depends on a business module: ${display}`);
    }
    if (
      owner === 'assessment-scoring' &&
      (dependency.includes(`${path.sep}database${path.sep}`) ||
        (dependencyOwner && dependencyOwner !== 'assessment-scoring'))
    ) {
      violations.push(`Scoring domain depends on infrastructure/business modules: ${display}`);
    }
    if (
      file.endsWith('.service.ts') &&
      dependency.includes(`${path.sep}database${path.sep}`) &&
      owner !== 'analytics' &&
      owner !== 'workspaces'
    ) {
      violations.push(`Command service bypasses its repository: ${display}`);
    }
  }
}

const visiting = new Set<string>();
const visited = new Set<string>();
const stack: string[] = [];

function visit(file: string): void {
  if (visiting.has(file)) {
    const start = stack.indexOf(file);
    const cycle = [...stack.slice(start), file]
      .map((item) => path.relative(sourceRoot, item))
      .join(' -> ');
    violations.push(`Static import cycle: ${cycle}`);
    return;
  }
  if (visited.has(file)) return;
  visiting.add(file);
  stack.push(file);
  for (const dependency of graph.get(file) ?? []) visit(dependency);
  stack.pop();
  visiting.delete(file);
  visited.add(file);
}

for (const file of files) visit(path.normalize(file));

if (violations.length) {
  console.error(`Architecture check failed:\n${[...new Set(violations)].join('\n')}`);
  process.exitCode = 1;
} else {
  process.stdout.write('Architecture boundaries and import graph are valid.\n');
}
