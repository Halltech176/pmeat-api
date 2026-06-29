# PMEAT API Documentation

This file documents the live API mounted by the backend in `src/app.ts`. It is written to be copied into Postman request descriptions.

## Base URL

- Local: `http://localhost:3000/api/v1`
- Production/testing URL found in repo OpenAPI: `https://pmeat-api-production.up.railway.app/api/v1`

## Global Conventions

### Authentication

- Protected routes require `Authorization: Bearer <accessToken>`.
- If the token is missing, the API returns `401` with `Access token required`.
- Expired access tokens return `401` with code `TOKEN_EXPIRED`.
- Inactive and suspended users cannot use protected routes.

### Common Headers

- `Authorization`: required on protected routes.
- `Content-Type: application/json`: used for JSON requests.
- `X-Correlation-Id`: optional trace header.
- `Idempotency-Key`: optional but supported on selected create/generate routes.

### Response Envelope

Success:

```json
{
  "success": true,
  "message": "Request completed successfully.",
  "data": {},
  "meta": {}
}
```

Error:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "statusCode": 400,
    "details": [],
    "path": "/api/v1/auth/login",
    "method": "POST",
    "timestamp": "2026-06-29T00:00:00.000Z",
    "correlationId": "uuid"
  }
}
```

### Common Status Codes

- `200`: successful read/action/update
- `201`: successful create/start/generate
- `204`: successful delete with no body
- `400`: validation or malformed request
- `401`: unauthenticated / invalid / expired token
- `403`: permission or role denial
- `404`: resource missing or not visible
- `409`: duplicate, overlap, or idempotency conflict
- `422`: business rule violation
- `429`: rate limited

## Roles and Permissions

### System Roles

- `ADMIN`
- `SUPERVISOR`
- `PM`
- `BA`
- `LCI`

### Permission Notes

- Some routes check permission only.
- Some routes check both permission and role.
- When both apply, the caller must satisfy both.

## Shared Enums

### User / Region

- User status: `active`, `pending`, `inactive`, `suspended`, `deleted`
- Region status: `active`, `inactive`

### Assessment

- Cycle frequency: `QUARTERLY`, `HALF_YEARLY`, `ANNUAL`, `AD_HOC`
- Cycle creation mode: `TEMPLATE_BASED`, `CUSTOM`
- Cycle status: `DRAFT`, `SCHEDULED`, `ACTIVE`, `UNDER_REVIEW`, `COMPLETED`, `CANCELLED`
- Template status: `DRAFT`, `ACTIVE`
- Audience: `SELF`, `STAKEHOLDER`
- Attempt status: `IN_PROGRESS`, `SUBMITTED`
- Participant status: `PENDING`, `IN_PROGRESS`, `SUBMITTED`
- Question type: `RATING`, `BOOLEAN`, `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `DROPDOWN`
- Scoring mode: `NONE`, `MANUAL`

### Reporting

- Commentary status: `PENDING`, `SUBMITTED`
- Report/export status: `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`
- Export format: `JSON`, `CSV`, `XLSX`, `PDF`
- Classification: `EXCEPTIONAL`, `STRONG`, `DEVELOPING`, `NEEDS_SUPPORT`, runtime fallback `INSUFFICIENT_DATA`

## Reusable Request Schemas

### UUID Path Params

- `id`: resource UUID
- `cycleId`: assessment cycle UUID
- `pmId`: partnership manager UUID
- `followUpId`: AI follow-up UUID
- `token`: invite/public-share token; public cycle token must be exactly 64 chars

### Pagination / Sorting Queries

Supported only on endpoints that mention them:

- `page`: string integer, example `1`
- `limit`: string integer
- `search` or `q`: text search
- `sortBy`: endpoint-specific field
- `sortOrder` or `order`: `asc` or `desc`

### Password Rules

Any route accepting a password uses these rules:

- minimum 8 characters
- at least one lowercase letter
- at least one uppercase letter
- at least one number
- at least one special character

### Assessment Question Object

Use this structure anywhere the API accepts template or cycle questions.

| Field | Type | Required | Description / Rules |
| --- | --- | --- | --- |
| `questionText` | string | Yes | 2 to 500 chars |
| `description` | string or null | No | 3 to 500 chars when present |
| `helpText` | string or null | No | 3 to 500 chars when present |
| `narrativePrompt` | string or null | No | 3 to 500 chars when present |
| `requiresNarrative` | boolean | No | Whether narrative evidence is required |
| `questionType` | enum | Yes | `RATING`, `BOOLEAN`, `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `DROPDOWN` |
| `scoringMode` | enum | No | Defaults to `MANUAL` |
| `isRequired` | boolean | No | Defaults to `true` |
| `order` | integer | Yes | Positive integer; must be sequential in the section |
| `scaleSize` | integer | Conditional | Required for `RATING`, not allowed on others |
| `trueOptionValue` | string | Conditional | Required for `BOOLEAN`, not allowed on others |
| `options` | array | Yes for scoreable questions | Option order must be unique and sequential |

### Assessment Question Option Object

| Field | Type | Required | Description / Rules |
| --- | --- | --- | --- |
| `label` | string | Yes | 2 to 120 chars |
| `value` | string | No | 1 to 80 chars; if omitted, backend normalizes from `label` |
| `score` | number | Yes | Numeric manual score |
| `order` | integer | Yes | Positive integer |

Question rules:

- `RATING`: `scaleSize` required, minimum `2`, and `options.length` must equal `scaleSize`.
- `BOOLEAN`: exactly 2 options, and `trueOptionValue` must match one option value.
- `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `DROPDOWN`: at least 2 options.
- `minScore`, `maxScore`, `minLabel`, `maxLabel` are no longer supported and should not be used.

### Assessment Section Object

| Field | Type | Required | Description / Rules |
| --- | --- | --- | --- |
| `title` | string | Yes | 2 to 120 chars |
| `description` | string or null | No | 3 to 500 chars when present |
| `order` | integer | Yes | Positive integer; must be sequential with no gaps |
| `questions` | array | No | Question order must be unique and sequential |

### Template / Cycle Scoring Config

#### `classificationThresholds`

Array of up to 4 objects:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `classification` | enum | Yes | `EXCEPTIONAL`, `STRONG`, `DEVELOPING`, `NEEDS_SUPPORT` |
| `name` | string | No | Label override |
| `minPercent` | number | Yes | 0 to 100 |

Publishable/final rules:

