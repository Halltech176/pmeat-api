# PMEAT API Endpoints and Business Flow

Base path: `/api/v1`

## Conventions

- Protected endpoints require `Authorization: Bearer <access-token>`.
- Mutating endpoints marked idempotent require an `Idempotency-Key` header.
- Access is enforced twice where appropriate: permission checks such as `reports.read`, followed by role or ownership checks.
- Successful JSON responses use:

```json
{
  "success": true,
  "message": "Human-readable outcome.",
  "data": {}
}
```

- Paginated responses place records in `data` and paging information in the top-level `meta`.
- Errors use:

```json
{
  "success": false,
  "error": {
    "code": "FORBIDDEN",
    "message": "Insufficient permissions",
    "statusCode": 403,
    "path": "/api/v1/example",
    "method": "GET",
    "timestamp": "2026-06-12T00:00:00.000Z",
    "correlationId": "uuid"
  }
}
```

- Common list parameters are `page`, `limit`, `search` (or `q`), `sortBy`, and `sortOrder`.
- Dates are ISO 8601 values. Date-range filters use `from` and `to`.
- User role filters accept `role` or `roles.name`; role values are case-insensitive and normalized to canonical values such as `PM`, `LCI`, `BA`, `SUPERVISOR`, and `ADMIN`.

## Service Endpoints

| Method | Endpoint  | Purpose                                    |
| ------ | --------- | ------------------------------------------ |
| GET    | `/health` | Liveness and application metadata.         |
| GET    | `/`       | Service welcome and discovery information. |
| GET    | `/api/v1` | Versioned API discovery information.       |

## Authentication

| Method | Endpoint                     | Purpose                                                               |
| ------ | ---------------------------- | --------------------------------------------------------------------- |
| POST   | `/auth/login`                | Email/password login; returns access and refresh tokens.              |
| POST   | `/auth/login/social`         | Validates a supported social identity and logs in.                    |
| POST   | `/auth/logout`               | Revokes the supplied refresh token.                                   |
| POST   | `/auth/refresh-token`        | Rotates a valid refresh token and returns a new token pair.           |
| POST   | `/auth/forgot-password`      | Requests a password-reset email without disclosing account existence. |
| POST   | `/auth/request-invite-link`  | Reissues an invite link for a still-pending invited user by email.    |
| POST   | `/auth/reset-password`       | Changes a password using a valid reset token.                         |
| GET    | `/auth/invite-status/:token` | Returns whether an invite token is valid, expired, or invalid.        |
| POST   | `/auth/accept-invite`        | Activates an invited account and sets its password/profile.           |
| POST   | `/auth/accept-invite/social` | Accepts an invitation with a supported social identity.               |
| GET    | `/auth/me`                   | Returns the authenticated user, roles, and permissions.               |

## Users and Assignments

| Method | Endpoint                    | Purpose                                                                                               |
| ------ | --------------------------- | ----------------------------------------------------------------------------------------------------- |
| GET    | `/users`                    | Lists users with pagination, search, status, role, region, supervisor, and date filters.              |
| GET    | `/users/stakeholders`       | Lists BA/LCI stakeholders for admins or supervisors, including unassigned supervisor-onboarded users. |
| GET    | `/users/me`                 | Returns the authenticated user's populated profile, permissions, region, supervisor, and assignments. |
| GET    | `/users/:id`                | Returns one user with role and assignment context.                                                    |
| POST   | `/users`                    | Creates a user. Idempotent.                                                                           |
| POST   | `/users/onboard`            | Onboards one or more role-scoped users and sends invitations. Idempotent.                             |
| POST   | `/users/:id/resend-invite`  | Reissues an invitation for an eligible pending user.                                                  |
| PATCH  | `/users/:id`                | Updates editable user details.                                                                        |
| PATCH  | `/users/:id/suspend`        | Suspends access without deleting historical data.                                                     |
| PATCH  | `/users/:id/reactivate`     | Restores an eligible suspended/inactive account.                                                      |
| DELETE | `/users/:id`                | Soft-deletes a user according to service rules.                                                       |
| POST   | `/users/pm-assignments`     | Assigns an LCI or BA to a PM.                                                                         |
| DELETE | `/users/pm-assignments`     | Removes an LCI or BA assignment from a PM.                                                            |
| GET    | `/users/:id/assigned-users` | Lists users assigned under the specified PM.                                                          |
| GET    | `/users/:id/assigned-pms`   | Lists PMs assigned to the specified stakeholder.                                                      |
| POST   | `/users/:id/roles`          | Replaces/assigns the user's roles.                                                                    |
| PATCH  | `/users/:id/supervisor`     | Admin assigns a supervisor.                                                                           |
| DELETE | `/users/:id/supervisor`     | Admin removes a supervisor assignment.                                                                |

