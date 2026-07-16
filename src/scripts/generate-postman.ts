import fs from 'fs';
import path from 'path';

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
type Endpoint = {
  folder: string;
  method: Method;
  path: string;
  description: string;
};

const root = process.cwd();
const outputDir = path.join(root, 'postman');

const routers = [
  ['Auth', '/auth', 'src/modules/auth/auth.routes.ts', 'authRoutes'],
  ['Users', '/users', 'src/modules/users/user.routes.ts', 'userRoutes'],
  ['Roles', '/roles', 'src/modules/roles/role.routes.ts', 'roleRoutes'],
  [
    'Permissions',
    '/permissions',
    'src/modules/permissions/permission.routes.ts',
    'permissionRoutes',
  ],
  ['Regions', '/regions', 'src/modules/regions/region.routes.ts', 'regionRoutes'],
  ['Audit Logs', '/audit-logs', 'src/modules/audit-logs/audit-log.routes.ts', 'auditLogRoutes'],
  [
    'Assessment Templates',
    '/assessment-templates',
    'src/modules/assessment-templates/assessment-template.routes.ts',
    'assessmentTemplateRoutes',
  ],
  [
    'Assessment Cycles',
    '/assessment-cycles',
    'src/modules/assessment-cycles/assessment-cycles.routes.ts',
    'assessmentCycleRoutes',
  ],
  [
    'Public Assessment Cycles',
    '/public/assessment-cycles',
    'src/modules/assessment-cycles/assessment-cycles.routes.ts',
    'publicAssessmentCycleRoutes',
  ],
  [
    'Assessment Attempts',
    '/assessment-attempts',
    'src/modules/assessment-attempts/assessment-attempt.routes.ts',
    'assessmentAttemptRoutes',
  ],
  [
    'Notifications',
    '/notifications',
    'src/modules/notifications/notification.routes.ts',
    'notificationRoutes',
  ],
  ['Reports', '/reports', 'src/modules/reports/report.routes.ts', 'reportRoutes'],
  [
    'Learning Resources',
    '/learning-resources',
    'src/modules/reports/report.routes.ts',
    'learningResourceRoutes',
  ],
  ['Report Exports', '/report-exports', 'src/modules/reports/export.routes.ts', 'exportRoutes'],
  ['Workspaces', '/workspaces', 'src/modules/workspaces/workspace.routes.ts', 'workspaceRoutes'],
  ['Analytics', '/analytics', 'src/modules/analytics/analytics.routes.ts', 'analyticsRoutes'],
] as const;