- all 4 classifications must exist exactly once
- each `minPercent` must be unique
- thresholds must descend in this order: `EXCEPTIONAL > STRONG > DEVELOPING > NEEDS_SUPPORT`
- `NEEDS_SUPPORT.minPercent` must be `0`

#### `phiAllocation`

```json
{
  "LCI": 40,
  "BA": 30,
  "PM": 30
}
```

Rules:

- `LCI`, `BA`, and `PM` are all required
- each value must be `0` to `100`
- total must equal exactly `100`

#### `gradeBands`

Array of objects:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `minScore` | number | Yes | 0 to 100 |
| `maxScore` | number | Yes | 0 to 100 |
| `grade` | string | Yes | Unique |
| `label` | string | Yes | 2 to 120 chars |

Rules:

- lowest `minScore` must be `0`
- highest `maxScore` must be `100`
- no overlaps
- no gaps larger than `0.01`
- `minScore` must be less than or equal to `maxScore`

## Infrastructure

### GET `/health`

- Auth: Public
- Description: Service liveness check.
- Query: none
- Body: none

### GET `/`

- Auth: Public
- Description: Root service discovery endpoint.
- Query: none
- Body: none

### GET `/api/v1`

- Auth: Public
- Description: Versioned API discovery endpoint.
- Query: none
- Body: none

## Auth

### POST `/auth/login`

- Auth: Public
- Rate limited: Yes
- Description: Email/password login.

Body:

| Field | Type | Required | Description / Rules |
| --- | --- | --- | --- |
| `email` | string | Yes | Valid email, normalized to lowercase |
| `password` | string | Yes | Non-empty string |

Rules:

- pending users must accept invite first
- inactive and suspended users cannot log in
- locked users may receive a lockout message

### POST `/auth/login/social`

- Auth: Public
- Rate limited: Yes
- Description: Social login.

Body:

| Field | Type | Required | Description / Rules |
| --- | --- | --- | --- |
| `provider` | enum | Yes | `GOOGLE` or `LINKEDIN` |
| `idToken` | string | Yes | Minimum 20 chars |

Rules:

- provider email must be verified
- provider/client configuration must match backend env

### POST `/auth/logout`

- Auth: Protected
- Description: Revoke one refresh token.

Body:

| Field | Type | Required |
| --- | --- | --- |
| `refreshToken` | string | Yes |

### POST `/auth/refresh-token`

- Auth: Public
- Description: Rotate refresh token and issue a new token pair.

Body:

| Field | Type | Required |
| --- | --- | --- |
| `refreshToken` | string | Yes |

### POST `/auth/forgot-password`

- Auth: Public
- Rate limited: Yes
- Description: Request password reset.

Body:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `email` | string | Yes | Valid email |
| `frontendUrl` | string | No | Optional frontend reset URL |

Rules:

- silent success is returned even if email does not exist

### POST `/auth/request-invite-link`

- Auth: Public
- Rate limited: Yes
- Description: Re-request invite link for pending users.

Body:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `email` | string | Yes | Valid email |
| `frontendUrl` | string | No | Optional frontend invite URL |

Rules:

- silent success is returned
- only pending non-admin users are expected to receive the link

### GET `/auth/invite-status/:token`

- Auth: Public
- Rate limited: Yes
- Description: Check whether an invite token is valid/usable.

Path params:

| Field | Required | Rules |
| --- | --- | --- |
| `token` | Yes | Exactly 64 characters |

### POST `/auth/reset-password`

- Auth: Public
- Rate limited: Yes
- Description: Reset password with a password reset token.

Body:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `token` | string | Yes | Reset token |
| `password` | string | Yes | Must satisfy password rules |

### POST `/auth/accept-invite`

- Auth: Public
- Description: Accept invite using password flow.

Body:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `token` | string | Yes | Invite token |
| `password` | string | Yes | Must satisfy password rules |
| `firstName` | string | No | Valid person name |
| `lastName` | string | No | Valid person name |
| `frontendUrl` | string | No | Optional frontend deep link |

### POST `/auth/accept-invite/social`

- Auth: Public
- Rate limited: Yes
- Description: Accept invite using a social provider.

Body:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `token` | string | Yes | Invite token |
| `provider` | enum | Yes | `GOOGLE` or `LINKEDIN` |
| `idToken` | string | Yes | Minimum 20 chars |
| `frontendUrl` | string | No | Optional frontend deep link |

### GET `/auth/me`

- Auth: Protected
- Description: Return authenticated user bootstrap payload.
- Query: none
- Body: none

## Users

### GET `/users/me`

- Auth: Protected
- Description: Return current authenticated user profile.

### GET `/users`

- Auth: Protected
- Permission: `users.read`
- Description: List users.

Query:

| Field | Required | Description / Rules |
| --- | --- | --- |
| `q` | No | Search name, email, organization, location, role, region name, or region code |
| `role` | No | Alias for `roles.name`; `ADMIN`, `SUPERVISOR`, `PM`, `BA`, `LCI` |
| `roles.name` | No | Canonical role filter |
| `status` | No | `active`, `pending`, `inactive`, `suspended`, `deleted` |
| `regionId` | No | Region UUID |
| `regionName` | No | Region name |
| `regionCode` | No | Region code |
| `supervisorId` | No | Supervisor UUID |
| `groupBy` | No | Only `region` |
| `sortBy` | No | `createdAt`, `firstName`, `lastName`, `email`, `status`, `regionName`, `regionCode`, `count` when grouped |
| `sortOrder` | No | `asc` or `desc` |
| `page` | No | Page number |
| `limit` | No | Max 100 |

### GET `/users/scoped`

- Auth: Protected
- Permission: `users.read`
- Description: List users using the caller's visibility scope.
- Query: same patterns as `GET /users`

### GET `/users/stakeholders`

- Auth: Protected
- Permission: `users.read`
- Roles: `ADMIN`, `SUPERVISOR`
- Description: List stakeholder users (`BA`, `LCI`).

Query:

| Field | Required | Description / Rules |
| --- | --- | --- |
| `q` | No | Search stakeholder name, email, organization, location, or region |
| `role` | No | `BA` or `LCI` |
| `roles.name` | No | Canonical role filter |
| `status` | No | User status |
| `assigned` | No | `true` or `false` |
| `pmId` | No | PM UUID; supervisors can only use PMs they supervise |
| `sortBy` | No | `createdAt`, `firstName`, `lastName`, `email`, `status`, `regionName`, `regionCode` |
| `sortOrder` | No | `asc` or `desc` |
| `page` | No | Page number |
| `limit` | No | Max 100 |

