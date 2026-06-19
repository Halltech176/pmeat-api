# PMEAT Complete Assessment Lifecycle Reference

Base API path: `/api/v1`

This document describes the implemented assessment workflow from user setup and template creation
through assessment taking, scoring, supervisor review, reporting, analytics, notifications, and
export.

## 1. Actors and Responsibilities

### Administrator

The administrator configures the system and controls the assessment lifecycle.

- Creates and manages users, roles, regions, templates, cycles, and learning resources.
- Publishes, closes, completes, cancels, or publicly shares assessment cycles.
- Can view all attempts, progress, aggregation, commentaries, reports, analytics, and exports.
- Can submit supervisor commentary when operationally necessary.
- Can generate one report or a batch of reports.

### Supervisor

The supervisor manages the PMs assigned to them.

- Sees assigned PM assessment progress and submitted evidence.
- Sees only reports and commentaries for supervised PMs.
- Writes and submits final supervisor commentary.
- Generates reports for supervised PMs.
- Can acknowledge risks attached to accessible reports.
- Does not currently submit a separate scored assessment.

### Partnership Manager (PM)

The PM is the primary person being assessed.

- Takes a self-assessment when `PM` is one of the cycle target roles.
- Views their work queue, attempts, self-assessment summary, published reports, recommendations,
  risks, partnership health, and exports.
- Can acknowledge their report risks.
- Cannot see the stakeholder's raw selected answers or identifying evidence in the PM-safe report
  response.

### Business Affiliate (BA)

The BA is an external or internal stakeholder who gives feedback about an assigned PM.

- Starts a stakeholder attempt using the PM as `targetPmId`.
- Receives only sections copied for the `BA` respondent role.
- Submits feedback before the assessment closes.
- Does not receive or generate the PM's final report.

### Local Community Institution (LCI)

The LCI follows the same broad stakeholder flow as the BA, but may use a different template.

- Starts a stakeholder attempt using the PM as `targetPmId`.
- Receives only sections copied for the `LCI` respondent role.
- Submits feedback before the assessment closes.
- Does not receive or generate the PM's final report.

## 2. Shared API Conventions

Protected endpoints require:

```http
Authorization: Bearer <access-token>
```

Creation and other idempotent endpoints also require:

```http
Idempotency-Key: <unique-client-generated-value>
```

Successful JSON response:

```json
{
  "success": true,
  "message": "Operation completed successfully.",
  "data": {},
  "meta": {}
}
```