### List, search, sort, and group examples

User search checks names, email, phone, organization, location, role name, region name, and
region code. Region filters can use `regionId`, `regionName`, or `regionCode`.

```http
GET /api/v1/users?q=Africa&role=pm&status=active&sortBy=regionName&sortOrder=asc&page=1&limit=20
```

```json
{
  "success": true,
  "message": "Users retrieved successfully.",
  "data": [
    {
      "id": "9efeaf77-7881-45ec-8215-9a73f6588856",
      "firstName": "Ayomide",
      "lastName": "Olajide",
      "email": "ayomide@example.com",
      "status": "active",
      "roles": ["PM"]
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "skip": 0,
    "total": 1,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPrevPage": false
  }
}
```

Use `groupBy=region` for region totals. Group sorting supports `count`, `regionName`, and
`regionCode`; all normal user filters and searches still apply before grouping.

```http
GET /api/v1/users?groupBy=region&role=PM&status=active&sortBy=count&sortOrder=desc
```

```json
{
  "success": true,
  "message": "Users retrieved successfully.",
  "data": [
    {
      "region": {
        "id": "region-uuid",
        "name": "Africa",
        "code": "AFRICA",
        "status": "active"
      },
      "count": 18
    },
    {
      "region": null,
      "count": 2
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "skip": 0,
    "total": 2,
    "totalUsers": 20,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPrevPage": false,
    "groupBy": "region"
  }
}
```

Use `GET /users/stakeholders` when a supervisor needs BA/LCI records rather than direct-report PMs.
Supervisors can read stakeholders they onboarded themselves plus stakeholders assigned to PMs they
supervise. The optional `assigned` flag is evaluated within that visible supervisor scope, so
`assigned=false` returns supervisor-onboarded stakeholders with no PM affiliation under that
supervisor.

```http
GET /api/v1/users/stakeholders?assigned=false&role=BA&page=1&limit=20
```

Supported stakeholder query fields:

- `q`: search first name, last name, email, phone, organization, location, or region fields.
- `role` or `roles.name`: `BA` or `LCI`.
- `status`: `active`, `pending`, `inactive`, `suspended`, or `deleted`.
- `assigned`: `true` or `false`.
- `pmId`: limit to stakeholders visible for one PM. For supervisors, the PM must belong to them.
- `sortBy`: `createdAt`, `firstName`, `lastName`, `email`, `status`, `regionName`, `regionCode`.
- `sortOrder`, `page`, `limit`: same semantics as `GET /users`.

PMs must always have a supervisor. `DELETE /users/:id/supervisor` rejects PM targets; use
`PATCH /users/:id/supervisor` with the replacement `supervisorId` to change supervisors atomically.

## Roles, Permissions, Regions, and Audit