### GET `/users/:id`

- Auth: Protected
- Permission: `users.read`
- Description: Get user by ID.
- Path params: `id`
- Rules: visibility is policy-scoped; inaccessible users may return `404`

### POST `/users`

- Auth: Protected
- Permission: `users.create`
- Idempotency: supported
- Description: Create a user directly.

Body:

| Field | Type | Required | Description / Rules |
| --- | --- | --- | --- |
| `firstName` | string | Yes | Person name |
| `lastName` | string | Yes | Person name |
| `email` | string | Yes | Valid email, lowercase |
| `password` | string | No | If provided, must satisfy password rules |
| `phoneNumber` | string | No | Valid phone format |
| `organizationName` | string | No | Label value |
| `location` | string | No | Label value |
| `roles` | string[] | No | Array of role UUIDs |
| `regionId` | string | Yes | Region UUID |
| `supervisorId` | string | No | Supervisor UUID |
| `status` | enum | No | User status |

### POST `/users/onboard`

- Auth: Protected
- Permission: `users.onboard`
- Roles: `ADMIN`, `SUPERVISOR`, `PM`
- Idempotency: supported
- Description: Invite/onboard one or many users.

Body:

- Accepts either a single object or an array of up to 100 objects.

Per item fields:

| Field | Type | Required | Description / Rules |
| --- | --- | --- | --- |
| `email` | string | Yes | Valid email |
| `roleId` | string | Conditional | Required if `roleIds` omitted |
| `roleIds` | string[] | Conditional | Minimum 1; if used, only one role is allowed |
| `firstName` | string | Conditional | Required for non-LCI onboarding flows |
| `lastName` | string | Conditional | Required for non-LCI onboarding flows |
| `phoneNumber` | string | No | Valid phone |
| `organizationName` | string | Conditional | Required for LCI onboarding |
| `location` | string | No | Label value |
| `regionId` | string | Conditional | Optional for BA; may inherit from onboarder |
| `supervisorId` | string | No | Optional explicit supervisor |
| `pmId` | string | No | PM UUID for stakeholder onboarding/assignment context |
| `lciIds` | string[] | No | Related LCI IDs when applicable |
| `frontendUrl` | string | No | Optional invite frontend URL |

Rules:

- either `roleId` or `roleIds` is required
- if `roleIds` is used, only one role is allowed
- if both are supplied, `roleIds` must include `roleId`
- duplicate emails in the same payload are rejected
- supervisors can onboard only `PM`, `BA`, `LCI` inside their region
- PMs can onboard only `BA`, `LCI` inside their region
- when supervisor/PM omits `regionId`, the onboarded user inherits the onboarder's region

### POST `/users/:id/resend-invite`

- Auth: Protected
- Permission: `users.onboard`
- Roles: `ADMIN`, `SUPERVISOR`, `PM`
- Description: Resend invite for an onboarded user.
- Path params: `id`

Body:

| Field | Type | Required |
| --- | --- | --- |
| `frontendUrl` | string | No |

### PATCH `/users/:id`

- Auth: Protected
- Permission: `users.update`
- Description: Update editable profile fields.
- Path params: `id`

Body:

| Field | Type | Required |
| --- | --- | --- |
| `firstName` | string | No |
| `lastName` | string | No |
| `phoneNumber` | string | No |
| `organizationName` | string | No |
| `location` | string | No |
| `avatar` | string | No |

### PATCH `/users/:id/suspend`

- Auth: Protected
- Permission: `users.update`
- Description: Suspend a user.
- Path params: `id`

### PATCH `/users/:id/reactivate`

- Auth: Protected
- Permission: `users.update`
- Description: Reactivate a suspended/inactive user.
- Path params: `id`

### POST `/users/pm-assignments`

- Auth: Protected
- Permission: `users.assignPm`
- Roles: `ADMIN`, `SUPERVISOR`
- Description: Assign one BA/LCI to one PM.

Body:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `pmId` | string | Yes | Must belong to a `PM` user |
| `assigneeId` | string | Yes | Must belong to a `BA` or `LCI` user |

Rules:

- a PM cannot be assigned to themselves
- supervisors can only manage PMs they supervise

### DELETE `/users/pm-assignments`

- Auth: Protected
- Permission: `users.assignPm`
- Roles: `ADMIN`, `SUPERVISOR`
- Description: Remove a PM assignment.
- Body: same as `POST /users/pm-assignments`

### DELETE `/users/:id`

- Auth: Protected
- Permission: `users.delete`
- Description: Soft-delete a user.
- Path params: `id`

### GET `/users/:id/assigned-users`

- Auth: Protected
- Permission: `users.read`
- Roles: `ADMIN`, `SUPERVISOR`, `PM`
- Description: List BA/LCI users assigned to the PM/user.
- Path params: `id`

### GET `/users/:id/assigned-pms`

- Auth: Protected
- Permission: `users.read`
- Roles: `ADMIN`, `SUPERVISOR`, `PM`
- Description: List PMs assigned to the stakeholder/user.
- Path params: `id`

### POST `/users/:id/roles`

- Auth: Protected
- Permission: `roles.manage`
- Description: Replace/assign roles for a user.
- Path params: `id`

Body:

| Field | Type | Required |
| --- | --- | --- |
| `roleIds` | string[] | Yes |

### PATCH `/users/:id/supervisor`

- Auth: Protected
- Permission: `users.assignSupervisor`
- Roles: `ADMIN`
- Description: Assign supervisor to a PM.
- Path params: `id`

Body:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `supervisorId` | string | Yes | Must belong to a `SUPERVISOR` user |

Rules:

- only PM users can be assigned to supervisors

### DELETE `/users/:id/supervisor`

- Auth: Protected
- Permission: `users.assignSupervisor`
- Roles: `ADMIN`
- Description: Remove supervisor assignment from a PM.
- Path params: `id`

## Roles

### GET `/roles`

- Auth: Protected
- Description: List roles.

### GET `/roles/:id`

- Auth: Protected
- Description: Get role by ID.
- Path params: `id`

### POST `/roles`

- Auth: Protected
- Permission: `roles.manage`
- Description: Create a role.

Body:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | enum | Yes | `ADMIN`, `SUPERVISOR`, `PM`, `BA`, `LCI` |
| `description` | string | No | Role description |
| `permissions` | string[] | No | Permission UUIDs |

### PATCH `/roles/:id`

- Auth: Protected
- Permission: `roles.manage`
- Description: Update role description.
- Path params: `id`