Error response:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed",
    "statusCode": 400,
    "details": [],
    "path": "/api/v1/example",
    "method": "POST",
    "timestamp": "2026-06-14T00:00:00.000Z",
    "correlationId": "uuid"
  }
}
```

Common list properties are `page`, `limit`, `search`, `sortBy`, `sortOrder`, and endpoint-specific
filters. Dates use ISO 8601.

## 3. Prerequisites Before an Assessment

The following must exist:

1. An active region.
2. Active users with the appropriate roles.
3. Every PM must have a supervisor.
4. BA and LCI users must be assigned to PMs through PM assignments.
5. At least one active assessment template per targeted respondent role, unless a custom cycle is
   used.
6. The worker process and Redis-backed queues must be running for scheduled status changes,
   reminders, outbox delivery, email, notification, and audit side effects.

Useful setup endpoints:

| Method | Endpoint                    | Purpose                                                 |
| ------ | --------------------------- | ------------------------------------------------------- |
| POST   | `/users/onboard`            | Creates pending users and sends role-aware invitations. |
| GET    | `/users/stakeholders`       | Lists BA/LCI stakeholders for admins or supervisors.    |
| PATCH  | `/users/:id/supervisor`     | Assigns or replaces a PM's supervisor.                  |
| POST   | `/users/pm-assignments`     | Assigns a BA or LCI to a PM.                            |
| GET    | `/users/:id/assigned-users` | Lists stakeholders assigned to a PM.                    |
| GET    | `/users/:id/assigned-pms`   | Lists PMs assigned to a stakeholder.                    |

## 4. Assessment Template Lifecycle

### 4.1 Create a draft template

```http
POST /api/v1/assessment-templates
```

Administrator only. The template always begins as `DRAFT`.

```json
{
  "name": "PM Partnership Effectiveness Self-Assessment",
  "description": "Quarterly PM self-assessment",
  "targetRoles": ["PM"],
  "classificationThresholds": [
    {
      "classification": "EXCEPTIONAL",
      "name": "Exceptional",
      "minPercent": 95
    },
    {
      "classification": "STRONG",
      "name": "Very Good",
      "minPercent": 80
    },
    {
      "classification": "DEVELOPING",
      "name": "Developing",
      "minPercent": 60
    },
    {
      "classification": "NEEDS_SUPPORT",
      "name": "Needs Support",
      "minPercent": 0
    }
  ],
  "sections": []
}
```

Template properties:

| Property                   | Required    | Meaning                                                                      |
| -------------------------- | ----------- | ---------------------------------------------------------------------------- |
| `name`                     | Yes         | Human-readable template name.                                                |
| `description`              | No          | Template purpose and guidance.                                               |
| `targetRoles`              | No in draft | Any combination of `PM`, `BA`, and `LCI`. Required before activation.        |
| `classificationThresholds` | No in draft | Up to four editable thresholds. Exactly four are required before activation. |
| `sections`                 | No in draft | Ordered groups of questions.                                                 |

`classification` is a stable machine key. It remains one of `EXCEPTIONAL`, `STRONG`,
`DEVELOPING`, or `NEEDS_SUPPORT`. The editable `name` is the label shown to users.

Threshold rules at activation:

- Exactly four thresholds.
- Every machine classification appears once.
- Minimum percentages are unique.
- Percentages descend in classification order.
- `NEEDS_SUPPORT.minPercent` is `0`.

### 4.2 Section properties

```json
{
  "title": "Communication and Collaboration",
  "description": "Assesses communication quality and collaboration",
  "order": 1,
  "questions": []
}
```

`order` must be a positive integer and unique within the template.

### 4.3 Question properties

All question types share:

| Property            | Required     | Meaning                                                             |
| ------------------- | ------------ | ------------------------------------------------------------------- |
| `questionText`      | Yes          | The question displayed to the respondent.                           |
| `description`       | No           | Additional context.                                                 |
| `helpText`          | No           | Answering guidance.                                                 |
| `narrativePrompt`   | No           | Prompt shown for evidence.                                          |
| `requiresNarrative` | No           | Defaults to `true`.                                                 |
| `questionType`      | Yes          | `RATING`, `TEXT`, `BOOLEAN`, `SINGLE_CHOICE`, or `MULTIPLE_CHOICE`. |
| `isRequired`        | No           | Defaults to `true`.                                                 |
| `order`             | Yes          | Positive display order, unique within the section.                  |
| `minScore`          | Rating only  | Lowest permitted rating.                                            |
| `maxScore`          | Rating only  | Highest permitted rating.                                           |
| `trueScore`         | Boolean only | Optional numeric weight for `true`.                                 |
| `falseScore`        | Boolean only | Optional numeric weight for `false`.                                |
| `options`           | Choice only  | Weighted choices. At least two are required.                        |

Choice option:

```json
{
  "label": "Consistently demonstrated",
  "value": "consistently_demonstrated",
  "score": 5,
  "order": 1
}
```

Option values and orders must be unique within the question.

### 4.4 Template editing endpoints

| Method | Endpoint                                       | Action                                                    |
| ------ | ---------------------------------------------- | --------------------------------------------------------- |
| GET    | `/assessment-templates`                        | List and filter templates.                                |
| GET    | `/assessment-templates/:id`                    | Get the full template structure.                          |
| PATCH  | `/assessment-templates/:id`                    | Update metadata, roles, thresholds, or complete sections. |
| POST   | `/assessment-templates/:id/sections`           | Add a section.                                            |
| PATCH  | `/assessment-templates/sections/:id`           | Update a section.                                         |
| DELETE | `/assessment-templates/sections/:id`           | Delete a section.                                         |
| POST   | `/assessment-templates/sections/:id/questions` | Add one or more questions.                                |
| PATCH  | `/assessment-templates/questions/:id`          | Update a question and its options.                        |
| DELETE | `/assessment-templates/questions/:id`          | Delete a question.                                        |
| POST   | `/assessment-templates/:id/clone`              | Create a new draft copy.                                  |
| POST   | `/assessment-templates/:id/activate`           | Validate and activate the template.                       |
| POST   | `/assessment-templates/:id/draft`              | Return an eligible template to draft.                     |
| DELETE | `/assessment-templates/:id`                    | Soft-delete an eligible template.                         |

Template list filters:

```http
GET /api/v1/assessment-templates?targetRole=BA&status=ACTIVE&search=feedback&sortBy=name&sortOrder=asc&page=1&limit=20
```

Supported filters include `status`, `targetRole`, `isActive`, and `createdById`.

Activation requires:

- At least one `targetRole`.
- At least one section.
- Every section has at least one question.
- Exactly four valid classification thresholds.
- Every question satisfies its type-specific scoring rules.

## 5. Assessment Cycle Creation

A cycle is a time-bound, platform-wide snapshot of the assessment configuration.

### 5.1 Template-based cycle with separate role templates

```http
POST /api/v1/assessment-cycles
```

```json
{
  "name": "PMEAT Quarter 3 2026",
  "description": "Quarterly partnership effectiveness review",
  "frequency": "QUARTERLY",
  "creationMode": "TEMPLATE_BASED",
  "startDate": "2026-07-01T00:00:00.000Z",
  "endDate": "2026-07-21T23:59:59.999Z",
  "reviewEndDate": "2026-07-28T23:59:59.999Z",
  "targetRoles": ["PM", "BA", "LCI"],
  "roleTemplateIds": {
    "PM": "pm-template-uuid",
    "BA": "ba-template-uuid",
    "LCI": "lci-template-uuid"
  }
}
```

Cycle properties:

| Property                   | Required       | Meaning                                                                         |
| -------------------------- | -------------- | ------------------------------------------------------------------------------- |
| `name`                     | Yes            | Cycle name.                                                                     |
| `description`              | No             | Cycle purpose.                                                                  |
| `frequency`                | Yes            | `QUARTERLY`, `HALF_YEARLY`, `ANNUAL`, or `AD_HOC`.                              |
| `creationMode`             | No             | Defaults to `TEMPLATE_BASED`; may be `CUSTOM`.                                  |
| `startDate`                | Yes            | When participants may begin.                                                    |
| `endDate`                  | Yes            | When assessment submission closes.                                              |
| `reviewEndDate`            | No             | Supervisor review deadline. Defaults to seven days after `endDate`.             |
| `targetRoles`              | Yes            | One or more of `PM`, `BA`, and `LCI`.                                           |
| `roleTemplateIds`          | Role dependent | Separate template ID for each targeted role.                                    |
| `classificationThresholds` | Custom only    | Custom cycle thresholds. Template cycles inherit a snapshot.                    |
| `sections`                 | Custom only    | Inline custom cycle structure.                                                  |
| `status`                   | No             | Omit for `DRAFT`; `ACTIVE` requests immediate activation if valid and in range. |

For a template-based cycle:

- Every targeted role must resolve to an active template.
- A template with explicit `targetRoles` can only be used for one of those roles.
- PM template sections are copied with `audience: SELF` and `targetRole: PM`.
- BA sections are copied with `audience: STAKEHOLDER` and `targetRole: BA`.
- LCI sections are copied with `audience: STAKEHOLDER` and `targetRole: LCI`.
- Questions, options, boolean weights, and classification thresholds become cycle-owned snapshots.
- Editing the source template later does not change the cycle.

### 5.2 Custom cycle

Set `creationMode` to `CUSTOM`, omit all template IDs, provide `classificationThresholds`, and
provide sections directly.

Each custom section includes:

```json
{
  "title": "Stakeholder Trust",
  "description": "LCI-specific trust questions",
  "order": 1,
  "audience": "STAKEHOLDER",
  "targetRole": "LCI",
  "questions": []
}
```

Use `targetRole` to keep PM, BA, and LCI questions isolated.

### 5.3 Cycle validation and status

Date rules:

- `startDate` must be before `endDate`.
- `reviewEndDate` must be after `endDate`.
- A cycle whose end date has passed cannot be published.
- Overlapping cycles for the same targeted roles are rejected globally according to cycle
  overlap rules.

Statuses:

| Status         | Meaning                                                                      |
| -------------- | ---------------------------------------------------------------------------- |
| `DRAFT`        | Editable setup. No participant may answer.                                   |
| `SCHEDULED`    | Published before the start date.                                             |
| `ACTIVE`       | Assessment taking is open.                                                   |
| `UNDER_REVIEW` | Assessment taking is closed; supervisor review and report preparation begin. |
| `COMPLETED`    | Review window is complete or an admin completed it.                          |
| `CANCELLED`    | Cycle stopped before review.                                                 |

### 5.4 Cycle endpoints

| Method | Endpoint                                    | Action                                      |
| ------ | ------------------------------------------- | ------------------------------------------- |
| GET    | `/assessment-cycles`                        | List/filter cycles.                         |
| GET    | `/assessment-cycles/active/me`              | Current user's eligible active cycles.      |
| GET    | `/assessment-cycles/:id`                    | Full copied cycle configuration.            |
| POST   | `/assessment-cycles`                        | Create a draft or active cycle.             |
| PATCH  | `/assessment-cycles/:id`                    | Update permitted cycle fields.              |
| POST   | `/assessment-cycles/:id/publish`            | Publish a ready draft.                      |
| POST   | `/assessment-cycles/:id/review`             | Admin closes an active cycle early.         |
| POST   | `/assessment-cycles/:id/complete`           | Admin completes an under-review cycle.      |
| POST   | `/assessment-cycles/:id/cancel`             | Cancel a draft, scheduled, or active cycle. |
| DELETE | `/assessment-cycles/:id`                    | Delete a draft cycle.                       |
| POST   | `/assessment-cycles/:id/share`              | Generate a public preview link.             |
| DELETE | `/assessment-cycles/:id/share`              | Revoke the public preview link.             |
| GET    | `/public/assessment-cycles/:token`          | Public read-only preview.                   |
| POST   | `/assessment-cycles/:id/sections`           | Add a custom draft section.                 |
| PATCH  | `/assessment-cycles/sections/:id`           | Update a custom draft section.              |
| DELETE | `/assessment-cycles/sections/:id`           | Delete a custom draft section.              |
| POST   | `/assessment-cycles/sections/:id/questions` | Add custom draft questions.                 |
| PATCH  | `/assessment-cycles/questions/:id`          | Update a custom draft question.             |
| DELETE | `/assessment-cycles/questions/:id`          | Delete a custom draft question.             |

Cycle filters include `status`, `frequency`, `creationMode`, `templateId`,
`createdById`, `startDateFrom`, `startDateTo`, `endDateFrom`, and `endDateTo`.

## 6. Publication and Participant Snapshot

Publishing performs readiness validation and then:

1. Sets status to `SCHEDULED` if the start date is in the future.
2. Sets status to `ACTIVE` if the current time is inside the assessment window.
3. Creates PM participant records for eligible PMs across the platform.
4. Creates supervisor commentary tasks for PMs with supervisors.
5. Creates feedback request records from PM-to-BA/LCI assignments.
6. Sends personalized assignment emails and in-app notifications when the cycle becomes active.

Participant work is a snapshot. Later assignment changes should not be assumed to rewrite historical
cycle participation.

Workers:

| Schedule                    | Job                                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------------- |
| Every 5 minutes             | Activates scheduled cycles, closes expired cycles, and completes expired review windows. |
| Daily at 08:00 Africa/Lagos | Sends pending assessment reminders.                                                      |
| Daily at 09:00 Africa/Lagos | Reminds admins about draft cycles whose start date has arrived.                          |
| Every 30 seconds            | Processes transactional outbox side effects.                                             |

## 7. Starting an Assessment Attempt

```http
POST /api/v1/assessment-attempts/start
Idempotency-Key: <key>
```

PM self-assessment:

```json
{
  "assessmentCycleId": "cycle-uuid"
}
```

BA or LCI feedback:

```json
{
  "assessmentCycleId": "cycle-uuid",
  "targetPmId": "pm-uuid"
}
```

Eligibility rules:

- Cycle must be `ACTIVE`.
- User must be active, have a targeted role, and have a published participation or feedback task.
- PM starts `audience: SELF`, `respondentRole: PM`, and has no `targetPmId`.
- BA/LCI starts `audience: STAKEHOLDER` with an assigned PM.
- The stakeholder must have a valid feedback request/PM assignment.
- Only one valid attempt exists for the same cycle/respondent/target combination.

The response includes:

- Attempt identity and status.
- `audience` and `respondentRole`.
- Cycle dates and status.
- Only sections matching both the attempt audience and respondent role.
- Saved responses.
- `nextAction`.
- `nextQuestion`.
- `canSubmit`.

This role-and-audience filtering prevents PMs from receiving BA or LCI questions.

## 8. Answering Questions

```http
PATCH /api/v1/assessment-attempts/:attemptId/responses
```

Exactly one response is accepted per request:

```json
{
  "response": {
    "cycleQuestionId": "question-uuid",
    "ratingValue": 4,
    "narrativeEvidence": "I established a monthly planning forum and documented three decisions."
  }
}
```

The alternative `responses` property is accepted only as an array containing exactly one response.

Answer fields:

| Field                  | Used by                                               |
| ---------------------- | ----------------------------------------------------- |
| `cycleQuestionId`      | Every response.                                       |
| `ratingValue`          | `RATING`.                                             |
| `textValue`            | `TEXT`.                                               |
| `booleanValue`         | `BOOLEAN`.                                            |
| `selectedOptionValue`  | `SINGLE_CHOICE`.                                      |
| `selectedOptionValues` | `MULTIPLE_CHOICE`.                                    |
| `narrativeEvidence`    | Questions requiring evidence; 20 to 5,000 characters. |

The service validates:

- The attempt belongs to the current user.
- The attempt remains `IN_PROGRESS`.
- The cycle remains open.
- The question belongs to the attempt's audience and respondent role.
- The submitted value matches the question type.
- Ratings fall inside the configured range.
- Selected option values exist on the cycle question.
- Required narrative evidence is present.

## 9. AI Evidence Validation

AI validation evaluates narrative quality, relevance, specificity, and evidence sufficiency.

Possible response validation statuses:

- `NOT_RUN`
- `PASSED`
- `NEEDS_FOLLOW_UP`
- `EXHAUSTED_REVIEW_REQUIRED`
- `FAILED`

When more evidence is needed, the attempt response contains a follow-up question.

```http
PATCH /api/v1/assessment-attempts/:attemptId/follow-up-responses/:followUpId
```

```json
{
  "textValue": "The decision reduced approval time from ten days to four days."
}
```

AI validation does not replace the selected numeric answer and does not secretly modify the score.
It controls evidence completeness and enriches later analysis.

## 10. Assessment Navigation Response

After every saved answer, compact responses include:

| Property       | Meaning                                                                   |
| -------------- | ------------------------------------------------------------------------- |
| `nextAction`   | `ANSWER_AI_FOLLOW_UP`, `ANSWER_ASSESSMENT_QUESTION`, `SUBMIT`, or `NONE`. |
| `nextQuestion` | The next role-safe question or AI follow-up.                              |
| `canSubmit`    | `true` only when all required answers and evidence checks are complete.   |

The client should follow `nextAction` instead of calculating navigation independently.

## 11. Submitting an Attempt

```http
POST /api/v1/assessment-attempts/:attemptId/submit
```

Submission requires:

- Attempt belongs to the current user.
- Attempt is `IN_PROGRESS`.
- Cycle is still active.
- Every required role-specific question is answered.
- Every answer satisfies its type validation.
- AI validation is `PASSED` or `EXHAUSTED_REVIEW_REQUIRED`.

Submission:

1. Calculates normalized response scores.
2. Stores attempt totals and averages.
3. Changes attempt status to `SUBMITTED`.
4. Updates participant or feedback-request ownership status.
5. Sends a personalized submission confirmation email.
6. Sends audit and notification side effects through the outbox.

## 12. Scoring Rules

### Rating

```text
(selected - minimum) / (maximum - minimum) * 100
```

For a 1-5 question, selecting 4 produces:

```text
(4 - 1) / (5 - 1) * 100 = 75
```

### Boolean

Default:

```text
true = 100
false = 0
```

If `trueScore` and `falseScore` are configured:

```text
selected score / highest boolean score * 100
```

### Single choice

```text
selected option score / highest option score * 100
```

### Multiple choice

```text
average selected option score / highest available option score * 100
```

### Text

Text provides evidence but does not directly add a numeric score.

### Competency and combined scores

Sections become competency groupings. For each competency:

- PM responses produce `selfScore`.
- Submitted BA/LCI responses produce an averaged `stakeholderScore`.
- If both exist:

```text
combinedScore = selfScore * 40% + stakeholderScore * 60%
```

- If only one source exists, the available source is used.
- `alignmentGap` is the absolute difference between self and stakeholder scores when both exist.

Classification uses the cycle's copied thresholds. No score produces `INSUFFICIENT_DATA`.

## 13. Progress and Aggregation

### Current user's attempts

```http
GET /api/v1/assessment-attempts/me
GET /api/v1/assessment-attempts/me/:attemptId
```

Filters include cycle, target PM, status, audience, role, and submission dates.

### Admin/supervisor attempt list

```http
GET /api/v1/assessment-attempts
GET /api/v1/assessment-attempts/:attemptId
```

Supervisors are scoped to permitted PMs. Admins can view all.

### Cycle progress

```http
GET /api/v1/assessment-attempts/cycle/:cycleId/progress
```

Returns participation and completion counts/statuses for operational monitoring.

### Feedback aggregation

```http
GET /api/v1/assessment-attempts/cycle/:cycleId/aggregation
```

The path accepts a cycle ID; the service can also resolve an attempt ID to its cycle. Aggregation is
based on submitted stakeholder attempts. A PM self-assessment alone does not create stakeholder
aggregation rows.

## 14. Closing and Review

A cycle enters `UNDER_REVIEW` when:

- The five-minute status worker detects `endDate` has passed, or
- An admin calls `POST /assessment-cycles/:id/review`.

After closure:

- New attempts and answer changes are blocked.
- Submitted PM and stakeholder evidence remains available.
- Missing BA or LCI submissions do not block review.
- Missing feedback is represented through actual stakeholder counts and insufficient-data handling.
- Supervisor commentary becomes editable/submittable.

The cycle becomes `COMPLETED` when:

- The worker detects `reviewEndDate` has passed, or
- An admin calls `POST /assessment-cycles/:id/complete`.

Completion does not itself generate a report. Report generation is an explicit controlled action.

## 15. Supervisor Commentary

Commentary tasks are created for PMs during participation snapshot creation.

List tasks:

```http
GET /api/v1/reports/commentaries?assessmentCycleId=<id>&status=PENDING
```

Save a draft:

```http
PATCH /api/v1/reports/commentaries/:commentaryId
```

```json
{
  "commentary": "The PM demonstrated clear improvement in partner planning and delivery.",
  "submit": false
}
```

Submit commentary:

```json
{
  "commentary": "The PM demonstrated clear improvement in partner planning and delivery.",
  "submit": true
}
```

`submit: false` keeps status `PENDING`. `submit: true` changes it to `SUBMITTED`.

Rules:

- Commentary must contain 20 to 10,000 characters.
- Only the assigned supervisor or an admin may update it.
- Cycle must be `UNDER_REVIEW` or `COMPLETED`.
- The review deadline must not have passed.
- A submitted commentary is required before report generation.

## 16. Report Generation

### Single report

```http
POST /api/v1/reports/generate
Idempotency-Key: <key>
```

```json
{
  "assessmentCycleId": "cycle-uuid",
  "pmId": "pm-uuid"
}
```

### Bulk reports

```http
POST /api/v1/reports/generate/bulk
Idempotency-Key: <key>
```

```json
{
  "assessmentCycleId": "cycle-uuid",
  "pmIds": ["pm-uuid-1", "pm-uuid-2"]
}
```

Bulk generation accepts 1 to 100 unique PM IDs and reports each item as `GENERATED`, `SKIPPED`,
or `FAILED`.

Generation rules:

- Caller must be an admin or the PM's supervisor.
- Cycle must be `UNDER_REVIEW` or `COMPLETED`.
- PM self-assessment must be submitted.
- Supervisor commentary must be `SUBMITTED`.
- Submitted stakeholder feedback is included when available.
- Only one non-failed result may exist per PM and cycle.
- A completed report cannot be generated again.
- Failed generation may be retried.

Generation creates:

- Overall score and classification.
- Competency scores.
- Self/stakeholder alignment gaps.
- Executive summary.
- Evidence-grounded insights.
- Recommendations.
- Partnership health.
- Risk alerts.
- Resource links.
- Source snapshot and audit data.

Deterministic scoring is authoritative. AI enriches narrative analysis. If AI fails, deterministic
fallback analysis is used and report generation continues.

## 17. Insights, Recommendations, Partnership Health, and Risks

### Insights

Insights summarize strengths and development themes. Each includes:

- Type.
- Title.
- Narrative.
- Competency key.
- Evidence references.
- Confidence.
- Display order.

### Recommendations

Recommendations are generated only for eligible development areas.

- Competencies below `95` may receive recommendations.
- Competencies at or above `95` do not receive recommendations.
- A perfect or near-perfect report can correctly return `recommendations: []`.
- Recommendations include title, rationale, action, success measure, competency key, priority, and
  order.

### Learning resources

Resources are database records, not invented URLs from AI.

- Up to three active resources are attached when a resource competency tag matches a recommendation
  competency key.
- No matching database resource means `resources: []`.
- Resources are not attached when no recommendation is generated.

### Partnership health

Partnership health includes:

- Classification: `THRIVING`, `STABLE`, `WATCH`, `AT_RISK`, or `INSUFFICIENT_DATA`.
- Alignment score derived from competency alignment gaps.
- Trust score from trust/relationship/communication competencies.
- Execution score from execution/delivery/impact/planning competencies.
- Narrative.
- Per-competency dimensions.

### Risks

Risks are evidence-grounded alerts with severity, title, description, competency key, and evidence.
Permitted admins, supervisors, and the PM may acknowledge a risk:

```http
PATCH /api/v1/reports/risks/:riskId/acknowledge
```

## 18. Report Visibility and Privacy

Report access:

- Admin: all reports.
- Supervisor: reports for PMs assigned to them.
- PM: only their own reports.
- BA/LCI: no report access.

PM-safe serialization does not expose raw stakeholder answer selections or private respondent
details. It exposes aggregated scores, themes, recommendations, partnership health, risks, and
supervisor commentary.

Report endpoints:

| Method | Endpoint                           | Purpose                         |
| ------ | ---------------------------------- | ------------------------------- |
| GET    | `/reports`                         | Scoped report list.             |
| GET    | `/reports/:id`                     | Scoped report detail.           |
| GET    | `/reports/cycle/:cycleId/pm/:pmId` | Specific PM result for a cycle. |
| POST   | `/reports/generate`                | Generate one result.            |
| POST   | `/reports/generate/bulk`           | Generate multiple results.      |

Report list filters are `assessmentCycleId`, `pmId`, `status`, `page`, `limit`, `sortBy`, and
`sortOrder`.

## 19. Report Email Delivery

When a completed assessment report is generated:

- A polished report-ready email is sent to the PM.
- A generated PDF is attached to the report-ready email.
- Delivery uses the transactional outbox so transient mail failure can be retried.
- Delivery is audited and notifications are created.

The outbox worker runs every 30 seconds. A temporary provider failure does not require regenerating
the assessment result.

## 20. Export and Download

Create an export:

```http
POST /api/v1/exports
Idempotency-Key: <key>
```

```json
{
  "assessmentResultId": "result-uuid",
  "format": "PDF"
}
```

Formats:

- `JSON`
- `CSV`
- `XLSX`
- `PDF`

Endpoints:

| Method | Endpoint                | Purpose                    |
| ------ | ----------------------- | -------------------------- |
| POST   | `/exports`              | Generate an export.        |
| GET    | `/exports`              | List accessible exports.   |
| GET    | `/exports/:id`          | Get export metadata.       |
| GET    | `/exports/:id/download` | Stream the generated file. |

Exports are access-scoped to the report. The implementation stores generated export data in the
application database and streams it; it does not currently require S3 or Cloudinary.

## 21. Learning Resource Endpoints

| Method | Endpoint                  | Purpose                   |
| ------ | ------------------------- | ------------------------- |
| GET    | `/learning-resources`     | List/filter resources.    |
| POST   | `/learning-resources`     | Admin creates a resource. |
| PATCH  | `/learning-resources/:id` | Admin updates a resource. |
| DELETE | `/learning-resources/:id` | Admin deletes a resource. |

Resource properties:

| Property         | Meaning                                                              |
| ---------------- | -------------------------------------------------------------------- |
| `title`          | Resource title.                                                      |
| `description`    | Optional summary.                                                    |
| `provider`       | Publisher, platform, or ministry.                                    |
| `url`            | Valid external URL.                                                  |
| `resourceType`   | Article, course, video, podcast, book, Bible study, or another type. |
| `competencyTags` | Tags used to match resources to recommendations.                     |
| `isActive`       | Whether the resource may be attached.                                |

Filters are `isActive`, `provider`, `competency`, `search`, `page`, and `limit`.

## 22. Analytics and Workspaces

### PM

```http
GET /api/v1/analytics/pm/me
```

Returns the latest completed final result when one exists. `latestResult: null` is expected when no
report has been generated, even if an attempt was submitted.

```http
GET /api/v1/analytics/pm/self-assessment/:cycleId
```

Returns the PM's submitted self-only summary before final report generation. It does not claim to be
the final multi-rater result.

### Supervisor

```http
GET /api/v1/analytics/supervisor/portfolio
```

Returns scoped PM portfolio and result/progress information.

### Admin

```http
GET /api/v1/analytics/admin/overview
GET /api/v1/analytics/admin/users
GET /api/v1/analytics/admin/assessment-flows
GET /api/v1/analytics/admin/insights
```

User analytics filters:

- `regionId`
- `role`
- `status`
- `from`
- `to`

Assessment flow and insight filters:

- `cycleId`
- `role`
- `cycleStatus`
- `participantStatus`
- `reportStatus`
- `from`
- `to`

Role and status filter values are case-insensitive and normalized.

### Work queue

```http
GET /api/v1/workspaces/me
```

Returns role-aware participation, attempts, commentary/report work where applicable, and unread
notification count. Stakeholders appear through their own feedback requests and attempts, not as PM
self-participation.

## 23. Email and Notification Events

Implemented communication covers:

- Role-aware user invitation.
- Account activation/welcome.
- Password reset and password changed.
- Assessment assigned/open.
- Daily pending assessment reminder.
- Assessment submission confirmation.
- Feedback submission notification.
- Draft cycle overdue reminder for admins.
- Supervisor review/report-related communication.
- Report-ready email with attachment.

Emails use simple responsive HTML. Background side effects are placed in the outbox for retryable
delivery.

## 24. Complete Example

Assume:

- Admin: Ada.
- Supervisor: Samuel.
- PM: Pat.
- BA: Bea.
- LCI: Lee.

Flow:

1. Ada onboards all users and assigns Samuel as Pat's supervisor.
2. Ada assigns Bea and Lee to Pat.
3. Ada creates and activates separate PM, BA, and LCI templates.
4. Ada creates a template-based cycle with all three role template IDs.
5. Ada publishes it. It becomes `SCHEDULED` or `ACTIVE`.
6. The worker activates it and sends role-specific assignment emails.
7. Pat starts without `targetPmId` and receives only PM questions.
8. Bea starts with Pat's ID and receives only BA questions.
9. Lee starts with Pat's ID and receives only LCI questions.
10. Each answer is type-validated and evidence-validated.
11. Each respondent submits and receives confirmation.
12. The cycle reaches its end date or Ada starts review early.
13. Missing stakeholder submissions are recorded but do not block review.
14. Samuel opens his commentary task, saves drafts, and finally sends `submit: true`.
15. Samuel or Ada generates Pat's report.
16. Deterministic scores combine self and submitted stakeholder evidence.
17. AI enriches the summary, insights, recommendations, partnership health, and risks.
18. Database learning resources are matched to recommendation competency keys.
19. Pat can view the report through report or PM analytics endpoints.
20. A PDF export can be created, emailed, and downloaded.
21. Ada and Samuel use progress/analytics endpoints for operational oversight.

## 25. Important Business Rules

- Templates and cycles begin in draft and are validated at activation/publication.
- Separate PM, BA, and LCI templates are supported in one cycle.
- Role-specific questions never cross into another respondent's attempt.
- Templates are copied into cycles, protecting historical assessments from later edits.
- PMs must have supervisors.
- Stakeholders must be assigned to the target PM.
- Only active cycles accept answers.
- Only the attempt owner can answer or submit.
- AI validates evidence but does not override numeric choices.
- Missing stakeholder feedback does not prevent closure.
- Supervisor commentary must be explicitly submitted, not merely saved as a draft.
- Final reports are not automatic on cycle completion.
- A completed report is unique per PM and cycle.
- PMs see aggregate report findings, not raw stakeholder answers.
- Recommendations are omitted for competencies scoring at least 95.
- Learning resources come from the database and must match a recommendation.
- Transactional outbox delivery protects emails, notifications, and audits from transient failures.
