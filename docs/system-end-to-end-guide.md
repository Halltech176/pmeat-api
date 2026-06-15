# PMEAT End-to-End System Guide

This is the operational overview of PMEAT. For request-by-request fields and examples, use
`.codex-docs/POSTMAN_API_DOCUMENTATION.md` and the generated Postman collection. For question
scoring details, use `docs/complete-assessment-lifecycle-reference.md`.

## 1. Actors and Responsibilities

### Admin

- Manages users, roles, permissions, regions, templates, cycles, resources, and platform reporting.
- Creates draft templates and edits their complete structure before activation.
- Creates cycles, publishes them, manually starts review when necessary, completes/cancels cycles,
  and enables public read-only previews.
- Sees organization-wide workspaces, analytics, audit logs, reports, exports, and risk summaries.
- Cannot bypass template/cycle publication validation merely by holding the admin role.

### Supervisor

- Sees only PMs assigned through `User.supervisorId`.
- Tracks PM and stakeholder participation for those PMs.
- Receives review tasks, saves commentary drafts, explicitly submits commentary, generates one or
  many PM reports, and acknowledges risks in scope.
- A saved commentary stays `PENDING` until `submit: true`; this supports drafting without accidental
  publication.

### Partnership Manager (PM)

- Completes the PM self-assessment for eligible active cycles.
- May onboard and manage assigned BA/LCI stakeholders where permissions allow.
- Sees own workspace, own attempts, own cycle analytics, own completed reports, recommendations,
  resources, partnership health, and risks.
- Never receives stakeholder identities, individual stakeholder answers, raw AI reasoning, or
  internal source snapshots in PM report projections.

### Business Affiliate (BA) and Local Community Institution (LCI)

- Receive feedback requests only for PMs to whom they are assigned.
- Answer the role-specific cycle snapshot for the requested PM.
- See their own feedback work queue and attempts, not the PM's report or another stakeholder's
  answers.
- Stakeholder responses are scored deterministically but do not use the PM narrative AI-validation
  gate.

## 2. Platform Setup

1. Seed regions, permissions, roles, an admin, assessment templates, and learning resources.
2. Invite or onboard users with canonical roles: `ADMIN`, `SUPERVISOR`, `PM`, `BA`, and `LCI`.
   Every create/onboard payload must explicitly supply an active `regionId`; PMEAT never assigns a
   default region implicitly.
3. Every PM must have a supervisor before PM onboarding completes.
4. Assign BA/LCI users to PMs through PM assignments.
5. Authentication issues short-lived access tokens and rotating persisted refresh tokens.
6. Authorization combines permission checks, role checks, and ownership/scope policies.

Important user states are `pending`, `active`, `inactive`, `suspended`, and `deleted`. Only active,
non-deleted users are included in cycle launch snapshots.

## 3. Template Design

Templates are reusable definitions, not live assessment records.

Core properties:

- `name`, `description`: administrative identity.
- `targetRoles`: one or more of `PM`, `BA`, `LCI`.
- `status`: `DRAFT` by default; `ACTIVE` only after validation.
- `classificationThresholds`: exactly four unique thresholds for `EXCEPTIONAL`, `STRONG`,
  `DEVELOPING`, and `NEEDS_SUPPORT`.
- `sections`: ordered competency groups.
- `questions`: ordered typed prompts within a section.
- `options`: scored choices for choice question types.

Question types:

- `RATING`: `ratingValue`, bounded by `minScore` and `maxScore`.
- `SINGLE_CHOICE`: one `selectedOptionValue`.
- `MULTIPLE_CHOICE`: `selectedOptionValues`; scores are normalized against the configured option
  range.
- `BOOLEAN`: `booleanValue`, mapped through `trueScore` and `falseScore`.
- `TEXT`: `textValue`; narrative-only input is not numerically scored.

Unknown fields and multiple answer-value fields are rejected. Required narrative evidence is
validated independently from the selected/rating value.

Draft templates may be incomplete and freely edited. Activation verifies:

- At least four valid classification thresholds.
- At least one target role.
- At least one section and at least one question per section.
- Valid type-specific scoring configuration and unique order/value constraints.

An active template can be deactivated or cloned. Existing cycles are unaffected by later template
edits because cycles own snapshots.

## 4. Cycle Creation and Publication

Cycle properties include `name`, `description`, `frequency`, `creationMode`, `startDate`, `endDate`,
`reviewEndDate`, `targetRoles`, `roleTemplateIds`,
`classificationThresholds`, status/audit fields,
and copied `sections`.

### Template-Based Cycle

`roleTemplateIds` maps every targeted role to an active compatible template:

```json
{
  "targetRoles": ["PM", "BA", "LCI"],
  "roleTemplateIds": {
    "PM": "pm-template-id",
    "BA": "ba-template-id",
    "LCI": "lci-template-id"
  }
}
```

The backend validates each mapping. A BA or LCI slot cannot use a PM-only template, and a PM slot
cannot use a stakeholder-only template. Sections/questions/options and classification thresholds
are copied into cycle-owned records at creation.

### Custom Cycle

A custom cycle supplies its own sections, questions, options, and thresholds. It cannot reference
templates.

### Lifecycle

`DRAFT -> SCHEDULED -> ACTIVE -> UNDER_REVIEW -> COMPLETED`

- Publishing a future cycle sets `SCHEDULED`.
- Publishing a currently open cycle sets `ACTIVE`.
- A five-minute worker activates scheduled cycles when `startDate` arrives.
- At `endDate`, the worker moves the cycle to `UNDER_REVIEW`.
- An admin may call the review endpoint early when the policy allows.
- At `reviewEndDate`, the worker completes the cycle.
- Admins may complete manually when the completion policy allows.
- Draft cycles whose start date has passed trigger one daily admin reminder.