Body:

| Field | Type | Required |
| --- | --- | --- |
| `description` | string | No |

### POST `/roles/:id/permissions`

- Auth: Protected
- Permission: `roles.manage`
- Description: Add permissions to a role.
- Path params: `id`

Body:

| Field | Type | Required |
| --- | --- | --- |
| `permissionIds` | string[] | Yes |

### DELETE `/roles/:id/permissions`

- Auth: Protected
- Permission: `roles.manage`
- Description: Remove permissions from a role.
- Path params: `id`
- Body: same as `POST /roles/:id/permissions`

## Permissions

### GET `/permissions`

- Auth: Protected
- Permission: `permissions.manage`
- Description: List permissions.

Query:

| Field | Required | Description |
| --- | --- | --- |
| `module` | No | Filter by permission module |

### POST `/permissions`

- Auth: Protected
- Permission: `permissions.manage`
- Description: Create a permission.

Body:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `action` | string | Yes | Pattern: `module.action`, lowercase letters/numbers/hyphen only |
| `description` | string | No | 3 to 500 chars |
| `module` | string | Yes | Lowercase letters/numbers/hyphen only |
| `roleIds` | string[] | No | Related role UUIDs |

### GET `/permissions/:id`

- Auth: Protected
- Permission: `permissions.manage`
- Description: Get permission by ID.
- Path params: `id`

## Regions

### GET `/regions`

- Auth: Public
- Description: List regions.

### GET `/regions/:id`

- Auth: Public
- Description: Get region by ID.
- Path params: `id`

### POST `/regions`

- Auth: Protected
- Permission: `regions.manage`
- Description: Create a region.

Body:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `name` | string | Yes | Label |
| `code` | string | Yes | 2 to 12 chars, uppercase, letters/numbers/`-`/`_` only |
| `isDefault` | boolean | No | Default region flag |
| `status` | enum | No | `active` or `inactive` |

### PATCH `/regions/:id`

- Auth: Protected
- Permission: `regions.manage`
- Description: Update a region.
- Path params: `id`
- Body: any subset of the create fields

## Audit Logs

### GET `/audit-logs`

- Auth: Protected
- Permission: `audit.read`
- Description: List audit logs.
- Query: standard list query schema (`page`, `limit`, search/sort filters as supported by controller)

## Assessment Templates

### GET `/assessment-templates`

- Auth: Protected
- Permission: `assessmentTemplate.read`
- Description: List templates.

Query:

| Field | Required | Description / Rules |
| --- | --- | --- |
| `search` | No | Search name or description |
| `status` | No | `DRAFT` or `ACTIVE` |
| `targetRole` | No | `PM`, `BA`, or `LCI` |
| `isActive` | No | `true` or `false` |
| `createdById` | No | Creator UUID |
| `sortBy` | No | `name`, `status`, `isActive`, `createdAt`, `updatedAt` |
| `sortOrder` / `order` | No | `asc` or `desc` |
| `page` | No | Page number |
| `limit` | No | Page size |

### POST `/assessment-templates`

- Auth: Protected
- Permission: `assessmentTemplate.create`
- Roles: `ADMIN`
- Idempotency: supported
- Description: Create a template.

Body:

| Field | Type | Required | Description / Rules |
| --- | --- | --- | --- |
| `name` | string | Yes | 2 to 120 chars |
| `description` | string | No | 3 to 500 chars |
| `targetRoles` | string[] | No | Up to 3 from `PM`, `BA`, `LCI` |
| `classificationThresholds` | array | No | See reusable schema |
| `phiAllocation` | object | No | See reusable schema |
| `gradeBands` | array | No | See reusable schema |
| `sections` | array | No | See reusable section schema |

Rules:

- section order must be unique and sequential
- question order must be unique and sequential inside each section

### GET `/assessment-templates/:id`

- Auth: Protected
- Permission: `assessmentTemplate.read`
- Description: Get template by ID.
- Path params: `id`

### PATCH `/assessment-templates/:id`

- Auth: Protected
- Permission: `assessmentTemplate.update`
- Roles: `ADMIN`
- Description: Update template fields.
- Path params: `id`
- Body: any subset of create fields

Rules:

- if `sections` is sent, it must contain at least one section
- order rules remain enforced

### DELETE `/assessment-templates/:id`

- Auth: Protected
- Permission: `assessmentTemplate.delete`
- Roles: `ADMIN`
- Description: Delete template.
- Path params: `id`

### POST `/assessment-templates/:id/activate`

- Auth: Protected
- Permission: `assessmentTemplate.activate`
- Roles: `ADMIN`
- Description: Move template to `ACTIVE`.
- Path params: `id`

### POST `/assessment-templates/:id/draft`

- Auth: Protected
- Permission: `assessmentTemplate.deactivate`
- Roles: `ADMIN`
- Description: Move template back to `DRAFT`.
- Path params: `id`

### POST `/assessment-templates/:id/deactivate`

- Auth: Protected
- Permission: `assessmentTemplate.deactivate`
- Roles: `ADMIN`
- Description: Alias of draft/deactivate flow.
- Path params: `id`

### POST `/assessment-templates/:id/clone`

- Auth: Protected
- Permission: `assessmentTemplate.clone`
- Roles: `ADMIN`
- Description: Clone a template.
- Path params: `id`

### POST `/assessment-templates/:id/sections`

- Auth: Protected
- Permission: `assessmentTemplate.update`
- Roles: `ADMIN`
- Description: Add a section to a template.
- Path params: `id`
- Body: reusable section object

### PATCH `/assessment-templates/sections/:id`

- Auth: Protected
- Permission: `assessmentTemplate.update`
- Roles: `ADMIN`
- Description: Update a template section.
- Path params: `id`

Body:

| Field | Type | Required |
| --- | --- | --- |
| `title` | string | No |
| `description` | string or null | No |
| `order` | integer | No |

### DELETE `/assessment-templates/sections/:id`

- Auth: Protected
- Permission: `assessmentTemplate.delete`
- Roles: `ADMIN`
- Description: Delete a template section.
- Path params: `id`

### POST `/assessment-templates/sections/:id/questions`

- Auth: Protected
- Permission: `assessmentTemplate.update`
- Roles: `ADMIN`
- Description: Add one or many questions to a template section.
- Path params: `id`
- Body: one reusable question object or an array of them

### PATCH `/assessment-templates/questions/:id`

- Auth: Protected
- Permission: `assessmentTemplate.update`
- Roles: `ADMIN`
- Description: Update a template question.
- Path params: `id`