| Method | Endpoint                 | Purpose                                                                                                       |
| ------ | ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| GET    | `/roles`                 | Lists roles.                                                                                                  |
| GET    | `/roles/:id`             | Returns a role and its permissions.                                                                           |
| POST   | `/roles`                 | Creates a role.                                                                                               |
| PATCH  | `/roles/:id`             | Updates a role.                                                                                               |
| POST   | `/roles/:id/permissions` | Adds permissions to a role.                                                                                   |
| DELETE | `/roles/:id/permissions` | Removes permissions from a role.                                                                              |
| GET    | `/permissions`           | Lists/filter permissions.                                                                                     |
| GET    | `/permissions/:id`       | Returns one permission.                                                                                       |
| POST   | `/permissions`           | Creates a permission definition.                                                                              |
| GET    | `/regions`               | Public region list.                                                                                           |
| GET    | `/regions/:id`           | Public region detail.                                                                                         |
| POST   | `/regions`               | Creates a region.                                                                                             |
| PATCH  | `/regions/:id`           | Updates a region.                                                                                             |
| GET    | `/audit-logs`            | Lists audit events with actor, entity, action, and date filters; actor details are populated where available. |

## Assessment Templates

| Method | Endpoint                    | Purpose                                        |
| ------ | --------------------------- | ---------------------------------------------- |
| GET    | `/assessment-templates`     | Lists templates with search/status/pagination. |
| POST   | `/assessment-templates`     | Admin creates a template. Idempotent.          |
| GET    | `/assessment-templates/:id` | Returns a complete template structure.         |

Template lists support filters `status`, `isActive`, `createdById`, and `createdAt`; sortable fields are
`name`, `status`, `isActive`, and `createdAt`. New and cloned templates always start in `DRAFT`,
even when their initial structure is complete.

Templates persist `targetRoles`. For example:

```http
GET /api/v1/assessment-templates?targetRole=BA&status=ACTIVE
```

```http
GET /api/v1/assessment-templates?search=partnership&isActive=true&sortBy=name&sortOrder=asc&page=1&limit=10
```

```json
{
  "success": true,
  "message": "Assessment templates retrieved successfully.",
  "data": [
    {
      "id": "template-uuid",
      "name": "PM Partnership Effectiveness Self-Assessment",
      "description": "Partnership effectiveness self-assessment",
      "isActive": true,
      "createdAt": "2026-06-14T08:00:00.000Z",
      "updatedAt": "2026-06-14T08:00:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "skip": 0,
    "total": 1,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPrevPage": false
  }
}
```

### Template lifecycle and classification thresholds

Draft templates may be incomplete and may change their name, description, thresholds, sections,
questions, options, and scoring configuration. Activate only after editing is complete:

```http
POST /api/v1/assessment-templates/:id/activate
```

Activation requires at least one target role, at least one section, at least one question in every
section, and exactly four valid classification thresholds. `POST /:id/draft` moves an eligible
active template back to `DRAFT`; active or scheduled cycles prevent this transition.

The canonical `classification` values are stable scoring keys and cannot be renamed. Use `name` as
the editable display label and `minPercent` as the editable boundary:

```http
PATCH /api/v1/assessment-templates/:id
Content-Type: application/json

{
  "classificationThresholds": [
    { "classification": "EXCEPTIONAL", "name": "Exceptional", "minPercent": 90 },
    { "classification": "STRONG", "name": "Very Good", "minPercent": 70 },
    { "classification": "DEVELOPING", "name": "Fair", "minPercent": 30 },
    { "classification": "NEEDS_SUPPORT", "name": "Needs Support", "minPercent": 0 }
  ]
}
```

