# PMEAT Generated Endpoint Index

Generated from Express routers. Total: **122**.

- `GET /api/v1/health` - Service liveness check.
- `GET /api/v1/` - Service discovery root.
- `GET /api/v1` - Versioned API discovery root.
- `POST /api/v1/auth/login` - Create or execute /auth/login. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/auth/login/social` - Create or execute /auth/login/social. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/auth/logout` - Create or execute /auth/logout. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/auth/refresh-token` - Create or execute /auth/refresh-token. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/auth/forgot-password` - Create or execute /auth/forgot-password. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/auth/request-invite-link` - Create or execute /auth/request-invite-link. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/auth/invite-status/:token` - Retrieve /auth/invite-status/:token. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/auth/reset-password` - Create or execute /auth/reset-password. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/auth/accept-invite` - Create or execute /auth/accept-invite. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/auth/accept-invite/social` - Create or execute /auth/accept-invite/social. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/auth/me` - Retrieve /auth/me. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/users/me` - Return the authenticated user profile with region, supervisor, permissions, and assignment context.
- `GET /api/v1/users` - List users with search, filtering, sorting, pagination, and optional region grouping.
- `GET /api/v1/users/scoped` - Retrieve /users/scoped. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/users/stakeholders` - List BA and LCI stakeholders for admins or supervisors, including supervisor-onboarded users without a PM yet.
- `GET /api/v1/users/:id` - Retrieve /users/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/users` - Create or execute /users. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/users/onboard` - Create or execute /users/onboard. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/users/:id/resend-invite` - Create or execute /users/:id/resend-invite. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/users/:id` - Update /users/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/users/:id/suspend` - Update /users/:id/suspend. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/users/:id/reactivate` - Update /users/:id/reactivate. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/users/pm-assignments` - Create or execute /users/pm-assignments. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `DELETE /api/v1/users/pm-assignments` - Delete /users/pm-assignments. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `DELETE /api/v1/users/:id` - Delete /users/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/users/:id/assigned-users` - Retrieve /users/:id/assigned-users. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/users/:id/assigned-pms` - Retrieve /users/:id/assigned-pms. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/users/:id/roles` - Create or execute /users/:id/roles. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/users/:id/supervisor` - Update /users/:id/supervisor. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `DELETE /api/v1/users/:id/supervisor` - Delete /users/:id/supervisor. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/roles` - Retrieve /roles. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/roles/:id` - Retrieve /roles/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/roles` - Create or execute /roles. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/roles/:id` - Update /roles/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/roles/:id/permissions` - Create or execute /roles/:id/permissions. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `DELETE /api/v1/roles/:id/permissions` - Delete /roles/:id/permissions. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/permissions` - Retrieve /permissions. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/permissions` - Create or execute /permissions. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/permissions/:id` - Retrieve /permissions/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/regions` - Retrieve /regions. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/regions/:id` - Retrieve /regions/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/regions` - Create or execute /regions. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/regions/:id` - Update /regions/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/audit-logs` - Retrieve /audit-logs. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/assessment-templates` - List reusable questionnaire templates, including role-targeted filtering.
- `POST /api/v1/assessment-templates` - Create or execute /assessment-templates. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/assessment-templates/:id` - Retrieve /assessment-templates/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/assessment-templates/:id` - Update /assessment-templates/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `DELETE /api/v1/assessment-templates/:id` - Delete /assessment-templates/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/assessment-templates/:id/activate` - Create or execute /assessment-templates/:id/activate. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/assessment-templates/:id/draft` - Create or execute /assessment-templates/:id/draft. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/assessment-templates/:id/deactivate` - Create or execute /assessment-templates/:id/deactivate. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/assessment-templates/:id/clone` - Create or execute /assessment-templates/:id/clone. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/assessment-templates/:id/sections` - Create or execute /assessment-templates/:id/sections. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/assessment-templates/sections/:id` - Update /assessment-templates/sections/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `DELETE /api/v1/assessment-templates/sections/:id` - Delete /assessment-templates/sections/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/assessment-templates/sections/:id/questions` - Create or execute /assessment-templates/sections/:id/questions. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/assessment-templates/questions/:id` - Update /assessment-templates/questions/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `DELETE /api/v1/assessment-templates/questions/:id` - Delete /assessment-templates/questions/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/assessment-cycles` - List assessment-cycle snapshots and lifecycle status.
- `GET /api/v1/assessment-cycles/active/me` - List active cycles available to the signed-in user based on participation snapshots and pending feedback assignments.
- `POST /api/v1/assessment-cycles` - Create a draft, scheduled, or active cycle.