Body:

- Any subset of the reusable question fields.
- If `questionType` is changed, its matching option rules are revalidated.

### DELETE `/assessment-templates/questions/:id`

- Auth: Protected
- Permission: `assessmentTemplate.delete`
- Roles: `ADMIN`
- Description: Delete a template question.
- Path params: `id`

## Assessment Cycles

### GET `/assessment-cycles`

- Auth: Protected
- Permission: `assessmentCycle.read`
- Description: List cycles.

Query:

| Field | Required | Description |
| --- | --- | --- |
| `search` | No | Search cycle name or description |
| `status` | No | Cycle status |
| `frequency` | No | Cycle frequency |
| `creationMode` | No | `TEMPLATE_BASED` or `CUSTOM` |
| `templateId` | No | Source template UUID |
| `createdById` | No | Creator UUID |
| `regionId` | No | Region UUID |
| `startDateFrom` | No | ISO datetime lower bound |
| `startDateTo` | No | ISO datetime upper bound |
| `endDateFrom` | No | ISO datetime lower bound |
| `endDateTo` | No | ISO datetime upper bound |
| `sortBy` | No | `name`, `status`, `frequency`, `creationMode`, `startDate`, `endDate`, `createdAt` |
| `sortOrder` | No | `asc` or `desc` |
| `page` | No | Page number |
| `limit` | No | Page size |

### GET `/assessment-cycles/active/me`

- Auth: Protected
- Permission: `assessmentCycle.read`
- Description: Active cycles available to the current user.

Rules:

- based on participation snapshots and pending stakeholder feedback assignments

### POST `/assessment-cycles`

- Auth: Protected
- Permission: `assessmentCycle.create`
- Roles: `ADMIN`
- Idempotency: supported
- Description: Create a cycle draft or immediate active/publishable cycle.

Body:

| Field | Type | Required | Description / Rules |
| --- | --- | --- | --- |
| `name` | string | Yes | Cycle title |
| `description` | string | No | Summary |
| `frequency` | enum | Yes | Cycle frequency |
| `startDate` | datetime | Yes | Must be before `endDate` |
| `endDate` | datetime | Yes | Cannot be in the past |
| `creationMode` | enum | No | Defaults to `TEMPLATE_BASED` |
| `roleTemplateIds` | object | No | For template-based cycles only |
| `frontendUrl` | string | No | Optional app deep link |
| `classificationThresholds` | array | No | Custom cycles only |
| `phiAllocation` | object | No | Custom cycles only |
| `gradeBands` | array | No | Custom cycles only |
| `sections` | array | No | Custom cycles only |
| `reviewEndDate` | datetime | No | Must be after `endDate` |
| `regionIds` | string[] | No | Optional region scope, unique UUIDs, max 100 |
| `targetRoles` | string[] | No | Optional in draft; publish later requires `PM` included |
| `status` | enum | No | `DRAFT` or `ACTIVE` |

Rules:

- `TEMPLATE_BASED` cycles cannot include inline `sections`, `classificationThresholds`, `phiAllocation`, or `gradeBands`
- `CUSTOM` cycles cannot include `roleTemplateIds`
- `targetRoles` must be unique
- custom section order must be unique and sequential inside each audience/target role group
- immediate `ACTIVE` creation only works if the payload is already publishable

### GET `/assessment-cycles/:id`

- Auth: Protected
- Permission: `assessmentCycle.read`
- Description: Get cycle by ID.
- Path params: `id`

### PATCH `/assessment-cycles/:id`

- Auth: Protected
- Permission: `assessmentCycle.update`
- Roles: `ADMIN`
- Description: Update a cycle.
- Path params: `id`
- Body: any subset of create fields except `sections`

Rules:

- completed cycles cannot be updated
- cancelled cycles cannot be updated
- only `DRAFT` cycles can update `creationMode`
- `ACTIVE` cycles cannot update `classificationThresholds`, `creationMode`, `targetRoles`, `startDate`, or `regionIds`
- `UNDER_REVIEW` cycles cannot update `startDate`, `endDate`, `classificationThresholds`, `creationMode`, `targetRoles`, `reviewEndDate`, or `regionIds`
- `endDate` cannot be in the past
- `reviewEndDate`, when provided, must be after `endDate`

### POST `/assessment-cycles/:id/publish`

- Auth: Protected
- Permission: `assessmentCycle.publish`
- Roles: `ADMIN`
- Description: Publish a draft cycle.
- Path params: `id`

Rules:

- only `DRAFT` cycles can be published
- cycle `endDate` must not have passed
- `targetRoles` must contain only assessable roles and must include `PM`
- template-based cycles must have a valid active template for each targeted role
- custom cycles must have complete sections/questions for each targeted role
- PM targeting requires `SELF` sections
- BA/LCI targeting requires `STAKEHOLDER` sections
- scoring configs must be publishable/valid
- overlapping cycles for the same scope are rejected
- result status becomes `SCHEDULED`, `ACTIVE`, or `UNDER_REVIEW` based on dates

### POST `/assessment-cycles/:id/cancel`

- Auth: Protected
- Permission: `assessmentCycle.cancel`
- Roles: `ADMIN`
- Description: Cancel a cycle.
- Path params: `id`

Body:

| Field | Type | Required |
| --- | --- | --- |
| `cancellationReason` | string | No |

Rules:

- only `DRAFT`, `SCHEDULED`, or `ACTIVE` cycles can be cancelled

### POST `/assessment-cycles/:id/complete`

- Auth: Protected
- Permission: `assessmentCycle.complete`
- Roles: `ADMIN`
- Description: Mark an under-review cycle completed.
- Path params: `id`

Rules:

- only `UNDER_REVIEW` cycles can be completed

### POST `/assessment-cycles/:id/review`

- Auth: Protected
- Permission: `assessmentCycle.complete`
- Roles: `ADMIN`
- Description: Move active cycle to review early.
- Path params: `id`

Rules:

- only `ACTIVE` cycles can be moved under review

### POST `/assessment-cycles/:id/share`

- Auth: Protected
- Permission: `assessmentCycle.update`
- Roles: `ADMIN`
- Description: Enable public preview link for a cycle.
- Path params: `id`

### DELETE `/assessment-cycles/:id/share`

- Auth: Protected
- Permission: `assessmentCycle.update`
- Roles: `ADMIN`
- Description: Revoke public preview link.
- Path params: `id`

### DELETE `/assessment-cycles/:id`