The four canonical keys must appear exactly once before activation/publication. Percentages must be
unique and descend from `EXCEPTIONAL` to `NEEDS_SUPPORT`; `NEEDS_SUPPORT` must start at `0`.
Template-based cycles snapshot these thresholds when created, so later template edits do not alter
existing cycles. Custom draft cycles may edit their own thresholds using
`PATCH /assessment-cycles/:id`; publication applies the same readiness validation.
| PATCH | `/assessment-templates/:id` | Updates template metadata. |
| DELETE | `/assessment-templates/:id` | Deletes an eligible template. |
| POST | `/assessment-templates/:id/activate` | Makes a template available for cycle creation. |
| POST | `/assessment-templates/:id/draft` | Prevents future use without changing existing cycles. |
| POST | `/assessment-templates/:id/clone` | Creates an editable copy. |
| POST | `/assessment-templates/:id/sections` | Adds a section. |
| PATCH | `/assessment-templates/sections/:id` | Updates a section. |
| DELETE | `/assessment-templates/sections/:id` | Deletes a section. |
| POST | `/assessment-templates/sections/:id/questions` | Adds one or more questions with options and scoring metadata. |
| PATCH | `/assessment-templates/questions/:id` | Updates a question/options. |
| DELETE | `/assessment-templates/questions/:id` | Deletes a question. |

Templates support rating, boolean, single-choice, multiple-choice, and text/evidence questions. When a template-based cycle is created, sections, questions, options, and classification thresholds are copied to cycle-owned records. Later template edits do not alter a live or historical cycle.

## Assessment Cycles

| Method | Endpoint                                    | Purpose                                                                              |
| ------ | ------------------------------------------- | ------------------------------------------------------------------------------------ |
| GET    | `/assessment-cycles`                        | Lists cycles with search, status, dates, template, and pagination filters.           |
| GET    | `/assessment-cycles/active/me`              | Returns active cycles/tasks relevant to the current user.                            |
| POST   | `/assessment-cycles`                        | Admin creates a template-based or custom cycle. Idempotent.                          |
| GET    | `/assessment-cycles/:id`                    | Returns cycle configuration, copied structure, participants, and status.             |
| PATCH  | `/assessment-cycles/:id`                    | Updates an editable cycle.                                                           |
| POST   | `/assessment-cycles/:id/publish`            | Publishes a ready cycle and creates participant work.                                |
| POST   | `/assessment-cycles/:id/review`             | Admin closes assessment taking early and moves the cycle to `UNDER_REVIEW`.          |
| POST   | `/assessment-cycles/:id/complete`           | Completes an eligible cycle.                                                         |
| POST   | `/assessment-cycles/:id/cancel`             | Cancels a cycle with a reason.                                                       |
| DELETE | `/assessment-cycles/:id`                    | Deletes an eligible cycle.                                                           |
| POST   | `/assessment-cycles/:id/share`              | Creates/enables a public, read-only preview token and URL.                           |
| DELETE | `/assessment-cycles/:id/share`              | Revokes the public preview token.                                                    |
| GET    | `/public/assessment-cycles/:token`          | Public read-only cycle preview; no assessment responses or private participant data. |
| POST   | `/assessment-cycles/:id/sections`           | Adds a section to an editable custom cycle.                                          |
| PATCH  | `/assessment-cycles/sections/:id`           | Updates a cycle-owned section.                                                       |
| DELETE | `/assessment-cycles/sections/:id`           | Deletes a cycle-owned section.                                                       |
| POST   | `/assessment-cycles/sections/:id/questions` | Adds cycle-owned questions.                                                          |
| PATCH  | `/assessment-cycles/questions/:id`          | Updates a cycle-owned question/options.                                              |
| DELETE | `/assessment-cycles/questions/:id`          | Deletes a cycle-owned question.                                                      |

Cycle lists support status, frequency, creation mode, source template, creator, start/end
date filters, and search over name/description. Sortable fields are `name`, `status`, `frequency`,
`creationMode`, `startDate`, `endDate`, and `createdAt`.

A template-based cycle can assign a different questionnaire to each respondent role:

```json
{
  "name": "Quarterly Partnership Assessment",
  "frequency": "QUARTERLY",
  "creationMode": "TEMPLATE_BASED",
  "startDate": "2026-07-01T00:00:00.000Z",
  "endDate": "2026-07-31T23:59:59.999Z",
  "targetRoles": ["PM", "BA", "LCI"],
  "roleTemplateIds": {
    "PM": "pm-template-uuid",
    "BA": "ba-template-uuid",
    "LCI": "lci-template-uuid"
  }
}
```