const purpose: Record<string, string> = {
  'GET /users':
    'List users with search, filtering, sorting, pagination, and optional region grouping.',
  'GET /users/stakeholders':
    'List BA and LCI stakeholders for admins or supervisors, including supervisor-onboarded users without a PM yet.',
  'GET /users/:id/affiliations':
    'List a supervisor, PM, BA, or LCI user’s affiliations with role counts, relationship metadata, filtering, sorting, and pagination. Admins can query any supported user; supervisors are limited to their portfolio.',
  'GET /users/me':
    'Return the authenticated user profile with region, supervisor, permissions, and assignment context.',
  'GET /assessment-templates':
    'List reusable questionnaire templates, including role-targeted filtering.',
  'GET /assessment-cycles': 'List assessment-cycle snapshots and lifecycle status.',
  'POST /assessment-cycles': [
    'Create a draft or active cycle.',
    '',
    'Drafts can start lightweight: the UI may send only `name`, `description`, `frequency`, `startDate`, and `endDate` first, then choose `creationMode`, `targetRoles`, and structure later.',
    '',
    '| Property | Required | Notes |',
    '| --- | --- | --- |',
    '| `name` | Yes | Human-readable cycle title. |',
    '| `description` | No | Optional summary for admins. |',
    '| `frequency` | Yes | `QUARTERLY`, `HALF_YEARLY`, `ANNUAL`, or `AD_HOC`. |',
    '| `startDate` | Yes | Assessment start timestamp. |',
    '| `endDate` | Yes | Assessment end timestamp. Must be after `startDate`. |',
    '| `creationMode` | No | Defaults to `TEMPLATE_BASED`. May be changed later while the cycle is still in `DRAFT`. |',
    '| `targetRoles` | No | Optional for drafts. Publish requires valid roles and `PM` must be included. |',
    '| `roleTemplateIds` | No | Needed only for `TEMPLATE_BASED` cycles before publish. |',
    '| `sections` | No | Inline custom structure for `CUSTOM` cycles. |',
    '| `classificationThresholds` / `phiAllocation` / `gradeBands` | No | Custom scoring inputs validated fully at publish time. |',
    '| `reviewEndDate` | No | Defaults to 7 days after `endDate`. |',
    '| `regionIds` | No | Optional regional scope. |',
    '| `frontendUrl` | No | Optional app deep link used in notifications. |',
  ].join('\n'),
  'PATCH /assessment-cycles/:id': [
    'Update a cycle draft or mutable published fields.',
    '',
    'This route is the main draft-authoring step after lightweight creation.',
    '',
    '| Property | Use | Notes |',
    '| --- | --- | --- |',
    '| `creationMode` | Choose `CUSTOM` or `TEMPLATE_BASED` later | Only editable while the cycle is `DRAFT`. |',
    '| `targetRoles` | Add or revise audience later | Drafts may keep this empty until publish validation. |',
    '| `roleTemplateIds` | Attach templates later | Used for `TEMPLATE_BASED` drafts. |',
    '| `name`, `description`, `startDate`, `endDate`, `reviewEndDate` | Basic draft edits | Date validation still applies immediately. |',
    '| `classificationThresholds`, `phiAllocation`, `gradeBands` | Configure scoring | Editable directly only when the effective mode is `CUSTOM`. |',
    '| `regionIds`, `frontendUrl` | Scope and deep-link edits | Safe to defer until later in drafting. |',
  ].join('\n'),
  'POST /assessment-cycles/:id/publish':
    'Validate and publish a draft cycle. This is where the strict rules apply: targetRoles must be valid and include PM, template-based cycles must have roleTemplateIds for every targeted role, custom cycles must have complete sections/questions, thresholds must be valid, and overlaps are rejected.',
  'GET /assessment-cycles/active/me':
    'List active cycles available to the signed-in user based on participation snapshots and pending feedback assignments.',
  'POST /assessment-cycles/:id/sections':
    'Add one draft section. For custom cycles, targetRoles may contain multiple respondent roles and will be expanded into role-specific stored sections.',
  'POST /assessment-cycles/:id/close': 'Close an active assessment cycle.',
  'POST /assessment-attempts/start':
    'Start or resume the eligible PM self-assessment or BA/LCI feedback attempt.',
  'PATCH /assessment-attempts/:id/responses':
    'Save one or more typed answers and return compact next-action navigation.',
  'POST /assessment-attempts/:id/submit': 'Validate completeness and submit an attempt.',
  'POST /reports/generate':
    'Generate one immutable PM result and enqueue durable email, notification, PDF, and audit delivery.',
  'POST /reports/generate/bulk': 'Generate results for up to 100 unique PM IDs.',
  'GET /analytics/pm/self-assessment/:cycleId':
    'Return the authenticated PM’s self-assessment analytics for one cycle.',
  'GET /workspaces/me': 'Return the authenticated user’s role-specific actionable work queue.',
};