Drafts can start lightweight: the UI may send only `name`, `description`, `frequency`, `startDate`, and `endDate` first, then choose `creationMode`, `targetRoles`, and structure later.

| Property | Required | Notes |
| --- | --- | --- |
| `name` | Yes | Human-readable cycle title. |
| `description` | No | Optional summary for admins. |
| `frequency` | Yes | `QUARTERLY`, `HALF_YEARLY`, `ANNUAL`, or `AD_HOC`. |
| `startDate` | Yes | Assessment start timestamp. |
| `endDate` | Yes | Assessment end timestamp. Must be after `startDate`. |
| `creationMode` | No | Defaults to `TEMPLATE_BASED`. May be changed later while the cycle is still in `DRAFT`. |
| `targetRoles` | No | Optional for drafts. Publish requires valid roles and `PM` must be included. |
| `roleTemplateIds` | No | Needed only for `TEMPLATE_BASED` cycles before publish. |
| `sections` | No | Inline custom structure for `CUSTOM` cycles. |
| `classificationThresholds` / `phiAllocation` / `gradeBands` | No | Custom scoring inputs validated fully at publish time. |
| `reviewEndDate` | No | Defaults to 7 days after `endDate`. |
| `regionIds` | No | Optional regional scope. |
| `frontendUrl` | No | Optional app deep link used in notifications. |
- `GET /api/v1/assessment-cycles/:id` - Retrieve /assessment-cycles/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/assessment-cycles/:id` - Update a cycle draft or mutable published fields.

This route is the main draft-authoring step after lightweight creation.

| Property | Use | Notes |
| --- | --- | --- |
| `creationMode` | Choose `CUSTOM` or `TEMPLATE_BASED` later | Only editable while the cycle is `DRAFT`. |
| `targetRoles` | Add or revise audience later | Drafts may keep this empty until publish validation. |
| `roleTemplateIds` | Attach templates later | Used for `TEMPLATE_BASED` drafts. |
| `name`, `description`, `startDate`, `endDate`, `reviewEndDate` | Basic draft edits | Date validation still applies immediately. |
| `classificationThresholds`, `phiAllocation`, `gradeBands` | Configure scoring | Editable directly only when the effective mode is `CUSTOM`. |
| `regionIds`, `frontendUrl` | Scope and deep-link edits | Safe to defer until later in drafting. |
- `POST /api/v1/assessment-cycles/:id/publish` - Validate and publish a draft cycle. This is where the strict rules apply: targetRoles must be valid and include PM, template-based cycles must have roleTemplateIds for every targeted role, custom cycles must have complete sections/questions, thresholds must be valid, and overlaps are rejected.
- `POST /api/v1/assessment-cycles/:id/cancel` - Create or execute /assessment-cycles/:id/cancel. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/assessment-cycles/:id/complete` - Create or execute /assessment-cycles/:id/complete. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/assessment-cycles/:id/review` - Move an active cycle into supervisor review before the scheduled end transition.
- `POST /api/v1/assessment-cycles/:id/share` - Create or execute /assessment-cycles/:id/share. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `DELETE /api/v1/assessment-cycles/:id/share` - Delete /assessment-cycles/:id/share. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `DELETE /api/v1/assessment-cycles/:id` - Delete /assessment-cycles/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/assessment-cycles/:id/sections` - Add one draft section. For custom cycles, targetRoles may contain multiple respondent roles and will be expanded into role-specific stored sections.
- `PATCH /api/v1/assessment-cycles/sections/:id` - Update /assessment-cycles/sections/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `DELETE /api/v1/assessment-cycles/sections/:id` - Delete /assessment-cycles/sections/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/assessment-cycles/sections/:id/questions` - Create or execute /assessment-cycles/sections/:id/questions. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/assessment-cycles/questions/:id` - Update /assessment-cycles/questions/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `DELETE /api/v1/assessment-cycles/questions/:id` - Delete /assessment-cycles/questions/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/public/assessment-cycles/:token` - Retrieve /public/assessment-cycles/:token. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/assessment-attempts/start` - Start or resume the eligible PM self-assessment or BA/LCI feedback attempt.
- `GET /api/v1/assessment-attempts/me` - Retrieve /assessment-attempts/me. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/assessment-attempts/me/:id` - Retrieve /assessment-attempts/me/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/assessment-attempts/:id/responses` - Save one or more typed answers and return compact next-action navigation.
- `PATCH /api/v1/assessment-attempts/:id/follow-up-responses/:followUpId` - Update /assessment-attempts/:id/follow-up-responses/:followUpId. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/assessment-attempts/:id/submit` - Validate completeness and submit an attempt.
- `GET /api/v1/assessment-attempts/cycle/:id` - Retrieve /assessment-attempts/cycle/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/assessment-attempts/cycle/:id/aggregation` - Retrieve /assessment-attempts/cycle/:id/aggregation. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/assessment-attempts/cycle/:id/progress` - Retrieve /assessment-attempts/cycle/:id/progress. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/assessment-attempts` - Retrieve /assessment-attempts. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/assessment-attempts/:id` - Retrieve /assessment-attempts/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/notifications` - Retrieve /notifications. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/notifications/summary` - Retrieve /notifications/summary. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/notifications/read` - Update /notifications/read. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/notifications/read-all` - Update /notifications/read-all. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `DELETE /api/v1/notifications/:id` - Delete /notifications/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/reports` - Retrieve /reports. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/reports/generate` - Generate one immutable PM result and enqueue durable email, notification, PDF, and audit delivery.
- `POST /api/v1/reports/generate/bulk` - Generate results for up to 100 unique PM IDs.
- `GET /api/v1/reports/commentaries` - Retrieve /reports/commentaries. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/reports/commentaries/:id` - Update /reports/commentaries/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/reports/risks/:id/acknowledge` - Update /reports/risks/:id/acknowledge. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/reports/cycle/:cycleId/pm/:pmId` - Retrieve /reports/cycle/:cycleId/pm/:pmId. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/reports/:id` - Retrieve /reports/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/learning-resources` - Retrieve /learning-resources. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/learning-resources` - Create or execute /learning-resources. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `PATCH /api/v1/learning-resources/:id` - Update /learning-resources/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `DELETE /api/v1/learning-resources/:id` - Delete /learning-resources/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/report-exports` - Retrieve /report-exports. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `POST /api/v1/report-exports` - Create or execute /report-exports. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/report-exports/:id/download` - Retrieve /report-exports/:id/download. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/report-exports/:id` - Retrieve /report-exports/:id. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/workspaces/me` - Return the authenticated user’s role-specific actionable work queue.
- `GET /api/v1/analytics/pm/me` - Retrieve /analytics/pm/me. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/analytics/pm/self-assessment/:cycleId` - Return the authenticated PM’s self-assessment analytics for one cycle.
- `GET /api/v1/analytics/supervisor/portfolio` - Retrieve /analytics/supervisor/portfolio. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/analytics/users/me` - Retrieve /analytics/users/me. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/analytics/admin/overview` - Retrieve /analytics/admin/overview. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/analytics/admin/users` - Retrieve /analytics/admin/users. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/analytics/assessment-flows` - Retrieve /analytics/assessment-flows. See the PMEAT Postman API documentation for fields, permissions, and business rules.
- `GET /api/v1/analytics/insights` - Retrieve /analytics/insights. See the PMEAT Postman API documentation for fields, permissions, and business rules.