Each template is validated against its intended target role and copied into role-tagged,
cycle-owned sections. Attempts expose only questions matching both the attempt audience and the
respondent role. `roleTemplateIds` is the only supported template assignment property;
the stakeholder template is treated as a shared BA/LCI template.

At 09:00 Africa/Lagos each day, the maintenance worker reminds active admins about cycles whose
start date has arrived while they remain in `DRAFT`.

```http
GET /api/v1/assessment-cycles?status=ACTIVE&startDateFrom=2026-04-01T00:00:00.000Z&sortBy=endDate&sortOrder=asc&page=1&limit=10
```

```json
{
  "success": true,
  "message": "Assessment cycles retrieved successfully.",
  "data": [
    {
      "id": "58a489e7-9fcf-4a8e-bb83-a52bdbdc4af0",
      "name": "PMEAT Backend Quarter 2",
      "frequency": "QUARTERLY",
      "status": "ACTIVE",
      "startDate": "2026-04-01T00:00:00.000Z",
      "endDate": "2026-07-01T00:00:00.000Z",
      "reviewEndDate": "2026-07-08T00:00:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "skip": 0,
    "total": 1,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPrevPage": false
  }
}
```

Cycle status normally progresses `DRAFT -> SCHEDULED/ACTIVE -> UNDER_REVIEW -> COMPLETED`. A maintenance worker publishes scheduled cycles when their start date arrives and moves expired active cycles into review. Admins may explicitly publish, start review, complete, or cancel when business needs require it.

## Assessment Attempts and Feedback

| Method | Endpoint                                                   | Purpose                                                                  |
| ------ | ---------------------------------------------------------- | ------------------------------------------------------------------------ |
| POST   | `/assessment-attempts/start`                               | Starts/resumes an eligible self or stakeholder attempt. Idempotent.      |
| GET    | `/assessment-attempts/me`                                  | Lists the current user's attempts/work queue.                            |
| GET    | `/assessment-attempts/me/:id`                              | Returns the user's attempt, questions, saved responses, and next action. |
| PATCH  | `/assessment-attempts/:id/responses`                       | Saves draft answers and evidence.                                        |
| PATCH  | `/assessment-attempts/:id/follow-up-responses/:followUpId` | Answers an AI-generated clarification question.                          |
| POST   | `/assessment-attempts/:id/submit`                          | Validates required answers and permanently submits an attempt.           |
| GET    | `/assessment-attempts/cycle/:id/aggregation`               | Admin/supervisor aggregated feedback for a cycle ID.                     |
| GET    | `/assessment-attempts/cycle/:id/progress`                  | Admin/supervisor completion and participation progress for a cycle ID.   |
| GET    | `/assessment-attempts`                                     | Admin/supervisor attempt list with role/status/cycle/user filters.       |
| GET    | `/assessment-attempts/:id`                                 | Admin/supervisor attempt detail.                                         |

The `:id` in cycle aggregation/progress is an assessment cycle ID, not an attempt ID. PM self-assessment starts when the published cycle is active. Eligible LCI/BA stakeholder feedback starts when their cycle participation/request is active. Submitted attempts are immutable.

Scoring rules:

- Rating: `(selected - minimum) / (maximum - minimum) * 100`.
- Boolean: `true = 100`, `false = 0`.
- Single choice: selected option score divided by the maximum option score.
- Multiple choice: average selected option score divided by the maximum option score.
- Text/evidence: not directly scored; it supports evidence, AI validation, insights, and follow-up questions.
- Competency score: averages normalized question scores by audience.
- Combined score: `40% PM self + 60% stakeholder` when both exist; otherwise the available audience score.
- Classification thresholds are cycle-owned. Recommendations are generated only below the configured recommendation threshold, currently 95%.
- AI enriches narrative analysis, evidence validation, insights, risks, and recommendations. It does not silently replace the deterministic normalized score.