const queries: Record<string, Array<[string, string]>> = {
  'GET /users': [
    ['q', 'Search name, email, organization, location, role, region name, or region code.'],
    ['role', 'Case-insensitive role alias: ADMIN, SUPERVISOR, PM, BA, or LCI.'],
    ['roles.name', 'Canonical nested-role filter; equivalent to role.'],
    ['status', 'active, pending, inactive, suspended, or deleted.'],
    ['regionId', 'Filter by region UUID.'],
    ['regionName', 'Filter by region name.'],
    ['regionCode', 'Filter by region code.'],
    ['supervisorId', 'Filter by supervisor UUID.'],
    ['groupBy', 'Set to region for grouped region counts.'],
    [
      'sortBy',
      'createdAt, firstName, lastName, email, status, regionName, regionCode, or count when grouped.',
    ],
    ['sortOrder', 'asc or desc.'],
    ['page', 'Page number; default 1.'],
    ['limit', 'Page size; maximum 100.'],
  ],
  'GET /users/stakeholders': [
    ['q', 'Search stakeholder name, email, organization, location, or region fields.'],
    ['role', 'Case-insensitive stakeholder role alias: BA or LCI.'],
    ['roles.name', 'Canonical nested-role filter; equivalent to role.'],
    ['status', 'active, pending, inactive, suspended, or deleted.'],
    ['assigned', 'true or false within the caller visibility scope.'],
    ['pmId', 'Filter to one visible PM UUID. Supervisors can only use PMs they supervise.'],
    ['sortBy', 'createdAt, firstName, lastName, email, status, regionName, or regionCode.'],
    ['sortOrder', 'asc or desc.'],
    ['page', 'Page number; default 1.'],
    ['limit', 'Page size; maximum 100.'],
  ],
  'GET /users/:id/affiliations': [
    ['search', 'Search affiliated user name, email, organization, location, role, or region.'],
    ['role', 'Case-insensitive role filter: ADMIN, SUPERVISOR, PM, BA, or LCI.'],
    ['roles.name', 'Canonical nested-role filter; equivalent to role.'],
    ['status', 'active, pending, inactive, suspended, or deleted.'],
    ['regionId', 'Filter by region UUID.'],
    ['sortBy', 'createdAt, firstName, lastName, email, status, regionName, or regionCode.'],
    ['sortOrder', 'asc or desc.'],
    ['page', 'Page number; default 1.'],
    ['limit', 'Page size; maximum 100.'],
  ],
  'GET /assessment-templates': [
    ['search', 'Search template name or description.'],
    ['status', 'DRAFT or ACTIVE.'],
    ['targetRole', 'Role contained by the template: PM, BA, or LCI.'],
    ['isActive', 'true or false.'],
    ['createdById', 'Creator UUID.'],
    ['sortBy', 'name, status, targetRoles, isActive, or createdAt.'],
    ['sortOrder', 'asc or desc.'],
    ['page', 'Page number.'],
    ['limit', 'Page size.'],
  ],
  'GET /assessment-cycles': [
    ['search', 'Search cycle name or description.'],
    ['status', 'DRAFT, ACTIVE, or CLOSED.'],
    ['frequency', 'Cycle frequency.'],
    ['creationMode', 'TEMPLATE_BASED or CUSTOM.'],
    ['templateId', 'Find cycles copied from a template snapshot.'],
    ['createdById', 'Creator UUID.'],
    ['regionId', 'Find cycles scoped to one region.'],
    ['targetRoles', 'Comma-separated roles: PM, BA, or LCI. Matches any role by default.'],
    ['roleMatch', 'any (default) or all for targetRoles matching.'],
    [
      'participantIds',
      'Comma-separated user UUIDs. Matches cycles involving any listed PM, stakeholder, or target PM.',
    ],
    ['startDateFrom', 'Start-date lower bound.'],
    ['startDateTo', 'Start-date upper bound.'],
    ['endDateFrom', 'End-date lower bound.'],
    ['endDateTo', 'End-date upper bound.'],
    ['sortBy', 'name, status, frequency, creationMode, startDate, endDate, or createdAt.'],
    ['sortOrder', 'asc or desc.'],
    ['page', 'Page number.'],
    ['limit', 'Page size.'],
  ],
  'GET /notifications': [
    ['q', 'Search notification title or message; search is an alias.'],
    ['type', 'Notification event type.'],
    ['entityType', 'Related entity type.'],
    ['entityId', 'Related entity UUID.'],
    ['read', 'true or false.'],
    ['from', 'ISO-8601 creation lower bound.'],
    ['to', 'ISO-8601 creation upper bound.'],
    ['sortBy', 'createdAt, readAt, or type.'],
    ['sortOrder', 'asc or desc.'],
    ['page', 'Page number.'],
    ['limit', 'Page size.'],
  ],
  'GET /reports': [
    ['assessmentCycleId', 'Cycle UUID.'],
    ['pmId', 'PM UUID.'],
    ['status', 'PENDING, PROCESSING, COMPLETED, or FAILED.'],
    ['sortBy', 'createdAt, generatedAt, or overallScore.'],
    ['sortOrder', 'asc or desc.'],
    ['page', 'Page number.'],
    ['limit', 'Page size.'],
  ],
  'GET /learning-resources': [
    ['search', 'Search resource title, description, or provider.'],
    ['isActive', 'true or false.'],
    ['provider', 'Provider name.'],
    ['competency', 'Competency tag.'],
    ['page', 'Page number.'],
    ['limit', 'Page size.'],
  ],
  'GET /analytics/admin/users': [
    ['regionId', 'Region UUID.'],
    ['role', 'ADMIN, SUPERVISOR, PM, BA, or LCI; case-insensitive.'],
    ['status', 'active, pending, inactive, or suspended.'],
    ['from', 'ISO-8601 creation lower bound.'],
    ['to', 'ISO-8601 creation upper bound.'],
  ],
  'GET /analytics/admin/assessment-flows': [
    ['cycleId', 'Cycle UUID.'],
    ['role', 'Participant role.'],
    ['cycleStatus', 'Cycle lifecycle status.'],
    ['participantStatus', 'PENDING, IN_PROGRESS, or SUBMITTED.'],
    ['reportStatus', 'PENDING, PROCESSING, COMPLETED, or FAILED.'],
    ['from', 'ISO-8601 lower bound.'],
    ['to', 'ISO-8601 upper bound.'],
  ],
  'GET /analytics/admin/insights': [
    ['cycleId', 'Cycle UUID.'],
    ['role', 'Participant role.'],
    ['cycleStatus', 'Cycle lifecycle status.'],
    ['participantStatus', 'PENDING, IN_PROGRESS, or SUBMITTED.'],
    ['reportStatus', 'Report status.'],
    ['from', 'ISO-8601 lower bound.'],
    ['to', 'ISO-8601 upper bound.'],
  ],
};