- Auth: Protected
- Permission: `assessmentCycle.delete`
- Roles: `ADMIN`
- Description: Delete a cycle.
- Path params: `id`

Rules:

- draft is the only safe state for structural deletion workflows

### POST `/assessment-cycles/:id/sections`

- Auth: Protected
- Permission: `assessmentCycle.update`
- Roles: `ADMIN`
- Description: Add a section to a cycle.
- Path params: `id`

Body:

| Field | Type | Required | Description / Rules |
| --- | --- | --- | --- |
| `title` | string | Yes | Section title |
| `description` | string or null | No | Section description |
| `order` | integer | Yes | Positive, sequential |
| `audience` | enum | No | Defaults to `SELF` |
| `targetRole` | enum | No | Optional role-specific section |
| `targetRoles` | string[] | No | One or more of `PM`, `BA`, `LCI` |
| `questions` | array | No | Reusable question objects |

Rules:

- for custom cycles, one payload section with multiple `targetRoles` is expanded into role-specific stored sections
- if both `targetRole` and `targetRoles` are sent, `targetRoles` must include `targetRole`

### PATCH `/assessment-cycles/sections/:id`

- Auth: Protected
- Permission: `assessmentCycle.update`
- Roles: `ADMIN`
- Description: Update a cycle section.
- Path params: `id`
- Body: `title`, `description`, `order`

### DELETE `/assessment-cycles/sections/:id`

- Auth: Protected
- Permission: `assessmentCycle.update`
- Roles: `ADMIN`
- Description: Delete a cycle section.
- Path params: `id`

### POST `/assessment-cycles/sections/:id/questions`

- Auth: Protected
- Permission: `assessmentCycle.update`
- Roles: `ADMIN`
- Description: Add one or many questions to a cycle section.
- Path params: `id`
- Body: one reusable question object or an array

### PATCH `/assessment-cycles/questions/:id`

- Auth: Protected
- Permission: `assessmentCycle.update`
- Roles: `ADMIN`
- Description: Update a cycle question.
- Path params: `id`
- Body: any subset of reusable question fields

### DELETE `/assessment-cycles/questions/:id`

- Auth: Protected
- Permission: `assessmentCycle.update`
- Roles: `ADMIN`
- Description: Delete a cycle question.
- Path params: `id`

## Public Assessment Cycle

### GET `/public/assessment-cycles/:token`

- Auth: Public
- Description: Public cycle preview via share token.
- Path params:

| Field | Required | Rules |
| --- | --- | --- |
| `token` | Yes | Exactly 64 characters |

## Assessment Attempts

### POST `/assessment-attempts/start`

- Auth: Protected
- Permission: `assessmentAttempt.create`
- Idempotency: supported
- Description: Start or resume an assessment attempt.

Body:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `assessmentCycleId` | string | Yes | Cycle UUID |
| `targetPmId` | string | Conditional | Required for stakeholder feedback, omitted for PM self-assessment |

Rules:

- cycle must be `ACTIVE`
- caller must have a targeted role in the cycle
- current time must be within cycle window
- PM self-assessment starts without `targetPmId`
- BA/LCI stakeholder feedback requires `targetPmId`
- stakeholders can only assess assigned PMs

### GET `/assessment-attempts/me`

- Auth: Protected
- Permission: `assessmentAttempt.read`
- Description: List the current user's attempts.

Query:

| Field | Required | Description |
| --- | --- | --- |
| `page` | No | Page number |
| `limit` | No | Page size |
| `search` | No | Search text |
| `sort` | No | Generic sort alias |
| `sortBy` | No | Sort field |
| `order` / `sortOrder` | No | `asc` or `desc` |
| `assessmentCycleId` | No | Cycle UUID |
| `userId` | No | User UUID |
| `targetPmId` | No | PM UUID |
| `status` | No | `IN_PROGRESS` or `SUBMITTED` |
| `audience` | No | `SELF` or `STAKEHOLDER` |
| `role` | No | Respondent role |
| `submittedFrom` | No | ISO datetime |
| `submittedTo` | No | ISO datetime |
| `progressStatus` | No | `PENDING`, `IN_PROGRESS`, `SUBMITTED` |

### GET `/assessment-attempts/me/:id`

- Auth: Protected
- Permission: `assessmentAttempt.read`
- Description: Get the current user's attempt by ID.
- Path params: `id`

### PATCH `/assessment-attempts/:id/responses`

- Auth: Protected
- Permission: `assessmentAttempt.update`
- Description: Save one logical response.
- Path params: `id`

Body:

| Field | Type | Required | Description / Rules |
| --- | --- | --- | --- |
| `response` | object | Conditional | One response object |
| `responses` | array | Conditional | Exactly one response object in the array |

Rules:

- send exactly one of `response` or `responses`
- each response object accepts:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `cycleQuestionId` | string | Yes | Question UUID |
| `ratingValue` | integer | Conditional | Use for rating questions |
| `booleanValue` | boolean | Conditional | Use for boolean questions |
| `selectedOptionValue` | string | Conditional | Use for single-choice/dropdown |
| `selectedOptionValues` | string[] | Conditional | Use for multi-choice |
| `narrativeEvidence` | string | Conditional | 20 to 5000 chars when required |

Additional rules:

- value type must match the target question type
- selected option values must exist on the question
- required narrative must be present when `requiresNarrative` is true
- AI validation may generate follow-up questions after save

### PATCH `/assessment-attempts/:id/follow-up-responses/:followUpId`

- Auth: Protected
- Permission: `assessmentAttempt.update`
- Description: Answer an AI follow-up question.
- Path params: `id`, `followUpId`

Body:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `textValue` | string | Yes | 10 to 5000 chars |

### POST `/assessment-attempts/:id/submit`

- Auth: Protected
- Permission: `assessmentAttempt.submit`
- Description: Submit an attempt.
- Path params: `id`

Rules:

- all required questions must be answered
- attempt becomes immutable for normal participant editing after submission
- submission may trigger supervisor commentary availability immediately

### GET `/assessment-attempts/cycle/:id`

- Auth: Protected
- Permission: `assessmentAttempt.progress`
- Roles: `ADMIN`, `SUPERVISOR`
- Description: Get attempt roster for a cycle.
- Path params: `id`
- Query: same list query shape as attempt lists

### GET `/assessment-attempts/cycle/:id/aggregation`

- Auth: Protected
- Permission: `assessmentAttempt.aggregate`
- Roles: `ADMIN`, `SUPERVISOR`
- Description: Aggregated attempt/feedback data for a cycle.
- Path params: `id`