## Supervisor Commentary, Reports, Risks, and Resources

| Method | Endpoint                           | Purpose                                                                                         |
| ------ | ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| GET    | `/reports`                         | Lists reports scoped to admin, supervisor portfolio, or the current PM.                         |
| POST   | `/reports/generate`                | Admin/supervisor generates one final PM report. Idempotent.                                     |
| POST   | `/reports/generate/bulk`           | Admin/supervisor generates reports for multiple PM IDs and returns per-PM outcomes. Idempotent. |
| GET    | `/reports/commentaries`            | Lists supervisor commentary tasks.                                                              |
| PATCH  | `/reports/commentaries/:id`        | Saves a draft or submits commentary using `submit: true`.                                       |
| PATCH  | `/reports/risks/:id/acknowledge`   | Records that an authorized user acknowledged a risk.                                            |
| GET    | `/reports/cycle/:cycleId/pm/:pmId` | Returns one PM's report for a specific cycle.                                                   |
| GET    | `/reports/:id`                     | Returns one accessible report.                                                                  |
| GET    | `/learning-resources`              | Lists/searches the active learning-resource catalog.                                            |
| POST   | `/learning-resources`              | Admin creates a learning resource. Idempotent.                                                  |
| PATCH  | `/learning-resources/:id`          | Admin updates a resource.                                                                       |
| DELETE | `/learning-resources/:id`          | Admin deactivates/removes a resource according to repository rules.                             |

Report generation requires:

1. The cycle is `UNDER_REVIEW` or `COMPLETED`.
2. The PM self-assessment is submitted.
3. Supervisor commentary is submitted, not merely saved as `PENDING`.
4. The caller is an admin or the PM's supervisor and has `reports.generate`.
5. No non-failed report already exists for that PM/cycle.

Missing stakeholder feedback does not prevent a report after the assessment closes. The report uses available submitted evidence, records stakeholder count, and marks data as insufficient where no score can be calculated. A generated report cannot be regenerated; a failed generation can be retried.

The PM-safe response/export hides raw stakeholder answers, evidence objects, and numerical self/stakeholder/combined scores. It retains classifications, summaries, aggregated insights, recommendations, resources, partnership health, and appropriate risk information.

When generation commits, it also commits transactional outbox events for:

- A personalized report-ready email with the PM-safe PDF attached.
- An in-app report-ready notification linking to the report.

The outbox worker runs every 30 seconds, retries failures up to eight times with exponential backoff, and recovers processing locks older than ten minutes. Delivery is at-least-once; provider-level exactly-once delivery is not technically guaranteed after a process crash between provider acceptance and the local completion update.

The same durable outbox pipeline also carries user, authentication, cycle, attempt, audit, email, and notification side effects. Each side effect is stored as an independent event so one failed channel does not replay another channel that already completed.

## Exports

| Method | Endpoint                       | Purpose                                                                                   |
| ------ | ------------------------------ | ----------------------------------------------------------------------------------------- |
| GET    | `/report-exports`              | Lists export jobs accessible to the caller.                                               |
| POST   | `/report-exports`              | Generates a `PDF`, `JSON`, `CSV`, or `XLSX` artifact from a completed report. Idempotent. |
| GET    | `/report-exports/:id`          | Returns export metadata/status.                                                           |
| GET    | `/report-exports/:id/download` | Streams the generated artifact with its filename and content type.                        |

PDF reports include an executive summary, overview cards, competency bars, self/stakeholder comparison for privileged viewers, evidence coverage bars, partnership-health bars, classification and priority charts, competency tables, insights, development actions, and risks. The generated artifact is currently stored in PostgreSQL as bytes; object storage is a recommended production evolution for larger volume and retention needs.

