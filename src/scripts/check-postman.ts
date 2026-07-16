import fs from 'fs';
import path from 'path';

const root = process.cwd();
const collectionPath = path.join(root, 'postman', 'PMEAT API.postman_collection.json');
const indexPath = path.join(root, 'postman', 'ENDPOINT_INDEX.md');

if (!fs.existsSync(collectionPath) || !fs.existsSync(indexPath)) {
  throw new Error('Postman artifacts are missing. Run npm run postman:generate.');
}

const collection = JSON.parse(fs.readFileSync(collectionPath, 'utf8')) as {
  item: Array<{ item: unknown[] }>;
};
const requestCount = collection.item.reduce((total, folder) => total + folder.item.length, 0);
if (requestCount < 70) {
  throw new Error(
    `Postman collection contains only ${requestCount} requests; expected at least 70.`,
  );
}

const source = fs.readFileSync(collectionPath, 'utf8');
for (const expected of [
  '/assessment-cycles/:id/close',
  '/assessment-cycles/trash/restore',
  '/assessment-cycles/trash/permanent',
  '/analytics/pm/self-assessment/:cycleId',
  'roleTemplateIds',
  'targetRoles',
  'groupBy',
]) {
  if (!source.includes(expected)) {
    throw new Error(`Postman collection is missing ${expected}.`);
  }
}
for (const deprecated of ['stakeholderFeedbackTemplateId', '"assessmentTemplateId"']) {
  if (source.includes(deprecated)) {
    throw new Error(`Postman collection contains deprecated field ${deprecated}.`);
  }
}

process.stdout.write(`Postman collection check passed (${requestCount} requests).\n`);