const bodies: Record<string, unknown> = {
  'POST /auth/login': { email: '{{adminEmail}}', password: '{{adminPassword}}' },
  'POST /users': {
    firstName: 'Ada',
    lastName: 'User',
    email: 'ada.user@example.com',
    regionId: '{{regionId}}',
    roles: ['{{roleId}}'],
  },
  'POST /users/onboard': {
    firstName: 'Pat',
    lastName: 'Manager',
    email: 'pat.manager@example.com',
    regionId: '{{regionId}}',
    roleIds: ['{{pmRoleId}}'],
    supervisorId: '{{supervisorId}}',
    lciIds: ['{{lciId}}'],
  },
  'POST /users/pm-assignments': { pmId: '{{pmId}}', assigneeId: '{{stakeholderId}}' },
  'POST /assessment-templates': {
    name: 'PM Partnership Effectiveness Self-Assessment',
    description: 'Draft role-targeted assessment template.',
    targetRoles: ['PM'],
  },
  'POST /assessment-cycles': {
    name: 'PMEAT Quarter 3 Draft',
    description: 'Lightweight draft created before choosing mode or target roles.',
    frequency: 'QUARTERLY',
    startDate: '2026-07-01T00:00:00.000Z',
    endDate: '2026-09-30T23:59:59.999Z',
    reviewEndDate: '2026-10-07T23:59:59.999Z',
  },
  'PATCH /assessment-cycles/:id': {
    creationMode: 'TEMPLATE_BASED',
    targetRoles: ['PM', 'BA'],
    roleTemplateIds: {
      PM: '{{pmTemplateId}}',
      BA: '{{baTemplateId}}',
    },
  },
  'POST /assessment-cycles/trash/restore': {
    ids: ['{{cycleId}}'],
  },
  'DELETE /assessment-cycles/trash/permanent': {
    ids: ['{{cycleId}}'],
  },
  'POST /assessment-cycles/:id/sections': {
    title: 'Shared Stakeholder Feedback',
    description: 'One payload section reused for both BA and LCI respondents.',
    order: 1,
    audience: 'STAKEHOLDER',
    targetRoles: ['BA', 'LCI'],
    questions: [
      {
        questionText: 'How effectively did the PM coordinate delivery?',
        questionType: 'RATING',
        order: 1,
        scaleSize: 5,
        requiresNarrative: true,
        isRequired: true,
        options: [
          { label: 'Very Poor', value: 'very_poor', score: 1, order: 1 },
          { label: 'Poor', value: 'poor', score: 2, order: 2 },
          { label: 'Average', value: 'average', score: 3, order: 3 },
          { label: 'Good', value: 'good', score: 4, order: 4 },
          { label: 'Excellent', value: 'excellent', score: 5, order: 5 },
        ],
      },
    ],
  },
  'POST /assessment-attempts/start': {
    assessmentCycleId: '{{cycleId}}',
    targetPmId: '{{targetPmId}}',
  },
  'PATCH /assessment-attempts/:id/responses': {
    responses: [
      {
        questionId: '{{questionId}}',
        ratingValue: 5,
        narrativeEvidence: 'A specific result and observable evidence.',
      },
    ],
  },
  'PATCH /reports/commentaries/:id': {
    commentary: 'A specific, evidence-based supervisor review with development context.',
    submit: true,
  },
  'POST /reports/generate': { assessmentCycleId: '{{cycleId}}', pmId: '{{pmId}}' },
  'POST /reports/generate/bulk': {
    assessmentCycleId: '{{cycleId}}',
    pmIds: ['{{pmId}}'],
  },
  'POST /report-exports': { assessmentResultId: '{{reportId}}', format: 'PDF' },
};