### GET `/assessment-attempts/cycle/:id/progress`

- Auth: Protected
- Permission: `assessmentAttempt.progress`
- Roles: `ADMIN`, `SUPERVISOR`
- Description: Cycle progress summary.
- Path params: `id`

### GET `/assessment-attempts`

- Auth: Protected
- Permission: `assessmentAttempt.read`
- Description: Global/scoped attempt list.
- Query: same as `GET /assessment-attempts/me`

### GET `/assessment-attempts/:id`

- Auth: Protected
- Permission: `assessmentAttempt.read`
- Description: Get attempt by ID.
- Path params: `id`

## Notifications

### GET `/notifications`

- Auth: Protected
- Permission: `notifications.read`
- Description: List current user's notifications.

Query:

| Field | Required | Description |
| --- | --- | --- |
| `page` | No | Page number |
| `limit` | No | Page size |
| `sort` | No | Generic sort alias |
| `sortBy` | No | `createdAt`, `readAt`, `type` |
| `order` | No | `asc` or `desc` |
| `search` / `q` | No | Search title or message |
| `type` | No | Notification type |
| `entityType` | No | Related entity type |
| `entityId` | No | Related entity ID |
| `read` | No | `true` or `false` |
| `from` | No | ISO datetime lower bound |
| `to` | No | ISO datetime upper bound |

### GET `/notifications/summary`

- Auth: Protected
- Permission: `notifications.read`
- Description: Summary counts for notifications.

Query:

| Field | Required | Description |
| --- | --- | --- |
| `userId` | No | Optional user UUID |

### PATCH `/notifications/read`

- Auth: Protected
- Permission: `notifications.update`
- Description: Mark selected notifications as read.

Body:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `ids` | string[] | Yes | 1 to 100 UUIDs |

### PATCH `/notifications/read-all`

- Auth: Protected
- Permission: `notifications.update`
- Description: Mark all current user's notifications as read.

### DELETE `/notifications/:id`

- Auth: Protected
- Permission: `notifications.update`
- Description: Delete one notification for current user.
- Path params: `id`

## Reports

### GET `/reports`

- Auth: Protected
- Permission: `reports.read`
- Description: List reports.

Query:

| Field | Required | Description |
| --- | --- | --- |
| `assessmentCycleId` | No | Cycle UUID |
| `pmId` | No | PM UUID |
| `status` | No | `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED` |
| `sortBy` | No | `createdAt`, `generatedAt`, `overallScore` |
| `sortOrder` | No | `asc` or `desc` |
| `page` | No | Page number |
| `limit` | No | Page size |

### POST `/reports/generate`

- Auth: Protected
- Permission: `reports.generate`
- Roles: `ADMIN`, `SUPERVISOR`
- Idempotency: supported
- Description: Generate one PM report.

Body:

| Field | Type | Required |
| --- | --- | --- |
| `assessmentCycleId` | string | Yes |
| `pmId` | string | Yes |

Rules:

- creates immutable PM result
- queues email, notification, PDF, and audit side effects

### POST `/reports/generate/bulk`

- Auth: Protected
- Permission: `reports.generate`
- Roles: `ADMIN`, `SUPERVISOR`
- Idempotency: supported
- Description: Generate many PM reports.

Body:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `assessmentCycleId` | string | Yes | Cycle UUID |
| `pmIds` | string[] | Yes | 1 to 100 UUIDs, no duplicates |

### GET `/reports/commentaries`

- Auth: Protected
- Permission: `commentary.read`
- Roles: `ADMIN`, `SUPERVISOR`
- Description: List supervisor commentary tasks.

Query:

| Field | Required | Description |
| --- | --- | --- |
| `assessmentCycleId` | No | Cycle UUID |
| `pmId` | No | PM UUID |
| `status` | No | `PENDING` or `SUBMITTED` |
| `page` | No | Page number |
| `limit` | No | Page size |

Rules:

- commentary becomes available as soon as at least one PM or stakeholder submission exists for that PM in the cycle

### PATCH `/reports/commentaries/:id`

- Auth: Protected
- Permission: `commentary.update`
- Roles: `ADMIN`, `SUPERVISOR`
- Description: Save or submit commentary.
- Path params: `id`

Body:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `commentary` | string | Yes | 20 to 10000 chars |
| `submit` | boolean | No | Defaults to `false`; set `true` to submit |

### PATCH `/reports/risks/:id/acknowledge`

- Auth: Protected
- Permission: `risks.acknowledge`
- Roles: `ADMIN`, `SUPERVISOR`, `PM`
- Description: Acknowledge one risk item.
- Path params: `id`

### GET `/reports/cycle/:cycleId/pm/:pmId`

- Auth: Protected
- Permission: `reports.read`
- Description: Get report by cycle and PM.
- Path params: `cycleId`, `pmId`

### GET `/reports/:id`

- Auth: Protected
- Permission: `reports.read`
- Description: Get report by report ID.
- Path params: `id`

## Learning Resources

### GET `/learning-resources`

- Auth: Protected
- Permission: `learningResources.read`
- Description: List learning resources.

Query:

| Field | Required | Description |
| --- | --- | --- |
| `search` | No | Search title, description, or provider |
| `isActive` | No | `true` or `false` |
| `provider` | No | Provider name |
| `competency` | No | Competency tag |
| `page` | No | Page number |
| `limit` | No | Page size |

### POST `/learning-resources`

- Auth: Protected
- Permission: `learningResources.manage`
- Roles: `ADMIN`
- Idempotency: supported
- Description: Create a curated learning resource.

Body:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `title` | string | Yes | 2 to 200 chars |
| `description` | string | No | 3 to 1000 chars |
| `provider` | string | Yes | 2 to 120 chars |
| `url` | string | Yes | Valid URL, max 2048 |
| `resourceType` | string | Yes | 2 to 80 chars |
| `competencyTags` | string[] | No | Up to 30 tags |
| `isActive` | boolean | No | Defaults to `true` |

### PATCH `/learning-resources/:id`

- Auth: Protected
- Permission: `learningResources.manage`
- Roles: `ADMIN`
- Description: Update a learning resource.
- Path params: `id`
- Body: any subset of create fields

### DELETE `/learning-resources/:id`

- Auth: Protected
- Permission: `learningResources.manage`
- Roles: `ADMIN`
- Description: Delete a learning resource.
- Path params: `id`

## Report Exports

### GET `/report-exports`