## Workspaces and Analytics

| Method | Endpoint                                 | Purpose                                                                                                                               |
| ------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/workspaces/me`                         | Returns the current user's role-specific work queue, participation, attempts, commentary/report tasks, and unread notification count. |
| GET    | `/analytics/pm/me`                       | PM's latest available report analytics.                                                                                               |
| GET    | `/analytics/pm/self-assessment/:cycleId` | PM-safe analytics derived from the PM's submitted self-assessment for one cycle.                                                      |
| GET    | `/analytics/supervisor/portfolio`        | Supervisor portfolio completion, reports, classifications, and attention areas.                                                       |
| GET    | `/analytics/admin/overview`              | Organization-level cycle, participation, result, classification, and risk overview.                                                   |
| GET    | `/analytics/admin/users`                 | User totals by status/role with `role`, `status`, `regionId`, `from`, and `to` filters.                                               |
| GET    | `/analytics/admin/assessment-flows`      | Global attempt/participation flow totals with cycle, role, audience, status, and date filters.                                        |
| GET    | `/analytics/admin/insights`              | Global classifications, recommendations, risks, and partnership-health insight counts with cycle/PM/date filters.                     |

An empty analytics result means the required result record has not been generated or is outside the caller's scope; a submitted attempt alone does not create the final multi-rater report.

## Notifications

| Method | Endpoint                  | Purpose                                                                                                                   |
| ------ | ------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/notifications`          | Lists the current user's notifications. Supports `search` or `q`, type/entity/read/date filters, sorting, and pagination. |
| PATCH  | `/notifications/read`     | Marks selected notification IDs as read.                                                                                  |
| PATCH  | `/notifications/read-all` | Marks all current-user notifications as read.                                                                             |
| DELETE | `/notifications/:id`      | Deletes one current-user notification.                                                                                    |

## End-to-End Use Case

1. Admin manages regions, roles, permissions, users, supervisor relationships, and PM-to-LCI/BA assignments.
2. Admin activates or clones a template, or creates a custom cycle with cycle-owned sections/questions/options.
3. Admin creates a cycle. Template content and classification thresholds are snapshotted into it.
4. Admin publishes immediately, or the scheduled worker publishes at the start time.
5. Publishing creates participant/work records and sends assignment notifications/emails.
6. PM, LCI, and BA users retrieve `/workspaces/me` or `/assessment-attempts/me`, start attempts, save responses, answer required AI follow-ups, and submit.
7. Daily reminders continue for eligible non-submitted participants until submission or cycle closure.
8. At the end date, the worker moves the cycle to review; admin can start review early.
9. Supervisor reviews aggregated feedback and submits commentary with `submit: true`.
10. Admin/supervisor generates one report or a bulk set. Deterministic scoring runs first; AI enrichment falls back safely if unavailable.
11. Report, competencies, insights, recommendations/resources, partnership health, risks, and outbox events commit atomically.
12. The worker emails the attached PM-safe PDF and saves the PM notification.
13. PM reads `/reports/:id`, `/analytics/pm/me`, or downloads a fresh PDF/JSON/CSV/XLSX export according to permissions.
14. Admin/supervisor uses analytics, progress, audit logs, and risk acknowledgement for governance.

## Operational Recommendations

- Move export files to S3-compatible object storage when report volume or file retention grows; store signed object keys rather than database byte arrays.
- Add an admin outbox operations endpoint/dashboard for failed-event inspection and manual replay.
- Add email-provider idempotency keys where supported to reduce the small duplicate-delivery window inherent in at-least-once processing.
- Monitor outbox age, failed count, reminder failures, report generation duration, AI fallback rate, and PDF size.
- Keep the API and worker processes deployed together; scheduled publishing, reminders, and outbox delivery require an active worker.
- Run `npm run check` locally and in CI. The Husky pre-push hook runs the same gate before any branch is pushed.