function parseEndpoints(): Endpoint[] {
  const endpoints: Endpoint[] = [
    { folder: 'Service', method: 'GET', path: '/health', description: 'Service liveness check.' },
    { folder: 'Service', method: 'GET', path: '/', description: 'Service discovery root.' },
    { folder: 'Service', method: 'GET', path: '', description: 'Versioned API discovery root.' },
  ];
  for (const [folder, prefix, relativeFile, routerName] of routers) {
    const source = fs.readFileSync(path.join(root, relativeFile), 'utf8');
    const expression = new RegExp(
      `${routerName}\\.(get|post|patch|delete)\\(\\s*['"]([^'"]+)['"]`,
      'g',
    );
    for (const match of source.matchAll(expression)) {
      const method = match[1].toUpperCase() as Method;
      const routePath = match[2] === '/' ? '' : match[2];
      const endpointPath = `${prefix}${routePath}`;
      const key = `${method} ${endpointPath}`;
      endpoints.push({
        folder,
        method,
        path: endpointPath,
        description:
          purpose[key] ??
          `${method === 'GET' ? 'Retrieve' : method === 'POST' ? 'Create or execute' : method === 'PATCH' ? 'Update' : 'Delete'} ${endpointPath}. See the PMEAT Postman API documentation for fields, permissions, and business rules.`,
      });
    }
  }
  return endpoints;
}

function postmanPath(value: string): string[] {
  return value
    .split('/')
    .filter(Boolean)
    .map((part) => part.replace(/^:/, '{{').replace(/$/, part.startsWith(':') ? '}}' : ''));
}

function requestItem(endpoint: Endpoint) {
  const key = `${endpoint.method} ${endpoint.path}`;
  const query = (queries[key] ?? []).map(([name, description]) => ({
    key: name,
    value: '',
    description,
    disabled: true,
  }));
  const body = bodies[key];
  const isPublic =
    endpoint.folder === 'Service' ||
    endpoint.folder === 'Public Assessment Cycles' ||
    endpoint.folder === 'Regions' ||
    (endpoint.folder === 'Auth' &&
      endpoint.path !== '/auth/logout' &&
      endpoint.path !== '/auth/me');
  return {
    name: `${endpoint.method} ${endpoint.path || '/api/v1'}`,
    request: {
      method: endpoint.method,
      header:
        endpoint.method === 'GET'
          ? []
          : [
              { key: 'Content-Type', value: 'application/json' },
              {
                key: 'Idempotency-Key',
                value: '{{$guid}}',
                description: 'Required only on routes documented as idempotent.',
                disabled: true,
              },
            ],
      ...(isPublic ? { auth: { type: 'noauth' } } : {}),
      ...(body
        ? {
            body: {
              mode: 'raw',
              raw: JSON.stringify(body, null, 2),
              options: { raw: { language: 'json' } },
            },
          }
        : {}),
      url: {
        raw: `{{apiBaseUrl}}${endpoint.path}${query.length ? '?' : ''}`,
        host: ['{{apiBaseUrl}}'],
        path: postmanPath(endpoint.path),
        query,
      },
      description: endpoint.description,
    },
  };
}