Publication rejects invalid dates, globally overlapping target-role windows, missing role templates,
incomplete structure, or invalid thresholds.

## 5. Participation Snapshot

Publication creates stable work records:

- One `AssessmentParticipant` for every eligible active PM across the platform.
- One `FeedbackRequest` per eligible PM assignment and targeted BA/LCI stakeholder.
- One `SupervisorCommentary` task for every included PM with a supervisor.

Later user/template assignment changes do not silently rewrite the already-published questionnaire.
This preserves auditability and explains exactly who was expected to participate.

## 6. Attempt Flow

1. The user calls `POST /assessment-attempts/start`.
2. PM self-assessment uses the PM participant and `SELF` sections.
3. BA/LCI feedback requires `targetPmId`, an eligible feedback request, and the matching
   role-targeted `STAKEHOLDER` sections.
4. Starting is idempotent for the user/cycle/target combination.
5. Answers are saved with `PATCH /:id/responses`.
6. The compact response returns `nextAction`, `nextQuestion`, and `canSubmit`.
7. PM narrative evidence may trigger AI follow-up questions. AI validates evidence quality; it does
   not replace or invent the numeric score.
8. Submission verifies every required typed answer and required evidence.
9. Submission atomically marks the attempt plus participant/feedback request as `SUBMITTED`.

Attempts can only be edited by their respondent while the cycle is active. Supervisors/admins may
read scoped attempts and aggregation but cannot answer on behalf of a respondent.

## 7. Scoring and Classification

Every scored answer is normalized to a percentage using the question's configured minimum and
maximum possible score. Competency scores aggregate normalized scored questions; text-only
questions contribute evidence but no numeric value.

Reports preserve:

- Self score.
- Aggregate stakeholder score.
- Combined score.
- Classification.
- Alignment gap between self and stakeholder perception.
- Evidence count.

Classification uses the cycle snapshot thresholds, not the current source template. The highest
threshold not exceeding the score wins. Insufficient scored data yields `INSUFFICIENT_DATA`.

The AI evidence result affects whether a PM may submit and supplies validated qualitative context.
It is not an additional numeric assessor and does not arbitrarily raise or lower selected scores.

## 8. Review and Missing Feedback

When a cycle enters review:

- Incomplete PM/BA/LCI users receive the closed-without-submission email and notification.
- PMs with all assigned stakeholder feedback submitted receive completion communication.
- Supervisors receive one review task per PM whose self-assessment was submitted.
- Missing BA/LCI feedback remains visible as missing participation; the system does not fabricate it.

Supervisors may draft commentary. Only `submit: true` changes commentary to `SUBMITTED`. Report
generation requires a submitted PM self-assessment and submitted supervisor commentary. Available
stakeholder submissions are aggregated; missing feedback reduces stakeholder coverage and must be
interpreted as incomplete evidence.

## 9. Result Generation

`POST /reports/generate` handles one PM. `POST /reports/generate/bulk` accepts up to 100 unique PM
IDs and returns per-PM outcomes.

Generation produces one immutable result per cycle/PM:

- Overall classification and score.
- Ordered competency results and alignment gaps.
- Evidence-grounded insights.
- High-threshold recommendations only where action is justified.
- Curated learning resources matched from active database resources.
- Partnership-health dimensions/classification.
- Risk alerts.
- Executive summary and source snapshot for authorized internal use.

A unique database constraint and service conflict rule prevent duplicate successful generation.
Failed generation can be retried through the controlled retry path.

## 10. Delivery, Privacy, and Exports

The result transaction also writes durable outbox events. The worker:

- Emails the PM with a professional PDF attachment and authenticated report link.
- Creates the PM report-ready notification.
- Emails/notifies the supervisor that results were generated and shared.
- Persists the report-generation audit event.

PM serializers hide stakeholder identities/answers, raw source evidence, model metadata, and
internal numeric fields not intended for the PM view.

Explicit exports support `JSON`, `CSV`, `XLSX`, and `PDF`. Artifacts are immutable and downloaded
through authenticated ownership checks. They are stored in the database in the current
implementation; object storage can replace the artifact adapter later without changing report
business rules.

## 11. Workspaces, Analytics, and Audit

- `/workspaces/me` returns actionable role-specific queues, not broad analytics.
- PM analytics supports latest completed result and cycle-specific self-assessment analytics.
- Supervisor analytics aggregates only supervised PMs.
- Admin analytics supports user-region analysis plus global assessment-flow, insight, health, risk, role, status, and
  date filtering as documented in Postman.
- Audit logs retain actor IDs and populate available actor identity data while preserving records
  when an actor is later deleted.

## 12. Main Endpoint Sequence

```text
POST /users/onboard
POST /users/pm-assignments
POST /assessment-templates
POST /assessment-templates/:id/sections
POST /assessment-templates/sections/:id/questions
POST /assessment-templates/:id/activate
POST /assessment-cycles
POST /assessment-cycles/:id/publish
POST /assessment-attempts/start
PATCH /assessment-attempts/:id/responses
PATCH /assessment-attempts/:id/follow-up-responses/:followUpId
POST /assessment-attempts/:id/submit
POST /assessment-cycles/:id/review
PATCH /reports/commentaries/:id
POST /reports/generate or /reports/generate/bulk
GET /reports/:id
POST /report-exports
GET /report-exports/:id/download
```

The complete endpoint inventory is generated at `postman/ENDPOINT_INDEX.md`.