- Auth: Protected
- Permission: `reports.export`
- Description: List exports.

Query:

| Field | Required | Description |
| --- | --- | --- |
| `status` | No | `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED` |
| `format` | No | `JSON`, `CSV`, `XLSX`, `PDF` |
| `page` | No | Page number |
| `limit` | No | Page size |

### POST `/report-exports`

- Auth: Protected
- Permission: `reports.export`
- Idempotency: supported
- Description: Create an export job.

Body:

| Field | Type | Required |
| --- | --- | --- |
| `assessmentResultId` | string | Yes |
| `format` | enum | Yes |

### GET `/report-exports/:id`

- Auth: Protected
- Permission: `reports.export`
- Description: Get export job status/detail.
- Path params: `id`

### GET `/report-exports/:id/download`

- Auth: Protected
- Permission: `reports.export`
- Description: Download completed export.
- Path params: `id`

Rules:

- only completed exports can be downloaded

## Workspaces

### GET `/workspaces/me`

- Auth: Protected
- Permission: `workspaces.read`
- Description: Role-specific actionable work queue for current user.

## Analytics

### GET `/analytics/pm/me`

- Auth: Protected
- Permission: `analytics.read`
- Roles: `PM`
- Description: PM overview analytics for the authenticated PM.

### GET `/analytics/pm/self-assessment/:cycleId`

- Auth: Protected
- Permission: `analytics.read`
- Roles: `PM`
- Description: PM self-assessment analytics for one cycle.
- Path params: `cycleId`

### GET `/analytics/supervisor/portfolio`

- Auth: Protected
- Permission: `analytics.read`
- Roles: `SUPERVISOR`
- Description: Supervisor portfolio analytics.

### GET `/analytics/users/me`

- Auth: Protected
- Permission: `analytics.read`
- Roles: `ADMIN`, `SUPERVISOR`, `PM`, `BA`, `LCI`
- Description: Role-scoped user statistics for the caller.

Query:

| Field | Required | Description |
| --- | --- | --- |
| `regionId` | No | Region UUID |
| `role` | No | `ADMIN`, `SUPERVISOR`, `PM`, `BA`, `LCI` |
| `status` | No | `active`, `pending`, `inactive`, `suspended` |
| `from` | No | ISO datetime lower bound |
| `to` | No | ISO datetime upper bound |

Rules:

- if both `from` and `to` are provided, `from` must be earlier than or equal to `to`

### GET `/analytics/admin/overview`

- Auth: Protected
- Permission: `analytics.read`
- Roles: `ADMIN`
- Description: Admin analytics overview.

### GET `/analytics/admin/users`

- Auth: Protected
- Permission: `analytics.read`
- Roles: `ADMIN`
- Description: Admin user statistics.

Query:

| Field | Required | Description |
| --- | --- | --- |
| `regionId` | No | Region UUID |
| `role` | No | `ADMIN`, `SUPERVISOR`, `PM`, `BA`, `LCI` |
| `status` | No | `active`, `pending`, `inactive`, `suspended` |
| `from` | No | ISO datetime lower bound |
| `to` | No | ISO datetime upper bound |

### GET `/analytics/assessment-flows`

- Auth: Protected
- Permission: `analytics.read`
- Roles: `ADMIN`, `SUPERVISOR`, `PM`, `BA`, `LCI`
- Description: Assessment flow analytics.

Query:

| Field | Required | Description |
| --- | --- | --- |
| `cycleId` | No | Cycle UUID |
| `regionId` | No | Region UUID |
| `role` | No | Participant role |
| `cycleStatus` | No | Cycle status |
| `participantStatus` | No | `PENDING`, `IN_PROGRESS`, `SUBMITTED` |
| `reportStatus` | No | `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED` |
| `from` | No | ISO datetime lower bound |
| `to` | No | ISO datetime upper bound |

Rules:

- if both `from` and `to` are provided, `from` must be earlier than or equal to `to`

### GET `/analytics/insights`

- Auth: Protected
- Permission: `analytics.read`
- Roles: `ADMIN`, `SUPERVISOR`, `PM`, `BA`, `LCI`
- Description: Insight analytics.
- Query: same as `GET /analytics/assessment-flows`

## End-to-End Flows

### User Onboarding

1. Create/onboard user with `POST /users` or `POST /users/onboard`.
2. Check invite state with `GET /auth/invite-status/:token`.
3. User accepts invite with `POST /auth/accept-invite` or `POST /auth/accept-invite/social`.
4. User logs in and boots session with `POST /auth/login` and `GET /auth/me`.

### Template-Based Assessment Cycle

1. Create active templates with `POST /assessment-templates` and `POST /assessment-templates/:id/activate`.
2. Create cycle draft with `POST /assessment-cycles`.
3. Update draft with `PATCH /assessment-cycles/:id` to add `targetRoles`, `roleTemplateIds`, region scope, and dates.
4. Publish with `POST /assessment-cycles/:id/publish`.
5. Users discover active work through `GET /assessment-cycles/active/me` or `GET /workspaces/me`.

### Custom Assessment Cycle

1. Create draft with `creationMode: "CUSTOM"`.
2. Add sections with `POST /assessment-cycles/:id/sections`.
3. Add questions with `POST /assessment-cycles/sections/:id/questions`.
4. Confirm scoring config with thresholds, PHI allocation, and grade bands.
5. Publish with `POST /assessment-cycles/:id/publish`.

### Assessment Attempt Lifecycle

1. Start/resume attempt with `POST /assessment-attempts/start`.
2. Save answers with `PATCH /assessment-attempts/:id/responses`.
3. Answer AI follow-ups with `PATCH /assessment-attempts/:id/follow-up-responses/:followUpId`.
4. Submit with `POST /assessment-attempts/:id/submit`.
5. Admin/supervisor tracks progress with cycle roster/progress/aggregation endpoints.

### Reporting Lifecycle

1. Generate one or many reports with `/reports/generate` or `/reports/generate/bulk`.
2. Supervisor reads/saves/submits commentary with `/reports/commentaries`.
3. Consumers read reports with `/reports`, `/reports/:id`, or `/reports/cycle/:cycleId/pm/:pmId`.
4. Create download jobs with `POST /report-exports`.
5. Poll export status and download when complete.

## Notes

- This documentation reflects the current mounted routes and DTO/business-rule layer in the repository as of `2026-06-29`.
- The `postman/` folder was left in place because it still contains generated collection assets; this file is now the human-readable source for richer Postman descriptions.