const endpoints = parseEndpoints();
const folders = [...new Set(endpoints.map((endpoint) => endpoint.folder))].map((folder) => ({
  name: folder,
  item: endpoints.filter((endpoint) => endpoint.folder === folder).map(requestItem),
}));

const collection = {
  info: {
    _postman_id: 'f0a7a23f-d304-4c85-a19e-ec86ad4a5b7a',
    name: 'PMEAT API',
    description:
      'Generated from the Express router inventory. Field semantics, response formats, access rules, and end-to-end workflows are documented in .codex-docs/POSTMAN_API_DOCUMENTATION.md.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  auth: {
    type: 'bearer',
    bearer: [{ key: 'token', value: '{{accessToken}}', type: 'string' }],
  },
  event: [
    {
      listen: 'test',
      script: {
        type: 'text/javascript',
        exec: [
          'if (pm.request.url.toString().includes("/auth/login") && pm.response.code === 200) {',
          '  const json = pm.response.json();',
          '  if (json.data?.tokens?.accessToken) pm.environment.set("accessToken", json.data.tokens.accessToken);',
          '  if (json.data?.tokens?.refreshToken) pm.environment.set("refreshToken", json.data.tokens.refreshToken);',
          '}',
        ],
      },
    },
  ],
  variable: [{ key: 'apiBaseUrl', value: 'http://localhost:3000/api/v1' }],
  item: folders,
};

const environment = {
  id: '7ee3ad36-21ee-4da9-af18-8c1c62eb5a7a',
  name: 'PMEAT Local',
  values: [
    ['apiBaseUrl', 'http://localhost:3000/api/v1'],
    ['accessToken', ''],
    ['refreshToken', ''],
    ['adminEmail', 'admin@pmeat.org'],
    ['adminPassword', 'Admin@PMEAT2026!'],
    ['userId', ''],
    ['regionId', ''],
    ['roleId', ''],
    ['pmRoleId', ''],
    ['supervisorId', ''],
    ['lciId', ''],
    ['pmId', ''],
    ['stakeholderId', ''],
    ['targetPmId', ''],
    ['pmTemplateId', ''],
    ['baTemplateId', ''],
    ['lciTemplateId', ''],
    ['cycleId', ''],
    ['attemptId', ''],
    ['questionId', ''],
    ['reportId', ''],
  ].map(([key, value]) => ({ key, value, enabled: true, type: 'default' })),
  _postman_variable_scope: 'environment',
  _postman_exported_at: new Date().toISOString(),
  _postman_exported_using: 'PMEAT generate-postman.ts',
};

fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(
  path.join(outputDir, 'PMEAT API.postman_collection.json'),
  `${JSON.stringify(collection, null, 2)}\n`,
);
fs.writeFileSync(
  path.join(outputDir, 'PMEAT Local.postman_environment.json'),
  `${JSON.stringify(environment, null, 2)}\n`,
);
fs.writeFileSync(
  path.join(outputDir, 'ENDPOINT_INDEX.md'),
  `# PMEAT Generated Endpoint Index\n\nGenerated from Express routers. Total: **${endpoints.length}**.\n\n${endpoints
    .map((endpoint) => `- \`${endpoint.method} /api/v1${endpoint.path}\` - ${endpoint.description}`)
    .join('\n')}\n`,
);

process.stdout.write(`Generated Postman collection with ${endpoints.length} endpoints.\n`);
