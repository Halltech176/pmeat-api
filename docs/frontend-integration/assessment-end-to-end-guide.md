# PMEAT Assessment End-to-End Frontend Integration Guide

## Purpose

This document is the single frontend integration guide for the PMEAT assessment flow.

It covers:

- the assessment lifecycle from draft cycle setup to final report consumption
- who can perform each action
- all assessment-related endpoints the frontend is expected to use
- request formats and response formats
- attempt-taking rules
- AI validation and follow-up handling
- results, recommendations, commentary, exports, and analytics
- business rules the frontend should enforce or at least understand

All routes below are relative to:

```text
/api/v1
```

## Roles and what they can do

| Role | Main responsibility in the assessment flow |
| --- | --- |
| `ADMIN` | Creates templates and cycles, publishes cycles, monitors progress, starts review, completes cycles, generates reports, manages learning resources, sees all analytics |
| `SUPERVISOR` | Monitors PM portfolio progress, reads attempts in scope, saves/submits commentary, generates reports for PMs in scope, sees supervisor analytics |
| `PM` | Takes self-assessments, reads own reports, reads PM analytics, sees own workspace |
| `BA` | Gives stakeholder feedback for assigned PMs |
| `LCI` | Gives stakeholder feedback for assigned PMs |

## High-level lifecycle

1. Admin creates a cycle in `DRAFT`.
2. Admin defines the questionnaire using either:
   - `TEMPLATE_BASED` mode with role templates, or
   - `CUSTOM` mode with inline sections and questions.
3. Admin publishes the cycle.
4. The cycle becomes:
   - `SCHEDULED` if `startDate` is in the future, or
   - `ACTIVE` if it should start immediately.
5. PM starts a self-assessment attempt.
6. BA and LCI users start stakeholder attempts against assigned PMs.
7. Users save answers one question at a time.
8. PM answers may trigger AI follow-up questions when narrative evidence is weak or inconsistent.
9. Users submit attempts.
10. Supervisors and admins monitor cycle progress and aggregation.
11. Cycle moves to `UNDER_REVIEW` manually or after the response window closes.
12. Supervisors save or submit commentary.
13. Admins or supervisors generate reports after the cycle is closed for responses.
14. PMs consume results, recommendations, partnership health, and risks.

## Core statuses and enums

### Cycle status

- `DRAFT`
- `SCHEDULED`
- `ACTIVE`
- `UNDER_REVIEW`
- `COMPLETED`
- `CANCELLED`

### Attempt status

- `IN_PROGRESS`
- `SUBMITTED`

### Audience

- `SELF`
- `STAKEHOLDER`

### AI validation status

- `NOT_RUN`
- `PASSED`
- `NEEDS_FOLLOW_UP`
- `EXHAUSTED_REVIEW_REQUIRED`
- `FAILED`

### Commentary status

- `PENDING`
- `SUBMITTED`

### Report status

- `PENDING`
- `PROCESSING`
- `COMPLETED`
- `FAILED`

### Result classification

- `EXCEPTIONAL`
- `STRONG`
- `DEVELOPING`
- `NEEDS_SUPPORT`
- `INSUFFICIENT_DATA`

## Shared response format

### Success envelope

```json
{
  "success": true,
  "message": "Assessment cycle updated successfully.",
  "data": {},
  "meta": {}
}
```

### Created response

```json
{
  "success": true,
  "message": "Assessment attempt started successfully.",
  "data": {
    "id": "uuid"
  }
}
```

### Error envelope

```json
{
  "success": false,
  "error": {
    "code": "UNPROCESSABLE_ENTITY",
    "message": "Assessment cycle is not active.",
    "statusCode": 422,
    "details": {
      "expectedField": "ratingValue"
    },
    "path": "/api/v1/assessment-attempts/start",
    "method": "POST",
    "timestamp": "2026-06-22T00:00:00.000Z",
    "correlationId": "uuid"
  }
}
```

### Pagination

```json
{
  "success": true,
  "message": "Assessment attempts retrieved successfully.",
  "data": [],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 100,
    "totalPages": 5
  }
}
```

## Frontend-first flow

### PM self-assessment flow

1. Call `GET /assessment-cycles/active/me`.
2. Let the PM choose an active cycle.
3. Call `POST /assessment-attempts/start` with `assessmentCycleId` only.
4. Read the returned attempt or fetch `GET /assessment-attempts/me/:id`.
5. Render the cycle sections and questions included in the attempt.
6. Save each answer with `PATCH /assessment-attempts/:id/responses`.
7. If the saved response returns pending AI follow-ups, render them inline and save with `PATCH /assessment-attempts/:id/follow-up-responses/:followUpId`.
8. When all required questions are complete, call `POST /assessment-attempts/:id/submit`.
9. After submission, redirect to a summary, workspace, or report-related screen.

### Stakeholder feedback flow

1. BA or LCI gets assigned feedback work.
2. Frontend can read work queue from `GET /workspaces/me`.
3. Start attempt with `POST /assessment-attempts/start` and include both:
   - `assessmentCycleId`
   - `targetPmId`
4. Save answers one at a time.
5. Submit attempt.

### Supervisor review flow

1. Monitor progress using:
   - `GET /assessment-attempts/cycle/:id/summary`
   - `GET /assessment-attempts/cycle/:id`
   - `GET /assessment-attempts/cycle/:id/progress`
   - `GET /assessment-attempts/cycle/:id/aggregation`
2. Read commentary tasks using `GET /reports/commentaries`.
3. Save or submit commentary using `PATCH /reports/commentaries/:id`.
4. Generate reports after the cycle is closed for responses.

## Endpoint inventory

## 1. Assessment templates

These are mainly admin-facing authoring endpoints, but they matter because template-based cycles depend on them.

| Endpoint | Purpose | Allowed roles |
| --- | --- | --- |
| `GET /assessment-templates` | List templates | `ADMIN`, `SUPERVISOR`, `PM`, `BA`, `LCI` with template read permission |
| `POST /assessment-templates` | Create template | `ADMIN` |
| `GET /assessment-templates/:id` | Get template details | Read roles |
| `PATCH /assessment-templates/:id` | Update template | `ADMIN` |
| `DELETE /assessment-templates/:id` | Delete template | `ADMIN` |
| `POST /assessment-templates/:id/activate` | Activate template | `ADMIN` |
| `POST /assessment-templates/:id/draft` | Return template to draft | `ADMIN` |
| `POST /assessment-templates/:id/deactivate` | Deactivate template | `ADMIN` |
| `POST /assessment-templates/:id/clone` | Clone template | `ADMIN` |
| `POST /assessment-templates/:id/sections` | Add template section | `ADMIN` |
| `PATCH /assessment-templates/sections/:id` | Update template section | `ADMIN` |
| `DELETE /assessment-templates/sections/:id` | Delete template section | `ADMIN` |
| `POST /assessment-templates/sections/:id/questions` | Add question(s) to section | `ADMIN` |
| `PATCH /assessment-templates/questions/:id` | Update question | `ADMIN` |
| `DELETE /assessment-templates/questions/:id` | Delete question | `ADMIN` |

### Template create body

```json
{
  "name": "PM Core Assessment",
  "description": "Template for PM performance review",
  "targetRoles": ["PM", "BA", "LCI"],
  "classificationThresholds": [
    { "classification": "EXCEPTIONAL", "minPercent": 90 },
    { "classification": "STRONG", "minPercent": 75 },
    { "classification": "DEVELOPING", "minPercent": 60 },
    { "classification": "NEEDS_SUPPORT", "minPercent": 0 }
  ],
  "phiAllocation": {
    "PM": 30,
    "BA": 30,
    "LCI": 40
  },
  "gradeBands": [
    { "minScore": 90, "maxScore": 100, "grade": "A", "label": "Excellent" }
  ],
  "sections": []
}
```

## 2. Assessment cycles

| Endpoint | Purpose | Allowed roles |
| --- | --- | --- |
| `GET /assessment-cycles` | List cycles | Read roles |
| `GET /assessment-cycles/active/me` | List active cycles relevant to current user | Signed-in eligible user |
| `POST /assessment-cycles` | Create draft or immediate active cycle | `ADMIN` |
| `GET /assessment-cycles/:id` | Get full cycle details and structure | Read roles |
| `PATCH /assessment-cycles/:id` | Update cycle | `ADMIN` |
| `POST /assessment-cycles/:id/import-from-cycle` | Import one role's structure from another cycle | `ADMIN` |
| `POST /assessment-cycles/:id/publish` | Publish cycle | `ADMIN` |
| `POST /assessment-cycles/:id/cancel` | Cancel cycle | `ADMIN` |
| `POST /assessment-cycles/:id/complete` | Mark completed | `ADMIN` |
| `POST /assessment-cycles/:id/review` | Move to review | `ADMIN` |
| `POST /assessment-cycles/:id/share` | Enable public preview share | `ADMIN` |
| `DELETE /assessment-cycles/:id/share` | Revoke public preview share | `ADMIN` |
| `DELETE /assessment-cycles/:id` | Delete draft | `ADMIN` |
| `POST /assessment-cycles/:id/sections` | Add section(s) | `ADMIN` |
| `PATCH /assessment-cycles/sections/:id` | Update section | `ADMIN` |
| `DELETE /assessment-cycles/sections/:id` | Delete section | `ADMIN` |
| `POST /assessment-cycles/sections/:id/questions` | Add question(s) | `ADMIN` |
| `PATCH /assessment-cycles/questions/:id` | Update question | `ADMIN` |
| `DELETE /assessment-cycles/questions/:id` | Delete question | `ADMIN` |
| `GET /public/assessment-cycles/:token` | Read public preview | Public |

### Create cycle body

```json
{
  "name": "Q3 2026 PM Assessment",
  "description": "Quarterly PM review cycle",
  "frequency": "QUARTERLY",
  "startDate": "2026-07-10T00:00:00.000Z",
  "endDate": "2026-07-31T23:59:59.999Z",
  "creationMode": "TEMPLATE_BASED",
  "roleTemplateIds": {
    "PM": "uuid",
    "BA": "uuid",
    "LCI": "uuid"
  },
  "frontendUrl": "https://frontend.example.com/assessments",
  "reviewEndDate": "2026-08-10T23:59:59.999Z",
  "regionIds": ["uuid"],
  "targetRoles": ["PM", "BA", "LCI"],
  "status": "DRAFT"
}
```

### Custom cycle body

```json
{
  "name": "Custom Q3 Cycle",
  "frequency": "QUARTERLY",
  "startDate": "2026-07-10T00:00:00.000Z",
  "endDate": "2026-07-31T23:59:59.999Z",
  "creationMode": "CUSTOM",
  "targetRoles": ["PM", "BA"],
  "classificationThresholds": [
    { "classification": "EXCEPTIONAL", "minPercent": 90 },
    { "classification": "STRONG", "minPercent": 75 },
    { "classification": "DEVELOPING", "minPercent": 60 },
    { "classification": "NEEDS_SUPPORT", "minPercent": 0 }
  ],
  "phiAllocation": {
    "PM": 30,
    "BA": 30,
    "LCI": 40
  },
  "gradeBands": [
    { "minScore": 90, "maxScore": 100, "grade": "A", "label": "Excellent" }
  ],
  "sections": [
    {
      "title": "Self Assessment",
      "description": "PM self review",
      "order": 1,
      "audience": "SELF",
      "targetRole": "PM",
      "questions": []
    }
  ]
}
```

### Cycle response shape

`GET /assessment-cycles/:id` returns a serialized cycle with:

- `id`
- `name`
- `description`
- `frequency`
- `creationMode`
- `startDate`
- `endDate`
- `frontendUrl`
- `roleTemplateIds`
- `regionIds`
- `regions`
- `targetRoles`
- `targetRoleSummaries`
- `status`
- `publishedAt`
- `reviewEndDate`
- `cancellationReason`
- `createdById`
- `updatedById`
- `publicShareEnabled`
- `publicSharedAt`
- `createdAt`
- `updatedAt`
- `sections[]`

Each cycle `section` contains:

- `id`
- `title`
- `description`
- `order`
- `audience`
- `targetRole`
- `targetRoles`
- `createdAt`
- `updatedAt`
- `questions[]`

Each `question` contains:

- `id`
- `questionText`
- `description`
- `helpText`
- `narrativePrompt`
- `requiresNarrative`
- `questionType`
- `scoringMode`
- `trueOptionValue`
- `isRequired`
- `order`
- `scaleSize`
- `options[]`

Each `option` contains:

- `id`
- `label`
- `value`
- `order`

## 3. Assessment attempts

| Endpoint | Purpose | Allowed roles |
| --- | --- | --- |
| `POST /assessment-attempts/start` | Start or resume an attempt | `PM`, `BA`, `LCI`, admin-capable users with permission |
| `GET /assessment-attempts/me` | List my attempts | Current participant |
| `GET /assessment-attempts/me/:id` | Get my attempt details | Current participant |
| `PATCH /assessment-attempts/:id/responses` | Save one answer | Attempt owner or scoped admin/supervisor |
| `PATCH /assessment-attempts/:id/follow-up-responses/:followUpId` | Answer AI follow-up | Attempt owner or scoped admin/supervisor |
| `POST /assessment-attempts/:id/submit` | Submit attempt | Attempt owner |
| `GET /assessment-attempts/cycle/:id/summary` | Summary by PM/cycle | `ADMIN`, `SUPERVISOR` |
| `GET /assessment-attempts/cycle/:id` | Cycle roster | `ADMIN`, `SUPERVISOR` |
| `GET /assessment-attempts/cycle/:id/aggregation` | Submitted feedback aggregation | `ADMIN`, `SUPERVISOR` |
| `GET /assessment-attempts/cycle/:id/progress` | Status breakdown | `ADMIN`, `SUPERVISOR` |
| `GET /assessment-attempts` | General attempt list | Scoped read users |
| `GET /assessment-attempts/:id` | Attempt detail | Owner, admin, scoped supervisor |
| `GET /assessment-attempts/:id/result-breakdown` | Attempt result breakdown view | Owner, admin, scoped supervisor |

### Start attempt request

#### PM self-assessment

```json
{
  "assessmentCycleId": "uuid"
}
```

#### BA or LCI stakeholder feedback

```json
{
  "assessmentCycleId": "uuid",
  "targetPmId": "uuid"
}
```

### Start attempt business rules

- Cycle must be `ACTIVE`.
- Current time must be within `startDate` and `endDate`.
- PM self-assessment must not include `targetPmId`.
- BA and LCI attempts must include `targetPmId`.
- Stakeholders can only assess PMs assigned to them.
- User must hold at least one role targeted by the cycle.

### Start attempt: request and response contract

Purpose:

- Creates a new in-progress attempt when one does not already exist.
- Returns the existing in-progress attempt when the user already started but has not submitted.
- Rejects the request when the attempt was already submitted.

Endpoint:

```http
POST /assessment-attempts/start
```

#### Use case 1: PM starts self-assessment

Request:

```json
{
  "assessmentCycleId": "cycle_001"
}
```

When to use:

- signed-in user is a `PM`
- the cycle targets `PM`
- the PM is an included participant in that cycle

#### Use case 2: BA starts stakeholder feedback for a PM

Request:

```json
{
  "assessmentCycleId": "cycle_001",
  "targetPmId": "pm_001"
}
```

When to use:

- signed-in user is `BA`
- the cycle targets `BA`
- the BA is assigned to that PM for the launched cycle

#### Use case 3: LCI starts stakeholder feedback for a PM

Request:

```json
{
  "assessmentCycleId": "cycle_001",
  "targetPmId": "pm_001"
}
```

When to use:

- signed-in user is `LCI`
- the cycle targets `LCI`
- the LCI is assigned to that PM for the launched cycle

#### Start attempt validation rules

- `assessmentCycleId` is required and must be a UUID.
- `targetPmId` is optional in schema, but required for stakeholder flows.
- `targetPmId` is not allowed for PM self-assessment.
- User must have been included when the cycle launched:
  - PMs must have a participant record.
  - BA/LCI users must have a feedback request record.
- If an in-progress attempt already exists for the same user, cycle, and target PM, the endpoint returns that attempt instead of creating a new one.
- If a submitted attempt already exists for the same user, cycle, and target PM, the endpoint returns a conflict error.

#### Successful response shape

```json
{
  "success": true,
  "message": "Assessment attempt started successfully.",
  "data": {
    "id": "attempt_001",
    "assessmentCycleId": "cycle_001",
    "userId": "pm_001",
    "targetPmId": null,
    "audience": "SELF",
    "respondentRole": "PM",
    "participantId": "participant_001",
    "feedbackRequestId": null,
    "status": "IN_PROGRESS",
    "totalScore": null,
    "averageScore": null,
    "maxScore": null,
    "aiValidationStatus": "NOT_RUN",
    "aiValidationSummary": null,
    "aiFollowUpQuestions": [],
    "startedAt": "2026-07-10T09:00:00.000Z",
    "submittedAt": null,
    "createdAt": "2026-07-10T09:00:00.000Z",
    "updatedAt": "2026-07-10T09:00:00.000Z",
    "assessmentCycle": {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "status": "ACTIVE",
      "startDate": "2026-07-10T00:00:00.000Z",
      "endDate": "2026-07-31T23:59:59.999Z",
      "targetRoles": ["PM", "BA", "LCI"]
    }
  }
}
```

#### Frontend behavior for start attempt

- Treat the response as both create-or-resume.
- Do not assume a fresh attempt was created.
- Use the returned `id` as the source of truth for all later save, follow-up, and submit calls.
- If the backend returns an existing in-progress attempt, resume from that attempt state.

### Save response request

The backend accepts exactly one logical answer per save.

#### Preferred body

```json
{
  "response": {
    "cycleQuestionId": "uuid",
    "ratingValue": 4,
    "narrativeEvidence": "I provided clear examples and evidence that support this rating."
  }
}
```

#### Alternate accepted body

```json
{
  "responses": [
    {
      "cycleQuestionId": "uuid",
      "selectedOptionValue": "good",
      "narrativeEvidence": "Specific evidence text here."
    }
  ]
}
```

### Required answer field by question type

| Question type | Required answer field |
| --- | --- |
| `RATING` | `ratingValue` |
| `BOOLEAN` | `booleanValue` |
| `SINGLE_CHOICE` | `selectedOptionValue` |
| `MULTIPLE_CHOICE` | `selectedOptionValues` |
| `DROPDOWN` | `selectedOptionValue` |

### Response validation rules

- `cycleQuestionId` must belong to the attempt's cycle and audience.
- Wrong answer field for the question type returns `422`.
- Extra answer fields also return `422`.
- `RATING` must be within the question scale.
- Selected option values must exist on the question.
- `selectedOptionValues` must contain at least one item for `MULTIPLE_CHOICE`.
- `narrativeEvidence` is required when `requiresNarrative` is `true`.
- `narrativeEvidence` length is `20` to `5000` characters when provided.

### Save response: request and response contract

Purpose:

- Saves or updates one question response on an in-progress attempt.
- Runs AI validation for PM self-assessment answers.
- Skips AI validation for stakeholder answers.
- Returns the updated attempt after the save.

Endpoint:

```http
PATCH /assessment-attempts/:id/responses
```

#### Supported request formats

Preferred:

```json
{
  "response": {
    "cycleQuestionId": "cycle_q_001",
    "ratingValue": 4,
    "narrativeEvidence": "I used scheduled check-ins and documented action items."
  }
}
```

Also accepted:

```json
{
  "responses": [
    {
      "cycleQuestionId": "cycle_q_001",
      "ratingValue": 4,
      "narrativeEvidence": "I used scheduled check-ins and documented action items."
    }
  ]
}
```

Important:

- `responses` must contain exactly one item.
- The frontend should treat this as a single-answer endpoint, not a batch save endpoint.

#### Use case 1: save PM rating answer with narrative

```json
{
  "response": {
    "cycleQuestionId": "cycle_q_001",
    "ratingValue": 4,
    "narrativeEvidence": "I used scheduled check-ins and documented action items."
  }
}
```

#### Use case 2: save stakeholder boolean answer

```json
{
  "response": {
    "cycleQuestionId": "cycle_q_010",
    "booleanValue": true
  }
}
```

#### Use case 3: save single-choice answer

```json
{
  "response": {
    "cycleQuestionId": "cycle_q_020",
    "selectedOptionValue": "good",
    "narrativeEvidence": "The PM consistently closed agreed actions on time."
  }
}
```

#### Use case 4: save multiple-choice answer

```json
{
  "response": {
    "cycleQuestionId": "cycle_q_030",
    "selectedOptionValues": ["communication", "planning"],
    "narrativeEvidence": "These were the strongest areas during the cycle."
  }
}
```

#### Save response behavior by audience

For `SELF` attempts:

- Backend runs AI validation after save.
- Saved response may come back as:
  - `PASSED`
  - `NEEDS_FOLLOW_UP`
  - `EXHAUSTED_REVIEW_REQUIRED`
- If the same exact value is saved again, existing AI state may be reused.
- If the existing state is already `EXHAUSTED_REVIEW_REQUIRED`, prior follow-ups are preserved.

For `STAKEHOLDER` attempts:

- Backend does not require AI validation.
- Saved response is treated as passed for AI purposes.
- `aiValidationSummary` will indicate that AI is not required for stakeholder feedback.

#### Successful response pattern after save

```json
{
  "success": true,
  "message": "Assessment responses saved successfully.",
  "data": {
    "id": "attempt_001",
    "assessmentCycleId": "cycle_001",
    "userId": "pm_001",
    "targetPmId": null,
    "audience": "SELF",
    "respondentRole": "PM",
    "participantId": "participant_001",
    "feedbackRequestId": null,
    "status": "IN_PROGRESS",
    "totalScore": null,
    "averageScore": null,
    "maxScore": null,
    "aiValidationStatus": "NEEDS_FOLLOW_UP",
    "aiValidationSummary": "The score and narrative need clarification.",
    "aiFollowUpQuestions": [
      "Please provide one specific example that clearly supports your selected rating."
    ],
    "startedAt": "2026-07-10T09:00:00.000Z",
    "submittedAt": null,
    "createdAt": "2026-07-10T09:00:00.000Z",
    "updatedAt": "2026-07-10T09:05:00.000Z",
    "responses": [
      {
        "id": "resp_001",
        "cycleQuestionId": "cycle_q_001",
        "ratingValue": 4,
        "textValue": null,
        "booleanValue": null,
        "selectedOptionValue": null,
        "selectedOptionValues": null,
        "narrativeEvidence": "I used scheduled check-ins and documented action items.",
        "updatedAt": "2026-07-10T09:05:00.000Z"
      }
    ],
    "assessmentCycle": {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "status": "ACTIVE",
      "startDate": "2026-07-10T00:00:00.000Z",
      "endDate": "2026-07-31T23:59:59.999Z",
      "targetRoles": ["PM", "BA", "LCI"]
    }
  }
}
```

#### Frontend behavior after save

- Read `data.aiValidationStatus` after every PM self-assessment save.
- If `NEEDS_FOLLOW_UP`, immediately render the follow-up prompt flow.
- If `PASSED`, the main question can be treated as complete.
- If `EXHAUSTED_REVIEW_REQUIRED`, treat the question as complete enough for submit, but flag it visually for review context.
- If stakeholder attempt, do not block progress waiting for AI follow-up states.

### Save response response shape

Saving a response returns the attempt in compact form. The frontend should read at least:

- `id`
- `assessmentCycleId`
- `userId`
- `targetPmId`
- `audience`
- `respondentRole`
- `status`
- `totalScore`
- `averageScore`
- `maxScore`
- `aiValidationStatus`
- `aiValidationSummary`
- `aiFollowUpQuestions`
- `startedAt`
- `submittedAt`
- `responses[]`
- `assessmentCycle`

For rendered question progress, detailed attempt responses include question-level fields such as:

- `isAnswered`
- `isComplete`
- `requiresFollowUp`
- `aiValidationStatus`
- `response`

### AI follow-up answer request

```json
{
  "textValue": "Here is the clarification and concrete evidence requested by the system."
}
```

Rules:

- `textValue` must be `10` to `5000` characters.
- Follow-up questions are plain text prompts.
- Frontend should render them inline under the parent question.

### Follow-up response submission: request and response contract

Purpose:

- Saves an answer to one AI-generated follow-up question.
- Re-runs AI validation for the original saved response using the answered follow-up history.
- May either:
  - pass the response,
  - create another follow-up,
  - or mark the response as `EXHAUSTED_REVIEW_REQUIRED`.

Endpoint:

```http
PATCH /assessment-attempts/:id/follow-up-responses/:followUpId
```

#### When this endpoint should be used

- only for `SELF` attempts
- only when the backend already returned a follow-up question id
- only while the attempt is still `IN_PROGRESS`

#### Request body

```json
{
  "textValue": "One example was the escalation review on July 12 where I resolved blocked action items within 24 hours."
}
```

#### Validation rules

- `textValue` must be between `10` and `5000` characters.
- `followUpId` must belong to the attempt.
- the follow-up must still be `PENDING`
- answered follow-ups cannot be resubmitted
- stakeholder attempts cannot use this endpoint

#### Successful response pattern

```json
{
  "success": true,
  "message": "AI follow-up response saved successfully.",
  "data": {
    "id": "attempt_001",
    "assessmentCycleId": "cycle_001",
    "userId": "pm_001",
    "targetPmId": null,
    "audience": "SELF",
    "respondentRole": "PM",
    "participantId": "participant_001",
    "feedbackRequestId": null,
    "status": "IN_PROGRESS",
    "totalScore": null,
    "averageScore": null,
    "maxScore": null,
    "aiValidationStatus": "PASSED",
    "aiValidationSummary": "Clarification accepted.",
    "aiFollowUpQuestions": [],
    "startedAt": "2026-07-10T09:00:00.000Z",
    "submittedAt": null,
    "createdAt": "2026-07-10T09:00:00.000Z",
    "updatedAt": "2026-07-10T09:10:00.000Z",
    "responses": [
      {
        "id": "resp_001",
        "cycleQuestionId": "cycle_q_001",
        "ratingValue": 4,
        "textValue": null,
        "booleanValue": null,
        "selectedOptionValue": null,
        "selectedOptionValues": null,
        "narrativeEvidence": "I used scheduled check-ins and documented action items.",
        "updatedAt": "2026-07-10T09:10:00.000Z"
      }
    ],
    "assessmentCycle": {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "status": "ACTIVE",
      "startDate": "2026-07-10T00:00:00.000Z",
      "endDate": "2026-07-31T23:59:59.999Z",
      "targetRoles": ["PM", "BA", "LCI"]
    }
  }
}
```

#### Possible follow-up outcomes

1. `PASSED`
   The follow-up answer resolved the issue. The main question is now complete.

2. `NEEDS_FOLLOW_UP`
   The backend may return another follow-up question if the follow-up limit is not exhausted.

3. `EXHAUSTED_REVIEW_REQUIRED`
   The backend accepted that no more follow-ups should be asked, but the response still needs human review context.

#### Frontend behavior for follow-up flows

- Keep follow-up prompts visually grouped under the parent question.
- Preserve answered follow-up history in the UI if you show it.
- Disable re-answering follow-ups that the backend has already marked as answered.
- After each follow-up save, inspect the returned attempt-level `aiValidationStatus`.
- If a new follow-up is returned, keep the user on the same main question.
- If validation passes, move the user to the next incomplete question.

### Submit attempt

```http
POST /assessment-attempts/:id/submit
```

Submission rules:

- All required questions must be answered.
- PM answers may require AI follow-up before they become complete.
- Stakeholder attempts bypass AI submission gating and are marked as submitted without follow-up validation.
- Submission stores scoring and attempt-level AI validation summary.

### Submit attempt: request and response contract

Purpose:

- Finalizes the attempt.
- Verifies all required answers are present and valid.
- Verifies PM self-assessment answers are AI-complete.
- Computes attempt scores.
- Stores attempt-level AI submission recommendation state.

Endpoint:

```http
POST /assessment-attempts/:id/submit
```

Request body:

```json
{}
```

No body is required.

#### Submit preconditions

- attempt must exist
- caller must own the attempt
- attempt must still be `IN_PROGRESS`
- cycle must still be `ACTIVE`
- current time must still be within the cycle response window

#### What the backend checks before submit

For each question in the attempt's relevant questionnaire:

- if the question is required and has no response, submit fails
- if the response exists but is not AI-complete for PM flow, submit fails
- if a saved response cannot be converted back into a valid response shape, submit fails
- if the saved response no longer passes question-type validation, submit fails

The backend returns an `UNPROCESSABLE_ENTITY` error with `missingQuestions` when submission is blocked.

Example error shape:

```json
{
  "success": false,
  "error": {
    "code": "UNPROCESSABLE_ENTITY",
    "message": "Required questions are missing.",
    "statusCode": 422,
    "details": {
      "missingQuestions": [
        {
          "id": "cycle_q_003",
          "questionText": "How effectively did you manage stakeholder communication?"
        }
      ]
    },
    "path": "/api/v1/assessment-attempts/attempt_001/submit",
    "method": "POST",
    "timestamp": "2026-07-08T10:00:00.000Z",
    "correlationId": "uuid"
  }
}
```

#### Submission scoring behavior

For stakeholder attempts:

- backend marks AI submission status as passed automatically
- summary explains AI validation is not required for stakeholder feedback

For PM attempts:

- backend sends scored responses to AI to determine if supervisor follow-up is recommended at submission level
- returned attempt may include:
  - `aiValidationStatus: "PASSED"`
  - or `aiValidationStatus: "NEEDS_FOLLOW_UP"`
- `aiFollowUpQuestions` at attempt level are supervisor-facing submission follow-up recommendations, not the same as question-level follow-ups

#### Successful submit response

```json
{
  "success": true,
  "message": "Assessment submitted successfully.",
  "data": {
    "id": "attempt_001",
    "assessmentCycleId": "cycle_001",
    "userId": "pm_001",
    "targetPmId": null,
    "audience": "SELF",
    "respondentRole": "PM",
    "participantId": "participant_001",
    "feedbackRequestId": null,
    "status": "SUBMITTED",
    "totalScore": 18,
    "averageScore": 90,
    "maxScore": 20,
    "aiValidationStatus": "PASSED",
    "aiValidationSummary": "AI recommends this submission is ready for review.",
    "aiFollowUpQuestions": [],
    "startedAt": "2026-07-10T09:00:00.000Z",
    "submittedAt": "2026-07-10T09:30:00.000Z",
    "createdAt": "2026-07-10T09:00:00.000Z",
    "updatedAt": "2026-07-10T09:30:00.000Z",
    "responses": [],
    "assessmentCycle": {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "status": "ACTIVE",
      "startDate": "2026-07-10T00:00:00.000Z",
      "endDate": "2026-07-31T23:59:59.999Z",
      "targetRoles": ["PM", "BA", "LCI"]
    }
  }
}
```

#### Frontend behavior after submit

- treat `status: "SUBMITTED"` as final and read-only
- stop allowing save or follow-up calls
- show submission timestamp and computed score summary if needed
- if attempt-level `aiFollowUpQuestions` exist, present them as review context rather than participant tasks
- redirect to summary, workspace, or results screen depending on role and product flow

### Attempt detail response shape

`GET /assessment-attempts/me/:id` or `GET /assessment-attempts/:id` returns:

- attempt summary fields
- `user`
- `targetPm`
- `assessmentCycle`
- `responses`

The embedded `assessmentCycle.sections[].questions[]` are filtered to the attempt's audience and role, and each question includes:

- `isAnswered`
- `isComplete`
- `requiresFollowUp`
- `aiValidationStatus`
- `response`

### Result breakdown

`GET /assessment-attempts/:id/result-breakdown` is the frontend-friendly breakdown endpoint for displaying per-question and per-section scoring.

It includes:

- attempt metadata
- section summaries
- question-level score and max score
- selected options
- detailed response values
- stakeholder assessments summary when applicable
- previous attempt comparison when available
- `commentaryId` when linked

## 4. Reports, commentary, risks, and learning resources

| Endpoint | Purpose | Allowed roles |
| --- | --- | --- |
| `GET /reports` | List reports | `ADMIN`, `SUPERVISOR`, `PM` |
| `POST /reports/generate` | Generate one report | `ADMIN`, `SUPERVISOR` |
| `POST /reports/generate/bulk` | Generate many reports | `ADMIN`, `SUPERVISOR` |
| `GET /reports/commentaries` | List commentary tasks | `ADMIN`, `SUPERVISOR` |
| `PATCH /reports/commentaries/:id` | Save or submit commentary | `ADMIN`, `SUPERVISOR` |
| `PATCH /reports/risks/:id/acknowledge` | Acknowledge risk | `ADMIN`, `SUPERVISOR`, `PM` in scope |
| `GET /reports/cycle/:cycleId/pm/:pmId` | Get report by cycle and PM | `ADMIN`, `SUPERVISOR`, PM owner |
| `GET /reports/:id` | Get report by id | `ADMIN`, `SUPERVISOR`, PM owner |
| `GET /learning-resources` | List resources | Read roles |
| `POST /learning-resources` | Create resource | `ADMIN` |
| `PATCH /learning-resources/:id` | Update resource | `ADMIN` |
| `DELETE /learning-resources/:id` | Delete resource | `ADMIN` |

### Generate report request

```json
{
  "assessmentCycleId": "uuid",
  "pmId": "uuid"
}
```

### Generate bulk request

```json
{
  "assessmentCycleId": "uuid",
  "pmIds": ["uuid", "uuid"]
}
```

Bulk rules:

- Maximum `100` PM IDs.
- PM IDs must be unique.

### Commentary save request

```json
{
  "commentary": "The PM demonstrated strong ownership and communication, but should improve follow-through and documentation consistency.",
  "submit": true
}
```

Rules:

- Commentary length must be `20` to `10000` characters.
- Commentary is allowed as soon as at least one PM or stakeholder submission exists.
- Commentary is not available for `DRAFT` or `CANCELLED` cycles.
- Commentary closes after `reviewEndDate` passes.

### Report business rules

- Reports can only be generated when cycle status is `UNDER_REVIEW` or `COMPLETED`.
- PM self-assessment must exist and be submitted.
- If a report already exists and is not failed, generation is rejected.
- AI analysis may enrich the report.
- If AI analysis fails, backend falls back to deterministic analysis.
- Recommendations are filtered to low-performing competencies.
- Final PHI score is only produced when available data coverage weight is at least `40`.

### Report response shape

PM-facing report responses expose:

- `id`
- `assessmentCycleId`
- `pmId`
- `status`
- `overallScore`
- `overallClassification`
- `lciAverageScore`
- `baAverageScore`
- `pmSelfAssessmentScore`
- `finalPhiScore`
- `finalGrade`
- `finalGradeLabel`
- `responseCount`
- `stakeholderCount`
- `executiveSummary`
- `generatedAt`
- `createdAt`
- `updatedAt`
- `assessmentCycle`
- `pm`
- `competencies`
- `insights`
- `recommendations`
- `partnershipHealth`
- `risks`

### Competency item shape

- `id`
- `assessmentResultId`
- `competencyKey`
- `competencyName`
- `classification`
- `alignmentGap`
- `evidenceCount`
- `order`

### Insight item shape

- `id`
- `assessmentResultId`
- `type`
- `title`
- `narrative`
- `competencyKey`
- `confidence`
- `order`

Admins and supervisors may also receive `evidence` on insights and risks. PM responses are restricted and do not include internal evidence arrays.

### Recommendation item shape

- `id`
- `assessmentResultId`
- `title`
- `rationale`
- `action`
- `successMeasure`
- `targetDate`
- `competencyKey`
- `priority`
- `order`
- `resources[]`

Each recommendation resource includes:

- `id`
- `recommendationId`
- `sourceResourceId`
- `title`
- `description`
- `provider`
- `url`
- `resourceType`
- `order`

### Partnership health shape

- `id`
- `assessmentResultId`
- `classification`
- `alignmentScore`
- `trustScore`
- `executionScore`
- `narrative`
- `dimensions`

### Risk item shape

- `id`
- `assessmentResultId`
- `severity`
- `title`
- `description`
- `competencyKey`
- `acknowledgedAt`
- `acknowledgedById`
- `createdAt`

## 5. Report exports

| Endpoint | Purpose | Allowed roles |
| --- | --- | --- |
| `GET /report-exports` | List exports | Users with report export permission |
| `POST /report-exports` | Create export | Users with report export permission |
| `GET /report-exports/:id` | Get export metadata | Users with report export permission |
| `GET /report-exports/:id/download` | Download export | Users with report export permission |

### Create export request

```json
{
  "assessmentResultId": "uuid",
  "format": "PDF"
}
```

Supported formats:

- `JSON`
- `CSV`
- `XLSX`
- `PDF`

### Export response shape

- `id`
- `assessmentResultId`
- `format`
- `status`
- `storageUrl`
- `previewUrl`
- `downloadUrl`
- standard metadata fields

If `GET /report-exports/:id/download?disposition=inline` is used, the backend returns inline-friendly headers when possible.

## 6. Analytics

| Endpoint | Purpose | Allowed roles |
| --- | --- | --- |
| `GET /analytics/pm/me` | PM overview based on latest completed result | `PM` |
| `GET /analytics/pm/self-assessment/:cycleId` | PM self-analysis before/alongside final report | `PM` |
| `GET /analytics/supervisor/portfolio` | Supervisor portfolio metrics | `SUPERVISOR` |
| `GET /analytics/users/me` | Role-scoped relationship/user stats | `ADMIN`, `SUPERVISOR`, `PM`, `BA`, `LCI` |
| `GET /analytics/admin/overview` | Platform admin overview | `ADMIN` |
| `GET /analytics/admin/users` | User statistics | `ADMIN` |
| `GET /analytics/assessment-flows` | Cross-role flow analytics | `ADMIN`, `SUPERVISOR`, `PM`, `BA`, `LCI` |
| `GET /analytics/insights` | Result/recommendation/risk analytics | `ADMIN`, `SUPERVISOR`, `PM`, `BA`, `LCI` |

### Common analytics filters

Depending on endpoint, query strings may include:

- `cycleId`
- `regionId`
- `role`
- `cycleStatus`
- `participantStatus`
- `reportStatus`
- `from`
- `to`

### `GET /analytics/pm/self-assessment/:cycleId`

Purpose:

- Gives PM a self-only draft analysis view before the final combined report.

Response includes:

- `assessmentCycle`
- `attempt`
- `basedOn`
- `isDraftAnalysis`
- `finalReportAvailable`
- `finalReport`
- `overallScore`
- `overallClassification`
- `competencies`
- `recommendations`

### `GET /analytics/assessment-flows`

Response includes counts for:

- `cycles`
- `participants`
- `feedbackRequests`
- `selfAssessments`
- `stakeholderAssessments`
- `commentaries`
- `reports`

Each block includes:

- `total`
- `byStatus`

### `GET /analytics/insights`

Response includes:

- `results.totalCompleted`
- `results.byClassification`
- `partnershipHealth.total`
- `partnershipHealth.byClassification`
- `insights.total`
- `insights.byType`
- `recommendations.total`
- `recommendations.byPriority`
- `risks.total`
- `risks.open`
- `risks.acknowledged`
- `risks.bySeverity`

## 7. Workspace endpoint

| Endpoint | Purpose | Allowed roles |
| --- | --- | --- |
| `GET /workspaces/me` | Role-specific work queue | Signed-in user with workspace access |

### PM workspace shape

- `role: "PM"`
- `participation`
- `attempts`
- `unreadNotificationCount`

### BA / LCI workspace shape

- `role: "BA"` or `role: "LCI"`
- `pendingFeedbackRequests`
- `completedFeedbackRequestCount`
- `unreadNotificationCount`

### Supervisor workspace shape

- `role: "SUPERVISOR"`
- `portfolio`
- `pendingCommentaries`
- `unacknowledgedRisks`
- `unreadNotificationCount`

### Admin workspace shape

- `role: "ADMIN"`
- `activeCycles`
- `pendingCommentaryCount`
- `unacknowledgedRiskCount`
- `unreadNotificationCount`

## Question and option structure

### Question object

```json
{
  "questionText": "How effectively did you manage stakeholder communication?",
  "description": "Rate the overall quality of communication.",
  "helpText": "Use concrete examples from the cycle.",
  "narrativePrompt": "Describe one communication outcome that supports your rating.",
  "requiresNarrative": true,
  "questionType": "RATING",
  "scoringMode": "MANUAL",
  "isRequired": true,
  "order": 1,
  "scaleSize": 5,
  "options": [
    { "label": "Poor", "value": "poor", "score": 1, "order": 1 },
    { "label": "Fair", "value": "fair", "score": 2, "order": 2 },
    { "label": "Average", "value": "average", "score": 3, "order": 3 },
    { "label": "Good", "value": "good", "score": 4, "order": 4 },
    { "label": "Excellent", "value": "excellent", "score": 5, "order": 5 }
  ]
}
```

### Option rules

- `label` is required.
- `score` is required.
- `order` is required.
- `value` is optional on create and can be backend-generated from `label`.
- Option `order` must be unique within a question.
- Option `value` must be unique within a question.

### Type-specific rules

#### `RATING`

- `scaleSize` is required.
- `options.length` must equal `scaleSize`.

#### `BOOLEAN`

- exactly two options
- `trueOptionValue` required

#### `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `DROPDOWN`

- at least two options

## Business rules the frontend must know

### Cycle publication

- `targetRoles` must include `PM`.
- Every targeted role must have matching sections.
- PM targeting must include at least one `SELF` section.
- BA and LCI targeting require `STAKEHOLDER` sections.
- Section and question order must be sequential with no gaps.
- `phiAllocation` must sum to `100`.
- Classification thresholds must be valid descending buckets.
- Overlapping cycles for the same participant-role scope are rejected.

### Attempt behavior

- Start attempts lazily when the user enters the assessment.
- Save answers incrementally.
- Do not send batched multi-question payloads to the save endpoint.
- Disable submit until required questions are complete.
- For PM self-assessments, a question is not fully complete until AI status is either:
  - `PASSED`, or
  - `EXHAUSTED_REVIEW_REQUIRED`
- For stakeholder attempts, AI follow-up is not part of the gating path.

### AI validation behavior

- AI validation checks whether narrative evidence supports the selected answer.
- It runs after save on PM responses.
- If evidence is weak, the response becomes `NEEDS_FOLLOW_UP`.
- Follow-ups are capped by `AI_MAX_FOLLOW_UPS`.
- If that cap is exhausted, the response may become `EXHAUSTED_REVIEW_REQUIRED`.
- `FAILED` should be treated as recoverable and not as a frontend crash state.

### Scoring behavior

- Backend normalizes response scores into percentages.
- `RATING`, `BOOLEAN`, `SINGLE_CHOICE`, and `DROPDOWN` use selected option score divided by max option score.
- `MULTIPLE_CHOICE` uses average selected option score divided by max option score.
- `NONE` scoring mode is excluded from scoring.
- Combined competency score uses:
  - self score weight `0.4`
  - stakeholder score weight `0.6`
- If only one side exists, that side becomes the combined score.

### PHI and final grades

- Default PHI allocation is:
  - `PM: 30`
  - `BA: 30`
  - `LCI: 40`
- Final PHI score needs enough data coverage.
- Grade bands come from stored cycle/template configuration.

## Recommended frontend integration behavior

- Use `GET /assessment-cycles/active/me` for participant dashboards.
- Use `GET /workspaces/me` for role-specific task queues.
- Use `POST /assessment-attempts/start` only when the user actually opens the assessment.
- Save on every answer change or explicit next step.
- Render AI follow-ups inline under the related question.
- Show clear distinction between:
  - answer saved
  - answer needs follow-up
  - answer complete
- Use cycle progress endpoints for supervisor/admin monitoring instead of inferring status client-side.
- Use report endpoints as the source of truth for results, recommendations, and risks.
- Treat all validation errors as user-fixable unless the backend message clearly indicates a permissions or lifecycle issue.

## Suggested screen mapping

| Screen | Recommended backend calls |
| --- | --- |
| Active assessments list | `GET /assessment-cycles/active/me` |
| PM workspace home | `GET /workspaces/me`, `GET /analytics/pm/me` |
| Stakeholder task list | `GET /workspaces/me` |
| Assessment taking screen | `POST /assessment-attempts/start`, `GET /assessment-attempts/me/:id`, `PATCH /assessment-attempts/:id/responses`, `PATCH /assessment-attempts/:id/follow-up-responses/:followUpId`, `POST /assessment-attempts/:id/submit` |
| Supervisor cycle monitor | `GET /assessment-attempts/cycle/:id`, `GET /assessment-attempts/cycle/:id/summary`, `GET /assessment-attempts/cycle/:id/progress`, `GET /assessment-attempts/cycle/:id/aggregation` |
| Commentary task screen | `GET /reports/commentaries`, `PATCH /reports/commentaries/:id` |
| PM report screen | `GET /reports/cycle/:cycleId/pm/:pmId` or `GET /reports/:id` |
| PM self-analysis screen | `GET /analytics/pm/self-assessment/:cycleId` |
| Admin analytics dashboard | `GET /analytics/admin/overview`, `GET /analytics/admin/users`, `GET /analytics/assessment-flows`, `GET /analytics/insights` |

## Final implementation checklist

- Handle shared success and error envelopes.
- Preserve `correlationId` from failed responses for support/debugging.
- Respect role-based visibility.
- Do not allow users to submit stakeholder attempts without `targetPmId`.
- Do not assume that a saved PM answer is complete until AI state is acceptable.
- Expect report payloads for PMs to be more restricted than admin/supervisor payloads.
- Treat backend lifecycle rules as authoritative for what actions are enabled.
- Prefer backend-derived progress and scoring over frontend recomputation.

## Appendix A: Sample Payloads and Responses for All Endpoints

The samples below are representative examples for frontend integration. UUIDs, timestamps, and counts are illustrative.

## A1. Assessment template endpoint samples

### `GET /assessment-templates?page=1&limit=10`

Response:

```json
{
  "success": true,
  "message": "Assessment templates retrieved successfully.",
  "data": [
    {
      "id": "tmpl_001",
      "name": "PM Core Assessment",
      "description": "Template for PM performance review",
      "targetRoles": ["PM", "BA", "LCI"],
      "status": "ACTIVE",
      "isActive": true,
      "createdById": "user_admin_001",
      "updatedById": "user_admin_001",
      "createdAt": "2026-07-01T09:00:00.000Z",
      "updatedAt": "2026-07-02T09:00:00.000Z",
      "sections": [
        {
          "id": "tmpl_sec_001",
          "templateId": "tmpl_001",
          "title": "Self Assessment",
          "description": "PM self review",
          "order": 1,
          "createdAt": "2026-07-01T09:00:00.000Z",
          "updatedAt": "2026-07-01T09:00:00.000Z"
        }
      ]
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

### `POST /assessment-templates`

Request:

```json
{
  "name": "PM Core Assessment",
  "description": "Template for PM performance review",
  "targetRoles": ["PM", "BA", "LCI"],
  "classificationThresholds": [
    { "classification": "EXCEPTIONAL", "minPercent": 90 },
    { "classification": "STRONG", "minPercent": 75 },
    { "classification": "DEVELOPING", "minPercent": 60 },
    { "classification": "NEEDS_SUPPORT", "minPercent": 0 }
  ],
  "phiAllocation": {
    "LCI": 40,
    "BA": 30,
    "PM": 30
  },
  "gradeBands": [
    { "minScore": 90, "maxScore": 100, "grade": "A", "label": "Excellent" },
    { "minScore": 80, "maxScore": 89.99, "grade": "B", "label": "Very Good" },
    { "minScore": 70, "maxScore": 79.99, "grade": "C", "label": "Good" },
    { "minScore": 60, "maxScore": 69.99, "grade": "D", "label": "Fair" },
    { "minScore": 0, "maxScore": 59.99, "grade": "E", "label": "Needs Improvement" }
  ],
  "sections": [
    {
      "title": "Self Assessment",
      "description": "Questions answered by the PM",
      "order": 1,
      "questions": [
        {
          "questionText": "How effectively did you manage stakeholder communication?",
          "description": "Rate the overall quality of communication.",
          "helpText": "Use concrete examples from the cycle.",
          "narrativePrompt": "Describe one communication outcome that supports your rating.",
          "requiresNarrative": true,
          "questionType": "RATING",
          "scoringMode": "MANUAL",
          "isRequired": true,
          "order": 1,
          "scaleSize": 5,
          "options": [
            { "label": "Poor", "value": "poor", "score": 1, "order": 1 },
            { "label": "Fair", "value": "fair", "score": 2, "order": 2 },
            { "label": "Average", "value": "average", "score": 3, "order": 3 },
            { "label": "Good", "value": "good", "score": 4, "order": 4 },
            { "label": "Excellent", "value": "excellent", "score": 5, "order": 5 }
          ]
        }
      ]
    }
  ]
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment template created successfully.",
  "data": {
    "id": "tmpl_001",
    "name": "PM Core Assessment",
    "description": "Template for PM performance review",
    "targetRoles": ["PM", "BA", "LCI"],
    "status": "DRAFT",
    "isActive": false,
    "createdById": "user_admin_001",
    "updatedById": null,
    "createdAt": "2026-07-07T10:00:00.000Z",
    "updatedAt": "2026-07-07T10:00:00.000Z",
    "sections": [
      {
        "id": "tmpl_sec_001",
        "templateId": "tmpl_001",
        "title": "Self Assessment",
        "description": "Questions answered by the PM",
        "order": 1,
        "createdAt": "2026-07-07T10:00:00.000Z",
        "updatedAt": "2026-07-07T10:00:00.000Z",
        "questions": [
          {
            "id": "tmpl_q_001",
            "sectionId": "tmpl_sec_001",
            "questionText": "How effectively did you manage stakeholder communication?",
            "description": "Rate the overall quality of communication.",
            "helpText": "Use concrete examples from the cycle.",
            "narrativePrompt": "Describe one communication outcome that supports your rating.",
            "requiresNarrative": true,
            "questionType": "RATING",
            "scoringMode": "MANUAL",
            "trueOptionValue": null,
            "isRequired": true,
            "order": 1,
            "scaleSize": 5,
            "options": [
              {
                "id": "tmpl_opt_001",
                "questionId": "tmpl_q_001",
                "label": "Poor",
                "value": "poor",
                "score": 1,
                "order": 1,
                "createdAt": "2026-07-07T10:00:00.000Z",
                "updatedAt": "2026-07-07T10:00:00.000Z"
              }
            ],
            "createdAt": "2026-07-07T10:00:00.000Z",
            "updatedAt": "2026-07-07T10:00:00.000Z"
          }
        ]
      }
    ]
  }
}
```

### `GET /assessment-templates/:id`

Response:

```json
{
  "success": true,
  "message": "Assessment template details retrieved successfully.",
  "data": {
    "id": "tmpl_001",
    "name": "PM Core Assessment",
    "description": "Template for PM performance review",
    "targetRoles": ["PM", "BA", "LCI"],
    "status": "ACTIVE",
    "isActive": true,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "createdAt": "2026-07-01T09:00:00.000Z",
    "updatedAt": "2026-07-02T09:00:00.000Z",
    "sections": [
      {
        "id": "tmpl_sec_001",
        "templateId": "tmpl_001",
        "title": "Self Assessment",
        "description": "PM self review",
        "order": 1,
        "createdAt": "2026-07-01T09:00:00.000Z",
        "updatedAt": "2026-07-01T09:00:00.000Z",
        "questions": []
      }
    ]
  }
}
```

### `PATCH /assessment-templates/:id`

Request:

```json
{
  "description": "Updated template for PM performance review"
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment template updated successfully.",
  "data": {
    "id": "tmpl_001",
    "name": "PM Core Assessment",
    "description": "Updated template for PM performance review",
    "targetRoles": ["PM", "BA", "LCI"],
    "status": "DRAFT",
    "isActive": false,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "createdAt": "2026-07-07T10:00:00.000Z",
    "updatedAt": "2026-07-07T10:05:00.000Z",
    "sections": []
  }
}
```

### `DELETE /assessment-templates/:id`

Response:

```json
{
  "success": true,
  "message": "Assessment template deleted successfully.",
  "data": {
    "id": "tmpl_001",
    "name": "PM Core Assessment",
    "description": "Updated template for PM performance review",
    "targetRoles": ["PM", "BA", "LCI"],
    "status": "DRAFT",
    "isActive": false,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "createdAt": "2026-07-07T10:00:00.000Z",
    "updatedAt": "2026-07-07T10:10:00.000Z",
    "sections": []
  }
}
```

### `POST /assessment-templates/:id/activate`

Response:

```json
{
  "success": true,
  "message": "Assessment template activated successfully.",
  "data": {
    "id": "tmpl_001",
    "name": "PM Core Assessment",
    "description": "Template for PM performance review",
    "targetRoles": ["PM", "BA", "LCI"],
    "status": "ACTIVE",
    "isActive": true,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "createdAt": "2026-07-01T09:00:00.000Z",
    "updatedAt": "2026-07-02T09:00:00.000Z"
  }
}
```

### `POST /assessment-templates/:id/draft`

Response:

```json
{
  "success": true,
  "message": "Assessment template moved back to draft successfully.",
  "data": {
    "id": "tmpl_001",
    "name": "PM Core Assessment",
    "description": "Template for PM performance review",
    "targetRoles": ["PM", "BA", "LCI"],
    "status": "DRAFT",
    "isActive": false,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "createdAt": "2026-07-01T09:00:00.000Z",
    "updatedAt": "2026-07-07T10:20:00.000Z"
  }
}
```

### `POST /assessment-templates/:id/deactivate`

Response is the same shape as `POST /assessment-templates/:id/draft`.

### `POST /assessment-templates/:id/clone`

Response:

```json
{
  "success": true,
  "message": "Assessment template cloned successfully.",
  "data": {
    "id": "tmpl_002",
    "name": "PM Core Assessment (Copy)",
    "description": "Template for PM performance review",
    "targetRoles": ["PM", "BA", "LCI"],
    "status": "DRAFT",
    "isActive": false,
    "createdById": "user_admin_001",
    "updatedById": null,
    "createdAt": "2026-07-07T11:00:00.000Z",
    "updatedAt": "2026-07-07T11:00:00.000Z",
    "sections": []
  }
}
```

### `POST /assessment-templates/:id/sections`

Request:

```json
{
  "title": "Stakeholder Feedback",
  "description": "Questions for stakeholders",
  "order": 2,
  "questions": []
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment template section added successfully.",
  "data": {
    "id": "tmpl_001",
    "name": "PM Core Assessment",
    "description": "Template for PM performance review",
    "targetRoles": ["PM", "BA", "LCI"],
    "status": "DRAFT",
    "isActive": false,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "createdAt": "2026-07-07T10:00:00.000Z",
    "updatedAt": "2026-07-07T11:05:00.000Z",
    "sections": [
      {
        "id": "tmpl_sec_002",
        "templateId": "tmpl_001",
        "title": "Stakeholder Feedback",
        "description": "Questions for stakeholders",
        "order": 2,
        "createdAt": "2026-07-07T11:05:00.000Z",
        "updatedAt": "2026-07-07T11:05:00.000Z",
        "questions": []
      }
    ]
  }
}
```

### `PATCH /assessment-templates/sections/:id`

Request:

```json
{
  "title": "External Stakeholder Feedback"
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment template section updated successfully.",
  "data": {
    "id": "tmpl_001",
    "name": "PM Core Assessment",
    "description": "Template for PM performance review",
    "targetRoles": ["PM", "BA", "LCI"],
    "status": "DRAFT",
    "isActive": false,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "createdAt": "2026-07-07T10:00:00.000Z",
    "updatedAt": "2026-07-07T11:10:00.000Z",
    "sections": [
      {
        "id": "tmpl_sec_002",
        "templateId": "tmpl_001",
        "title": "External Stakeholder Feedback",
        "description": "Questions for stakeholders",
        "order": 2,
        "createdAt": "2026-07-07T11:05:00.000Z",
        "updatedAt": "2026-07-07T11:10:00.000Z",
        "questions": []
      }
    ]
  }
}
```

### `DELETE /assessment-templates/sections/:id`

Response:

```json
{
  "success": true,
  "message": "Assessment template section deleted successfully.",
  "data": {
    "id": "tmpl_001",
    "name": "PM Core Assessment",
    "description": "Template for PM performance review",
    "targetRoles": ["PM", "BA", "LCI"],
    "status": "DRAFT",
    "isActive": false,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "createdAt": "2026-07-07T10:00:00.000Z",
    "updatedAt": "2026-07-07T11:15:00.000Z",
    "sections": []
  }
}
```

### `POST /assessment-templates/sections/:id/questions`

Request:

```json
[
  {
    "questionText": "How effective was the PM in follow-through?",
    "description": "Choose one option.",
    "helpText": "Use direct experience.",
    "narrativePrompt": "Share one example.",
    "requiresNarrative": false,
    "questionType": "BOOLEAN",
    "scoringMode": "MANUAL",
    "trueOptionValue": "yes",
    "isRequired": true,
    "order": 1,
    "options": [
      { "label": "Yes", "value": "yes", "score": 1, "order": 1 },
      { "label": "No", "value": "no", "score": 0, "order": 2 }
    ]
  }
]
```

Response:

```json
{
  "success": true,
  "message": "Assessment template question added successfully.",
  "data": {
    "id": "tmpl_001",
    "name": "PM Core Assessment",
    "description": "Template for PM performance review",
    "targetRoles": ["PM", "BA", "LCI"],
    "status": "DRAFT",
    "isActive": false,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "createdAt": "2026-07-07T10:00:00.000Z",
    "updatedAt": "2026-07-07T11:20:00.000Z",
    "sections": [
      {
        "id": "tmpl_sec_002",
        "templateId": "tmpl_001",
        "title": "Stakeholder Feedback",
        "description": "Questions for stakeholders",
        "order": 2,
        "createdAt": "2026-07-07T11:05:00.000Z",
        "updatedAt": "2026-07-07T11:20:00.000Z",
        "questions": [
          {
            "id": "tmpl_q_010",
            "sectionId": "tmpl_sec_002",
            "questionText": "How effective was the PM in follow-through?",
            "description": "Choose one option.",
            "helpText": "Use direct experience.",
            "narrativePrompt": "Share one example.",
            "requiresNarrative": false,
            "questionType": "BOOLEAN",
            "scoringMode": "MANUAL",
            "trueOptionValue": "yes",
            "isRequired": true,
            "order": 1,
            "scaleSize": null,
            "options": [
              {
                "id": "tmpl_opt_010",
                "questionId": "tmpl_q_010",
                "label": "Yes",
                "value": "yes",
                "score": 1,
                "order": 1,
                "createdAt": "2026-07-07T11:20:00.000Z",
                "updatedAt": "2026-07-07T11:20:00.000Z"
              }
            ],
            "createdAt": "2026-07-07T11:20:00.000Z",
            "updatedAt": "2026-07-07T11:20:00.000Z"
          }
        ]
      }
    ]
  }
}
```

### `PATCH /assessment-templates/questions/:id`

Request:

```json
{
  "helpText": "Answer based on direct work with the PM."
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment template question updated successfully.",
  "data": {
    "id": "tmpl_001",
    "name": "PM Core Assessment",
    "description": "Template for PM performance review",
    "targetRoles": ["PM", "BA", "LCI"],
    "status": "DRAFT",
    "isActive": false,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "createdAt": "2026-07-07T10:00:00.000Z",
    "updatedAt": "2026-07-07T11:25:00.000Z",
    "sections": []
  }
}
```

### `DELETE /assessment-templates/questions/:id`

Response:

```json
{
  "success": true,
  "message": "Assessment template question deleted successfully.",
  "data": {
    "id": "tmpl_001",
    "name": "PM Core Assessment",
    "description": "Template for PM performance review",
    "targetRoles": ["PM", "BA", "LCI"],
    "status": "DRAFT",
    "isActive": false,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "createdAt": "2026-07-07T10:00:00.000Z",
    "updatedAt": "2026-07-07T11:30:00.000Z",
    "sections": []
  }
}
```

## A2. Assessment cycle endpoint samples

### `GET /assessment-cycles?page=1&limit=10&status=ACTIVE`

Response:

```json
{
  "success": true,
  "message": "Assessment cycles retrieved successfully.",
  "data": [
    {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "description": "Quarterly PM review cycle",
      "frequency": "QUARTERLY",
      "creationMode": "TEMPLATE_BASED",
      "startDate": "2026-07-10T00:00:00.000Z",
      "endDate": "2026-07-31T23:59:59.999Z",
      "frontendUrl": "https://frontend.example.com/assessments",
      "roleTemplateIds": {
        "PM": "tmpl_pm_001",
        "BA": "tmpl_ba_001",
        "LCI": "tmpl_lci_001"
      },
      "regionIds": ["region_001"],
      "regions": [
        {
          "id": "region_001",
          "name": "Africa",
          "code": "AFRICA",
          "status": "active"
        }
      ],
      "targetRoles": ["PM", "BA", "LCI"],
      "targetRoleSummaries": [
        { "role": "PM", "totalSections": 1, "totalQuestions": 5 },
        { "role": "BA", "totalSections": 1, "totalQuestions": 4 },
        { "role": "LCI", "totalSections": 1, "totalQuestions": 4 }
      ],
      "status": "ACTIVE",
      "publishedAt": "2026-07-09T12:00:00.000Z",
      "reviewEndDate": "2026-08-10T23:59:59.999Z",
      "cancellationReason": null,
      "createdById": "user_admin_001",
      "updatedById": "user_admin_001",
      "publicShareEnabled": false,
      "publicSharedAt": null,
      "createdAt": "2026-07-07T12:00:00.000Z",
      "updatedAt": "2026-07-09T12:00:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

### `GET /assessment-cycles/active/me`

Response:

```json
{
  "success": true,
  "message": "Active assessment cycles available to you retrieved successfully.",
  "data": [
    {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "description": "Quarterly PM review cycle",
      "frequency": "QUARTERLY",
      "creationMode": "TEMPLATE_BASED",
      "startDate": "2026-07-10T00:00:00.000Z",
      "endDate": "2026-07-31T23:59:59.999Z",
      "frontendUrl": "https://frontend.example.com/assessments",
      "roleTemplateIds": {
        "PM": "tmpl_pm_001",
        "BA": "tmpl_ba_001",
        "LCI": "tmpl_lci_001"
      },
      "regionIds": ["region_001"],
      "regions": [],
      "targetRoles": ["PM", "BA", "LCI"],
      "targetRoleSummaries": [
        { "role": "PM", "totalSections": 1, "totalQuestions": 5 }
      ],
      "status": "ACTIVE",
      "publishedAt": "2026-07-09T12:00:00.000Z",
      "reviewEndDate": "2026-08-10T23:59:59.999Z",
      "cancellationReason": null,
      "createdById": "user_admin_001",
      "updatedById": "user_admin_001",
      "publicShareEnabled": false,
      "publicSharedAt": null,
      "createdAt": "2026-07-07T12:00:00.000Z",
      "updatedAt": "2026-07-09T12:00:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

### `POST /assessment-cycles`

Request:

```json
{
  "name": "Q3 2026 PM Assessment",
  "description": "Quarterly PM review cycle",
  "frequency": "QUARTERLY",
  "startDate": "2026-07-10T00:00:00.000Z",
  "endDate": "2026-07-31T23:59:59.999Z",
  "creationMode": "TEMPLATE_BASED",
  "roleTemplateIds": {
    "PM": "tmpl_pm_001",
    "BA": "tmpl_ba_001",
    "LCI": "tmpl_lci_001"
  },
  "frontendUrl": "https://frontend.example.com/assessments",
  "reviewEndDate": "2026-08-10T23:59:59.999Z",
  "regionIds": ["region_001"],
  "targetRoles": ["PM", "BA", "LCI"],
  "status": "DRAFT"
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment cycle draft created successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "TEMPLATE_BASED",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {
      "PM": "tmpl_pm_001",
      "BA": "tmpl_ba_001",
      "LCI": "tmpl_lci_001"
    },
    "regionIds": ["region_001"],
    "regions": [
      {
        "id": "region_001",
        "name": "Africa",
        "code": "AFRICA",
        "status": "active"
      }
    ],
    "targetRoles": ["PM", "BA", "LCI"],
    "targetRoleSummaries": [],
    "status": "DRAFT",
    "publishedAt": null,
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdById": "user_admin_001",
    "updatedById": null,
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-07-07T12:00:00.000Z",
    "sections": []
  }
}
```

### `GET /assessment-cycles/:id`

Response:

```json
{
  "success": true,
  "message": "Assessment cycle details retrieved successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "CUSTOM",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {},
    "regionIds": ["region_001"],
    "regions": [
      {
        "id": "region_001",
        "name": "Africa",
        "code": "AFRICA",
        "status": "active"
      }
    ],
    "targetRoles": ["PM", "BA"],
    "targetRoleSummaries": [
      { "role": "PM", "totalSections": 1, "totalQuestions": 2 },
      { "role": "BA", "totalSections": 1, "totalQuestions": 2 }
    ],
    "status": "DRAFT",
    "publishedAt": null,
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-07-07T12:15:00.000Z",
    "sections": [
      {
        "id": "cycle_sec_001",
        "title": "Self Assessment",
        "description": "PM self review",
        "order": 1,
        "audience": "SELF",
        "targetRole": "PM",
        "targetRoles": ["PM"],
        "createdAt": "2026-07-07T12:05:00.000Z",
        "updatedAt": "2026-07-07T12:05:00.000Z",
        "questions": [
          {
            "id": "cycle_q_001",
            "questionText": "How effectively did you manage stakeholder communication?",
            "description": "Rate the overall quality of communication.",
            "helpText": "Use concrete examples from the cycle.",
            "narrativePrompt": "Describe one communication outcome that supports your rating.",
            "requiresNarrative": true,
            "questionType": "RATING",
            "scoringMode": "MANUAL",
            "trueOptionValue": null,
            "isRequired": true,
            "order": 1,
            "scaleSize": 5,
            "options": [
              { "id": "cycle_opt_001", "label": "Poor", "value": "poor", "order": 1 },
              { "id": "cycle_opt_002", "label": "Excellent", "value": "excellent", "order": 5 }
            ]
          }
        ]
      }
    ]
  }
}
```

### `PATCH /assessment-cycles/:id`

Request:

```json
{
  "description": "Updated quarterly PM review cycle"
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment cycle updated successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Updated quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "DRAFT",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {},
    "regionIds": ["region_001"],
    "regions": [],
    "targetRoles": ["PM", "BA"],
    "targetRoleSummaries": [],
    "status": "DRAFT",
    "publishedAt": null,
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-07-07T12:20:00.000Z",
    "sections": []
  }
}
```

### `POST /assessment-cycles/:id/import-from-cycle`

Request:

```json
{
  "sourceCycleId": "cycle_000",
  "targetRole": "BA",
  "mode": "REPLACE_ROLE_STRUCTURE"
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment cycle role structure imported successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "CUSTOM",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {},
    "regionIds": ["region_001"],
    "regions": [],
    "targetRoles": ["PM", "BA"],
    "targetRoleSummaries": [
      { "role": "BA", "totalSections": 1, "totalQuestions": 3 }
    ],
    "status": "DRAFT",
    "publishedAt": null,
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-07-07T12:30:00.000Z",
    "sections": []
  }
}
```

### `POST /assessment-cycles/:id/publish`

Response:

```json
{
  "success": true,
  "message": "Assessment cycle published successfully. Eligible participants are being notified.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "TEMPLATE_BASED",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {
      "PM": "tmpl_pm_001",
      "BA": "tmpl_ba_001",
      "LCI": "tmpl_lci_001"
    },
    "regionIds": ["region_001"],
    "regions": [],
    "targetRoles": ["PM", "BA", "LCI"],
    "targetRoleSummaries": [
      { "role": "PM", "totalSections": 1, "totalQuestions": 5 }
    ],
    "status": "ACTIVE",
    "publishedAt": "2026-07-09T12:00:00.000Z",
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-07-09T12:00:00.000Z"
  }
}
```

### `POST /assessment-cycles/:id/cancel`

Request:

```json
{
  "cancellationReason": "Assessment window moved to next month."
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment cycle cancelled successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "TEMPLATE_BASED",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {
      "PM": "tmpl_pm_001"
    },
    "regionIds": ["region_001"],
    "regions": [],
    "targetRoles": ["PM"],
    "targetRoleSummaries": [
      { "role": "PM", "totalSections": 1, "totalQuestions": 5 }
    ],
    "status": "CANCELLED",
    "publishedAt": "2026-07-09T12:00:00.000Z",
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": "Assessment window moved to next month.",
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-07-09T13:00:00.000Z"
  }
}
```

### `POST /assessment-cycles/:id/complete`

Response:

```json
{
  "success": true,
  "message": "Assessment cycle marked as completed successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "TEMPLATE_BASED",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {
      "PM": "tmpl_pm_001"
    },
    "regionIds": ["region_001"],
    "regions": [],
    "targetRoles": ["PM"],
    "targetRoleSummaries": [
      { "role": "PM", "totalSections": 1, "totalQuestions": 5 }
    ],
    "status": "COMPLETED",
    "publishedAt": "2026-07-09T12:00:00.000Z",
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-08-11T00:00:00.000Z"
  }
}
```

### `POST /assessment-cycles/:id/review`

Response:

```json
{
  "success": true,
  "message": "Assessment cycle moved under review successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "TEMPLATE_BASED",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {
      "PM": "tmpl_pm_001"
    },
    "regionIds": ["region_001"],
    "regions": [],
    "targetRoles": ["PM"],
    "targetRoleSummaries": [
      { "role": "PM", "totalSections": 1, "totalQuestions": 5 }
    ],
    "status": "UNDER_REVIEW",
    "publishedAt": "2026-07-09T12:00:00.000Z",
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-08-01T00:00:00.000Z"
  }
}
```

### `POST /assessment-cycles/:id/share`

Response:

```json
{
  "success": true,
  "message": "Public assessment cycle preview link created successfully.",
  "data": {
    "shareUrl": "https://api.example.com/api/v1/public/assessment-cycles/abcdefghijklmnopqrstuvwxyz123456abcdefghijklmnopqrstuvwxyz12",
    "cycle": {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "description": "Quarterly PM review cycle",
      "frequency": "QUARTERLY",
      "creationMode": "TEMPLATE_BASED",
      "startDate": "2026-07-10T00:00:00.000Z",
      "endDate": "2026-07-31T23:59:59.999Z",
      "frontendUrl": "https://frontend.example.com/assessments",
      "roleTemplateIds": {
        "PM": "tmpl_pm_001"
      },
      "regionIds": ["region_001"],
      "regions": [],
      "targetRoles": ["PM"],
      "targetRoleSummaries": [
        { "role": "PM", "totalSections": 1, "totalQuestions": 5 }
      ],
      "status": "ACTIVE",
      "publishedAt": "2026-07-09T12:00:00.000Z",
      "reviewEndDate": "2026-08-10T23:59:59.999Z",
      "cancellationReason": null,
      "createdById": "user_admin_001",
      "updatedById": "user_admin_001",
      "publicShareEnabled": true,
      "publicSharedAt": "2026-07-09T13:30:00.000Z",
      "createdAt": "2026-07-07T12:00:00.000Z",
      "updatedAt": "2026-07-09T13:30:00.000Z",
      "sections": []
    }
  }
}
```

### `DELETE /assessment-cycles/:id/share`

Response:

```json
{
  "success": true,
  "message": "Public assessment cycle preview link revoked successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "TEMPLATE_BASED",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {
      "PM": "tmpl_pm_001"
    },
    "regionIds": ["region_001"],
    "regions": [],
    "targetRoles": ["PM"],
    "targetRoleSummaries": [],
    "status": "ACTIVE",
    "publishedAt": "2026-07-09T12:00:00.000Z",
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-07-09T13:35:00.000Z",
    "sections": []
  }
}
```

### `DELETE /assessment-cycles/:id`

Response:

```json
{
  "success": true,
  "message": "Assessment cycle draft deleted successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "CUSTOM",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {},
    "regionIds": ["region_001"],
    "regions": [],
    "targetRoles": ["PM"],
    "targetRoleSummaries": [],
    "status": "DRAFT",
    "publishedAt": null,
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-07-07T12:45:00.000Z",
    "sections": []
  }
}
```

### `POST /assessment-cycles/:id/sections`

Request:

```json
{
  "title": "Self Assessment",
  "description": "Questions answered by the PM",
  "order": 1,
  "audience": "SELF",
  "targetRole": "PM",
  "questions": []
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment cycle section added successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "CUSTOM",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {},
    "regionIds": ["region_001"],
    "regions": [],
    "targetRoles": ["PM"],
    "targetRoleSummaries": [
      { "role": "PM", "totalSections": 1, "totalQuestions": 0 }
    ],
    "status": "DRAFT",
    "publishedAt": null,
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-07-07T12:50:00.000Z",
    "sections": []
  }
}
```

### `PATCH /assessment-cycles/sections/:id`

Request:

```json
{
  "title": "PM Self Assessment"
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment cycle section updated successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "CUSTOM",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {},
    "regionIds": ["region_001"],
    "regions": [],
    "targetRoles": ["PM"],
    "targetRoleSummaries": [
      { "role": "PM", "totalSections": 1, "totalQuestions": 0 }
    ],
    "status": "DRAFT",
    "publishedAt": null,
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-07-07T12:55:00.000Z",
    "sections": []
  }
}
```

### `DELETE /assessment-cycles/sections/:id`

Response:

```json
{
  "success": true,
  "message": "Assessment cycle section deleted successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "CUSTOM",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {},
    "regionIds": ["region_001"],
    "regions": [],
    "targetRoles": ["PM"],
    "targetRoleSummaries": [],
    "status": "DRAFT",
    "publishedAt": null,
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-07-07T13:00:00.000Z",
    "sections": []
  }
}
```

### `POST /assessment-cycles/sections/:id/questions`

Request:

```json
[
  {
    "questionText": "How effectively did you manage stakeholder communication?",
    "description": "Rate the overall quality of communication.",
    "helpText": "Use concrete examples from the cycle.",
    "narrativePrompt": "Describe one communication outcome that supports your rating.",
    "requiresNarrative": true,
    "questionType": "RATING",
    "scoringMode": "MANUAL",
    "isRequired": true,
    "order": 1,
    "scaleSize": 5,
    "options": [
      { "label": "Poor", "value": "poor", "score": 1, "order": 1 },
      { "label": "Fair", "value": "fair", "score": 2, "order": 2 },
      { "label": "Average", "value": "average", "score": 3, "order": 3 },
      { "label": "Good", "value": "good", "score": 4, "order": 4 },
      { "label": "Excellent", "value": "excellent", "score": 5, "order": 5 }
    ]
  }
]
```

Response:

```json
{
  "success": true,
  "message": "Assessment cycle question added successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "CUSTOM",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {},
    "regionIds": ["region_001"],
    "regions": [],
    "targetRoles": ["PM"],
    "targetRoleSummaries": [
      { "role": "PM", "totalSections": 1, "totalQuestions": 1 }
    ],
    "status": "DRAFT",
    "publishedAt": null,
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-07-07T13:05:00.000Z",
    "sections": []
  }
}
```

### `PATCH /assessment-cycles/questions/:id`

Request:

```json
{
  "helpText": "Use one recent example."
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment cycle question updated successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "CUSTOM",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {},
    "regionIds": ["region_001"],
    "regions": [],
    "targetRoles": ["PM"],
    "targetRoleSummaries": [
      { "role": "PM", "totalSections": 1, "totalQuestions": 1 }
    ],
    "status": "DRAFT",
    "publishedAt": null,
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-07-07T13:10:00.000Z",
    "sections": []
  }
}
```

### `DELETE /assessment-cycles/questions/:id`

Response:

```json
{
  "success": true,
  "message": "Assessment cycle question deleted successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "CUSTOM",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {},
    "regionIds": ["region_001"],
    "regions": [],
    "targetRoles": ["PM"],
    "targetRoleSummaries": [
      { "role": "PM", "totalSections": 1, "totalQuestions": 0 }
    ],
    "status": "DRAFT",
    "publishedAt": null,
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdById": "user_admin_001",
    "updatedById": "user_admin_001",
    "publicShareEnabled": false,
    "publicSharedAt": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-07-07T13:15:00.000Z",
    "sections": []
  }
}
```

### `GET /public/assessment-cycles/:token`

Response:

```json
{
  "success": true,
  "message": "Shared assessment cycle preview retrieved successfully.",
  "data": {
    "id": "cycle_001",
    "name": "Q3 2026 PM Assessment",
    "description": "Quarterly PM review cycle",
    "frequency": "QUARTERLY",
    "creationMode": "TEMPLATE_BASED",
    "startDate": "2026-07-10T00:00:00.000Z",
    "endDate": "2026-07-31T23:59:59.999Z",
    "frontendUrl": "https://frontend.example.com/assessments",
    "roleTemplateIds": {
      "PM": "tmpl_pm_001"
    },
    "regionIds": ["region_001"],
    "regions": [],
    "targetRoles": ["PM"],
    "targetRoleSummaries": [
      { "role": "PM", "totalSections": 1, "totalQuestions": 5 }
    ],
    "status": "ACTIVE",
    "publishedAt": "2026-07-09T12:00:00.000Z",
    "reviewEndDate": "2026-08-10T23:59:59.999Z",
    "cancellationReason": null,
    "createdAt": "2026-07-07T12:00:00.000Z",
    "updatedAt": "2026-07-09T13:30:00.000Z",
    "sections": [],
    "classificationThresholds": [
      { "classification": "EXCEPTIONAL", "minPercent": 90 },
      { "classification": "STRONG", "minPercent": 75 },
      { "classification": "DEVELOPING", "minPercent": 60 },
      { "classification": "NEEDS_SUPPORT", "minPercent": 0 }
    ]
  }
}
```

## A3. Assessment attempt endpoint samples

### `POST /assessment-attempts/start`

PM self request:

```json
{
  "assessmentCycleId": "cycle_001"
}
```

Stakeholder request:

```json
{
  "assessmentCycleId": "cycle_001",
  "targetPmId": "pm_001"
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment attempt started successfully.",
  "data": {
    "id": "attempt_001",
    "assessmentCycleId": "cycle_001",
    "userId": "pm_001",
    "targetPmId": null,
    "audience": "SELF",
    "respondentRole": "PM",
    "participantId": "participant_001",
    "feedbackRequestId": null,
    "status": "IN_PROGRESS",
    "totalScore": null,
    "averageScore": null,
    "maxScore": null,
    "aiValidationStatus": "NOT_RUN",
    "aiValidationSummary": null,
    "aiFollowUpQuestions": [],
    "startedAt": "2026-07-10T09:00:00.000Z",
    "submittedAt": null,
    "createdAt": "2026-07-10T09:00:00.000Z",
    "updatedAt": "2026-07-10T09:00:00.000Z",
    "assessmentCycle": {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "status": "ACTIVE",
      "startDate": "2026-07-10T00:00:00.000Z",
      "endDate": "2026-07-31T23:59:59.999Z",
      "targetRoles": ["PM", "BA", "LCI"]
    }
  }
}
```

### `GET /assessment-attempts/me`

Response:

```json
{
  "success": true,
  "message": "Your assessment attempts retrieved successfully.",
  "data": [
    {
      "id": "attempt_001",
      "assessmentCycleId": "cycle_001",
      "userId": "pm_001",
      "targetPmId": null,
      "audience": "SELF",
      "respondentRole": "PM",
      "participantId": "participant_001",
      "feedbackRequestId": null,
      "status": "IN_PROGRESS",
      "totalScore": null,
      "averageScore": null,
      "maxScore": null,
      "aiValidationStatus": "NOT_RUN",
      "aiValidationSummary": null,
      "aiFollowUpQuestions": [],
      "startedAt": "2026-07-10T09:00:00.000Z",
      "submittedAt": null,
      "createdAt": "2026-07-10T09:00:00.000Z",
      "updatedAt": "2026-07-10T09:00:00.000Z",
      "assessmentCycle": {
        "id": "cycle_001",
        "name": "Q3 2026 PM Assessment",
        "status": "ACTIVE",
        "startDate": "2026-07-10T00:00:00.000Z",
        "endDate": "2026-07-31T23:59:59.999Z",
        "targetRoles": ["PM", "BA", "LCI"]
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

### `GET /assessment-attempts/me/:id`

Response:

```json
{
  "success": true,
  "message": "Your assessment attempt details retrieved successfully.",
  "data": {
    "id": "attempt_001",
    "assessmentCycleId": "cycle_001",
    "userId": "pm_001",
    "targetPmId": null,
    "audience": "SELF",
    "respondentRole": "PM",
    "participantId": "participant_001",
    "feedbackRequestId": null,
    "status": "IN_PROGRESS",
    "totalScore": null,
    "averageScore": null,
    "maxScore": null,
    "aiValidationStatus": "NOT_RUN",
    "aiValidationSummary": null,
    "aiFollowUpQuestions": [],
    "startedAt": "2026-07-10T09:00:00.000Z",
    "submittedAt": null,
    "createdAt": "2026-07-10T09:00:00.000Z",
    "updatedAt": "2026-07-10T09:05:00.000Z",
    "responses": [
      {
        "id": "resp_001",
        "cycleQuestionId": "cycle_q_001",
        "ratingValue": 4,
        "textValue": null,
        "booleanValue": null,
        "selectedOptionValue": null,
        "selectedOptionValues": null,
        "narrativeEvidence": "I used scheduled check-ins and documented action items.",
        "updatedAt": "2026-07-10T09:05:00.000Z"
      }
    ],
    "assessmentCycle": {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "status": "ACTIVE",
      "startDate": "2026-07-10T00:00:00.000Z",
      "endDate": "2026-07-31T23:59:59.999Z",
      "targetRoles": ["PM", "BA", "LCI"],
      "sections": [
        {
          "id": "cycle_sec_001",
          "title": "Self Assessment",
          "description": "PM self review",
          "order": 1,
          "audience": "SELF",
          "targetRole": "PM",
          "questions": [
            {
              "id": "cycle_q_001",
              "questionText": "How effectively did you manage stakeholder communication?",
              "description": "Rate the overall quality of communication.",
              "helpText": "Use concrete examples from the cycle.",
              "narrativePrompt": "Describe one communication outcome that supports your rating.",
              "requiresNarrative": true,
              "questionType": "RATING",
              "scoringMode": "MANUAL",
              "trueOptionValue": null,
              "isRequired": true,
              "order": 1,
              "scaleSize": 5,
              "options": [
                { "id": "cycle_opt_001", "label": "Poor", "value": "poor", "order": 1 },
                { "id": "cycle_opt_005", "label": "Excellent", "value": "excellent", "order": 5 }
              ],
              "isAnswered": true,
              "isComplete": false,
              "requiresFollowUp": true,
              "aiValidationStatus": "NEEDS_FOLLOW_UP",
              "response": {
                "id": "resp_001",
                "cycleQuestionId": "cycle_q_001",
                "ratingValue": 4,
                "textValue": null,
                "booleanValue": null,
                "selectedOptionValue": null,
                "selectedOptionValues": null,
                "narrativeEvidence": "I used scheduled check-ins and documented action items.",
                "updatedAt": "2026-07-10T09:05:00.000Z"
              }
            }
          ]
        }
      ]
    }
  }
}
```

### `PATCH /assessment-attempts/:id/responses`

Request:

```json
{
  "response": {
    "cycleQuestionId": "cycle_q_001",
    "ratingValue": 4,
    "narrativeEvidence": "I used scheduled check-ins and documented action items."
  }
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment responses saved successfully.",
  "data": {
    "id": "attempt_001",
    "assessmentCycleId": "cycle_001",
    "userId": "pm_001",
    "targetPmId": null,
    "audience": "SELF",
    "respondentRole": "PM",
    "participantId": "participant_001",
    "feedbackRequestId": null,
    "status": "IN_PROGRESS",
    "totalScore": null,
    "averageScore": null,
    "maxScore": null,
    "aiValidationStatus": "NEEDS_FOLLOW_UP",
    "aiValidationSummary": "The score and narrative need clarification.",
    "aiFollowUpQuestions": [
      "Please provide one specific example that clearly supports your selected rating."
    ],
    "startedAt": "2026-07-10T09:00:00.000Z",
    "submittedAt": null,
    "createdAt": "2026-07-10T09:00:00.000Z",
    "updatedAt": "2026-07-10T09:05:00.000Z",
    "responses": [
      {
        "id": "resp_001",
        "cycleQuestionId": "cycle_q_001",
        "ratingValue": 4,
        "textValue": null,
        "booleanValue": null,
        "selectedOptionValue": null,
        "selectedOptionValues": null,
        "narrativeEvidence": "I used scheduled check-ins and documented action items.",
        "updatedAt": "2026-07-10T09:05:00.000Z"
      }
    ],
    "assessmentCycle": {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "status": "ACTIVE",
      "startDate": "2026-07-10T00:00:00.000Z",
      "endDate": "2026-07-31T23:59:59.999Z",
      "targetRoles": ["PM", "BA", "LCI"]
    }
  }
}
```

### `PATCH /assessment-attempts/:id/follow-up-responses/:followUpId`

Request:

```json
{
  "textValue": "One example was the escalation review on July 12 where I resolved blocked action items within 24 hours."
}
```

Response:

```json
{
  "success": true,
  "message": "AI follow-up response saved successfully.",
  "data": {
    "id": "attempt_001",
    "assessmentCycleId": "cycle_001",
    "userId": "pm_001",
    "targetPmId": null,
    "audience": "SELF",
    "respondentRole": "PM",
    "participantId": "participant_001",
    "feedbackRequestId": null,
    "status": "IN_PROGRESS",
    "totalScore": null,
    "averageScore": null,
    "maxScore": null,
    "aiValidationStatus": "PASSED",
    "aiValidationSummary": "Clarification accepted.",
    "aiFollowUpQuestions": [],
    "startedAt": "2026-07-10T09:00:00.000Z",
    "submittedAt": null,
    "createdAt": "2026-07-10T09:00:00.000Z",
    "updatedAt": "2026-07-10T09:10:00.000Z",
    "responses": [
      {
        "id": "resp_001",
        "cycleQuestionId": "cycle_q_001",
        "ratingValue": 4,
        "textValue": null,
        "booleanValue": null,
        "selectedOptionValue": null,
        "selectedOptionValues": null,
        "narrativeEvidence": "I used scheduled check-ins and documented action items.",
        "updatedAt": "2026-07-10T09:10:00.000Z"
      }
    ],
    "assessmentCycle": {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "status": "ACTIVE",
      "startDate": "2026-07-10T00:00:00.000Z",
      "endDate": "2026-07-31T23:59:59.999Z",
      "targetRoles": ["PM", "BA", "LCI"]
    }
  }
}
```

### `POST /assessment-attempts/:id/submit`

Response:

```json
{
  "success": true,
  "message": "Assessment submitted successfully.",
  "data": {
    "id": "attempt_001",
    "assessmentCycleId": "cycle_001",
    "userId": "pm_001",
    "targetPmId": null,
    "audience": "SELF",
    "respondentRole": "PM",
    "participantId": "participant_001",
    "feedbackRequestId": null,
    "status": "SUBMITTED",
    "totalScore": 18,
    "averageScore": 90,
    "maxScore": 20,
    "aiValidationStatus": "PASSED",
    "aiValidationSummary": "Submission accepted.",
    "aiFollowUpQuestions": [],
    "startedAt": "2026-07-10T09:00:00.000Z",
    "submittedAt": "2026-07-10T09:30:00.000Z",
    "createdAt": "2026-07-10T09:00:00.000Z",
    "updatedAt": "2026-07-10T09:30:00.000Z",
    "responses": [],
    "assessmentCycle": {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "status": "ACTIVE",
      "startDate": "2026-07-10T00:00:00.000Z",
      "endDate": "2026-07-31T23:59:59.999Z",
      "targetRoles": ["PM", "BA", "LCI"]
    }
  }
}
```

### `GET /assessment-attempts/cycle/:id/summary`

Response:

```json
{
  "success": true,
  "message": "Assessment cycle summary retrieved successfully.",
  "data": {
    "cycleId": "cycle_001",
    "cycleName": "Q3 2026 PM Assessment",
    "items": [
      {
        "targetPmId": "pm_001",
        "targetPmName": "Pat Manager",
        "selfAssessmentSubmitted": true,
        "selfAssessmentScore": 90,
        "submittedFeedbackCount": 3,
        "stakeholderAverageScore": 84.67,
        "averageScore": 84.67,
        "totalScore": 254,
        "maxScore": 300
      }
    ]
  }
}
```

### `GET /assessment-attempts/cycle/:id`

Response:

```json
{
  "success": true,
  "message": "Assessment cycle attempts retrieved successfully.",
  "data": [
    {
      "sourceType": "PARTICIPANT",
      "sourceId": "participant_001",
      "progressStatus": "SUBMITTED",
      "audience": "SELF",
      "respondentRole": "PM",
      "startedAt": "2026-07-10T09:00:00.000Z",
      "submittedAt": "2026-07-10T09:30:00.000Z",
      "user": {
        "id": "pm_001",
        "firstName": "Pat",
        "lastName": "Manager",
        "email": "pat@example.com"
      },
      "targetPm": null,
      "attempt": {
        "id": "attempt_001",
        "status": "SUBMITTED",
        "startedAt": "2026-07-10T09:00:00.000Z",
        "submittedAt": "2026-07-10T09:30:00.000Z"
      },
      "commentaryId": "commentary_001",
      "progress": {
        "totalQuestions": 5,
        "answeredQuestions": 5,
        "remainingQuestions": 0,
        "completionPercentage": 100,
        "pendingFollowUpCount": 0
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

### `GET /assessment-attempts/cycle/:id/aggregation`

Response:

```json
{
  "success": true,
  "message": "Assessment feedback aggregation retrieved successfully.",
  "data": [
    {
      "targetPmId": "pm_001",
      "targetPmName": "Pat Manager",
      "selfAssessmentSubmitted": true,
      "selfAssessmentScore": 90,
      "submittedFeedbackCount": 3,
      "stakeholderAverageScore": 84.67,
      "averageScore": 84.67,
      "totalScore": 254,
      "maxScore": 300
    }
  ]
}
```

### `GET /assessment-attempts/cycle/:id/progress`

Response:

```json
{
  "success": true,
  "message": "Assessment cycle progress retrieved successfully.",
  "data": {
    "totalAttempts": 4,
    "breakdown": [
      { "status": "SUBMITTED", "audience": "SELF", "count": 1 },
      { "status": "SUBMITTED", "audience": "STAKEHOLDER", "count": 3 }
    ]
  }
}
```

### `GET /assessment-attempts`

Response:

```json
{
  "success": true,
  "message": "Assessment attempts retrieved successfully.",
  "data": [
    {
      "id": "attempt_001",
      "assessmentCycleId": "cycle_001",
      "userId": "pm_001",
      "targetPmId": null,
      "audience": "SELF",
      "respondentRole": "PM",
      "participantId": "participant_001",
      "feedbackRequestId": null,
      "status": "SUBMITTED",
      "totalScore": 18,
      "averageScore": 90,
      "maxScore": 20,
      "aiValidationStatus": "PASSED",
      "aiValidationSummary": "Submission accepted.",
      "aiFollowUpQuestions": [],
      "startedAt": "2026-07-10T09:00:00.000Z",
      "submittedAt": "2026-07-10T09:30:00.000Z",
      "createdAt": "2026-07-10T09:00:00.000Z",
      "updatedAt": "2026-07-10T09:30:00.000Z",
      "assessmentCycle": {
        "id": "cycle_001",
        "name": "Q3 2026 PM Assessment",
        "status": "ACTIVE",
        "startDate": "2026-07-10T00:00:00.000Z",
        "endDate": "2026-07-31T23:59:59.999Z",
        "targetRoles": ["PM", "BA", "LCI"]
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

### `GET /assessment-attempts/:id`

Response is the same general shape as `GET /assessment-attempts/me/:id`, but may include admin/supervisor internal fields depending on role scope.

### `GET /assessment-attempts/:id/result-breakdown`

Response:

```json
{
  "success": true,
  "message": "Assessment attempt result breakdown retrieved successfully.",
  "data": {
    "id": "attempt_001",
    "status": "SUBMITTED",
    "audience": "SELF",
    "respondentRole": "PM",
    "overall": {
      "totalScore": 18,
      "maxScore": 20,
      "averageScore": 90
    },
    "sections": [
      {
        "id": "cycle_sec_001",
        "title": "Self Assessment",
        "description": "PM self review",
        "order": 1,
        "audience": "SELF",
        "targetRole": "PM",
        "summary": {
          "questionCount": 2,
          "answeredQuestions": 2,
          "totalScore": 18,
          "maxScore": 20,
          "averageScore": 90
        },
        "questions": [
          {
            "id": "cycle_q_001",
            "questionText": "How effectively did you manage stakeholder communication?",
            "description": "Rate the overall quality of communication.",
            "helpText": "Use concrete examples from the cycle.",
            "narrativePrompt": "Describe one communication outcome that supports your rating.",
            "requiresNarrative": true,
            "questionType": "RATING",
            "scoringMode": "MANUAL",
            "trueOptionValue": null,
            "isRequired": true,
            "order": 1,
            "scaleSize": 5,
            "maxScore": 5,
            "score": 4,
            "options": [],
            "response": {
              "id": "resp_001",
              "cycleQuestionId": "cycle_q_001",
              "ratingValue": 4,
              "textValue": null,
              "booleanValue": null,
              "selectedOptionValue": null,
              "selectedOptionValues": null,
              "narrativeEvidence": "I used scheduled check-ins and documented action items.",
              "updatedAt": "2026-07-10T09:05:00.000Z",
              "aiValidationStatus": "PASSED",
              "aiValidationSummary": "Clarification accepted.",
              "aiFollowUps": [],
              "score": 4
            }
          }
        ]
      }
    ],
    "stakeholderAssessments": [],
    "stakeholderSummary": null,
    "previousAttempt": null,
    "commentaryId": "commentary_001"
  }
}
```

## A4. Reports, commentary, and learning resource endpoint samples

### `GET /reports?page=1&limit=10`

Response:

```json
{
  "success": true,
  "message": "Assessment reports retrieved successfully.",
  "data": [
    {
      "id": "result_001",
      "assessmentCycleId": "cycle_001",
      "pmId": "pm_001",
      "status": "COMPLETED",
      "overallScore": 86.5,
      "overallClassification": "STRONG",
      "lciAverageScore": 88,
      "baAverageScore": 82,
      "pmSelfAssessmentScore": 90,
      "finalPhiScore": 86.8,
      "finalGrade": "B",
      "finalGradeLabel": "Very Good",
      "responseCount": 18,
      "stakeholderCount": 3,
      "executiveSummary": "This report combines your self-assessment and submitted stakeholder feedback.",
      "generatedAt": "2026-08-02T10:00:00.000Z",
      "createdAt": "2026-08-02T10:00:00.000Z",
      "updatedAt": "2026-08-02T10:00:00.000Z",
      "assessmentCycle": {
        "id": "cycle_001",
        "name": "Q3 2026 PM Assessment",
        "frequency": "QUARTERLY",
        "startDate": "2026-07-10T00:00:00.000Z",
        "endDate": "2026-07-31T23:59:59.999Z",
        "reviewEndDate": "2026-08-10T23:59:59.999Z",
        "status": "UNDER_REVIEW",
        "phiAllocation": {
          "LCI": 40,
          "BA": 30,
          "PM": 30
        },
        "gradeBands": []
      },
      "pm": {
        "id": "pm_001",
        "firstName": "Pat",
        "lastName": "Manager",
        "email": "pat@example.com",
        "regionId": "region_001",
        "supervisorId": "sup_001"
      },
      "competencies": [],
      "insights": [],
      "recommendations": [],
      "partnershipHealth": {
        "id": "ph_001",
        "assessmentResultId": "result_001",
        "classification": "STABLE",
        "alignmentScore": 84,
        "trustScore": 87,
        "executionScore": 85,
        "narrative": "Partnership health is stable.",
        "dimensions": []
      },
      "risks": []
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

### `POST /reports/generate`

Request:

```json
{
  "assessmentCycleId": "cycle_001",
  "pmId": "pm_001"
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment report generated successfully.",
  "data": {
    "id": "result_001",
    "assessmentCycleId": "cycle_001",
    "pmId": "pm_001",
    "status": "COMPLETED",
    "overallScore": 86.5,
    "overallClassification": "STRONG",
    "lciAverageScore": 88,
    "baAverageScore": 82,
    "pmSelfAssessmentScore": 90,
    "finalPhiScore": 86.8,
    "finalGrade": "B",
    "finalGradeLabel": "Very Good",
    "responseCount": 18,
    "stakeholderCount": 3,
    "executiveSummary": "This report combines your self-assessment and submitted stakeholder feedback.",
    "generatedAt": "2026-08-02T10:00:00.000Z",
    "createdAt": "2026-08-02T10:00:00.000Z",
    "updatedAt": "2026-08-02T10:00:00.000Z",
    "assessmentCycle": {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "frequency": "QUARTERLY",
      "startDate": "2026-07-10T00:00:00.000Z",
      "endDate": "2026-07-31T23:59:59.999Z",
      "reviewEndDate": "2026-08-10T23:59:59.999Z",
      "status": "UNDER_REVIEW",
      "phiAllocation": {
        "LCI": 40,
        "BA": 30,
        "PM": 30
      },
      "gradeBands": []
    },
    "pm": {
      "id": "pm_001",
      "firstName": "Pat",
      "lastName": "Manager",
      "email": "pat@example.com",
      "regionId": "region_001",
      "supervisorId": "sup_001"
    },
    "competencies": [],
    "insights": [],
    "recommendations": [],
    "partnershipHealth": {
      "id": "ph_001",
      "assessmentResultId": "result_001",
      "classification": "STABLE",
      "alignmentScore": 84,
      "trustScore": 87,
      "executionScore": 85,
      "narrative": "Partnership health is stable.",
      "dimensions": []
    },
    "risks": []
  }
}
```

### `POST /reports/generate/bulk`

Request:

```json
{
  "assessmentCycleId": "cycle_001",
  "pmIds": ["pm_001", "pm_002"]
}
```

Response:

```json
{
  "success": true,
  "message": "Assessment report batch processed.",
  "data": {
    "assessmentCycleId": "cycle_001",
    "requestedCount": 2,
    "generatedCount": 1,
    "skippedCount": 1,
    "failedCount": 0,
    "results": [
      {
        "pmId": "pm_001",
        "status": "GENERATED",
        "reportId": "result_001"
      },
      {
        "pmId": "pm_002",
        "status": "SKIPPED",
        "message": "A completed report already exists for this PM and assessment cycle."
      }
    ]
  }
}
```

### `GET /reports/commentaries`

Response:

```json
{
  "success": true,
  "message": "Supervisor commentary tasks retrieved successfully.",
  "data": [
    {
      "id": "commentary_001",
      "assessmentCycleId": "cycle_001",
      "pmId": "pm_001",
      "supervisorId": "sup_001",
      "commentary": "Strong ownership and communication, but needs more follow-through.",
      "status": "PENDING",
      "createdAt": "2026-08-01T09:00:00.000Z",
      "updatedAt": "2026-08-01T09:00:00.000Z",
      "assessmentCycle": {
        "id": "cycle_001",
        "name": "Q3 2026 PM Assessment",
        "reviewEndDate": "2026-08-10T23:59:59.999Z"
      },
      "pm": {
        "id": "pm_001",
        "firstName": "Pat",
        "lastName": "Manager"
      },
      "participants": {
        "pm": {
          "attemptId": "attempt_001",
          "submittedAt": "2026-07-10T09:30:00.000Z",
          "user": {
            "id": "pm_001",
            "firstName": "Pat",
            "lastName": "Manager",
            "fullName": "Pat Manager",
            "email": "pat@example.com",
            "roles": ["PM"]
          }
        },
        "stakeholders": [
          {
            "attemptId": "attempt_010",
            "submittedAt": "2026-07-12T11:00:00.000Z",
            "user": {
              "id": "ba_001",
              "firstName": "Bola",
              "lastName": "Associate",
              "fullName": "Bola Associate",
              "email": "bola@example.com",
              "roles": ["BA"]
            }
          }
        ]
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

### `PATCH /reports/commentaries/:id`

Request:

```json
{
  "commentary": "Strong ownership and communication, but needs more follow-through.",
  "submit": true
}
```

Response:

```json
{
  "success": true,
  "message": "Supervisor commentary submitted successfully.",
  "data": {
    "id": "commentary_001",
    "assessmentCycleId": "cycle_001",
    "pmId": "pm_001",
    "supervisorId": "sup_001",
    "commentary": "Strong ownership and communication, but needs more follow-through.",
    "status": "SUBMITTED",
    "createdAt": "2026-08-01T09:00:00.000Z",
    "updatedAt": "2026-08-01T09:15:00.000Z",
    "assessmentCycle": {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "reviewEndDate": "2026-08-10T23:59:59.999Z"
    },
    "pm": {
      "id": "pm_001",
      "firstName": "Pat",
      "lastName": "Manager"
    },
    "participants": {
      "pm": null,
      "stakeholders": []
    }
  }
}
```

### `PATCH /reports/risks/:id/acknowledge`

Response:

```json
{
  "success": true,
  "message": "Risk alert acknowledged successfully.",
  "data": {
    "id": "risk_001",
    "assessmentResultId": "result_001",
    "severity": "HIGH",
    "title": "Execution consistency requires attention",
    "description": "Stakeholder feedback shows uneven follow-through.",
    "competencyKey": "execution_consistency",
    "acknowledgedAt": "2026-08-03T08:00:00.000Z",
    "acknowledgedById": "sup_001",
    "createdAt": "2026-08-02T10:00:00.000Z"
  }
}
```

### `GET /reports/cycle/:cycleId/pm/:pmId`

Response is the same general shape as `GET /reports/:id`.

### `GET /reports/:id`

Response:

```json
{
  "success": true,
  "message": "Assessment report retrieved successfully.",
  "data": {
    "id": "result_001",
    "assessmentCycleId": "cycle_001",
    "pmId": "pm_001",
    "status": "COMPLETED",
    "overallScore": 86.5,
    "overallClassification": "STRONG",
    "lciAverageScore": 88,
    "baAverageScore": 82,
    "pmSelfAssessmentScore": 90,
    "finalPhiScore": 86.8,
    "finalGrade": "B",
    "finalGradeLabel": "Very Good",
    "responseCount": 18,
    "stakeholderCount": 3,
    "executiveSummary": "This report combines your self-assessment and submitted stakeholder feedback.",
    "generatedAt": "2026-08-02T10:00:00.000Z",
    "createdAt": "2026-08-02T10:00:00.000Z",
    "updatedAt": "2026-08-02T10:00:00.000Z",
    "assessmentCycle": {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "frequency": "QUARTERLY",
      "startDate": "2026-07-10T00:00:00.000Z",
      "endDate": "2026-07-31T23:59:59.999Z",
      "reviewEndDate": "2026-08-10T23:59:59.999Z",
      "status": "UNDER_REVIEW",
      "phiAllocation": {
        "LCI": 40,
        "BA": 30,
        "PM": 30
      },
      "gradeBands": []
    },
    "pm": {
      "id": "pm_001",
      "firstName": "Pat",
      "lastName": "Manager",
      "email": "pat@example.com",
      "regionId": "region_001",
      "supervisorId": "sup_001"
    },
    "competencies": [
      {
        "id": "comp_001",
        "assessmentResultId": "result_001",
        "competencyKey": "communication",
        "competencyName": "Communication",
        "classification": "STRONG",
        "alignmentGap": 6,
        "evidenceCount": 4,
        "order": 1
      }
    ],
    "insights": [
      {
        "id": "insight_001",
        "assessmentResultId": "result_001",
        "type": "STRENGTH",
        "title": "Communication is a demonstrated strength",
        "narrative": "Your self-assessment and stakeholder evidence place communication among your strongest competencies.",
        "competencyKey": "communication",
        "confidence": 88,
        "order": 1
      }
    ],
    "recommendations": [
      {
        "id": "rec_001",
        "assessmentResultId": "result_001",
        "title": "Strengthen execution consistency",
        "rationale": "This competency is currently classified as developing.",
        "action": "Agree one observable behavior and review progress monthly with your supervisor.",
        "successMeasure": "Demonstrate the agreed behavior in at least three documented interactions.",
        "targetDate": null,
        "competencyKey": "execution_consistency",
        "priority": "MEDIUM",
        "order": 1,
        "resources": [
          {
            "id": "rec_res_001",
            "recommendationId": "rec_001",
            "sourceResourceId": "lr_001",
            "title": "Execution Planning Toolkit",
            "description": "Practical guide to planning and follow-through.",
            "provider": "PMEAT Academy",
            "url": "https://example.com/resources/execution-toolkit",
            "resourceType": "GUIDE",
            "order": 1
          }
        ]
      }
    ],
    "partnershipHealth": {
      "id": "ph_001",
      "assessmentResultId": "result_001",
      "classification": "STABLE",
      "alignmentScore": 84,
      "trustScore": 87,
      "executionScore": 85,
      "narrative": "Partnership health is stable based on the available evidence.",
      "dimensions": []
    },
    "risks": [
      {
        "id": "risk_001",
        "assessmentResultId": "result_001",
        "severity": "HIGH",
        "title": "Execution consistency requires attention",
        "description": "Stakeholder feedback shows uneven follow-through.",
        "competencyKey": "execution_consistency",
        "acknowledgedAt": null,
        "acknowledgedById": null,
        "createdAt": "2026-08-02T10:00:00.000Z"
      }
    ]
  }
}
```

### `GET /learning-resources`

Response:

```json
{
  "success": true,
  "message": "Learning resources retrieved successfully.",
  "data": [
    {
      "id": "lr_001",
      "title": "Execution Planning Toolkit",
      "description": "Practical guide to planning and follow-through.",
      "provider": "PMEAT Academy",
      "url": "https://example.com/resources/execution-toolkit",
      "resourceType": "GUIDE",
      "competencyTags": ["execution_consistency"],
      "isActive": true,
      "createdAt": "2026-07-01T10:00:00.000Z",
      "updatedAt": "2026-07-01T10:00:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

### `POST /learning-resources`

Only an `ADMIN` can create a learning resource. Provide exactly one of `url` for an external
resource or `storedFileId` returned by `POST /files/upload` for an uploaded image, video, audio,
or document. `competencyTags` must use values returned by `GET /learning-resources/metadata`.

Request:

```json
{
  "title": "Execution Planning Toolkit",
  "description": "Practical guide to planning and follow-through.",
  "provider": "PMEAT Academy",
  "url": "https://example.com/resources/execution-toolkit",
  "resourceType": "GUIDE",
  "competencyTags": ["execution_consistency"],
  "isActive": true
}
```

Response:

```json
{
  "success": true,
  "message": "Learning resource created successfully.",
  "data": {
    "id": "lr_001",
    "title": "Execution Planning Toolkit",
    "description": "Practical guide to planning and follow-through.",
    "provider": "PMEAT Academy",
    "url": "https://example.com/resources/execution-toolkit",
    "resourceType": "GUIDE",
    "competencyTags": ["execution_consistency"],
    "isActive": true,
    "createdAt": "2026-07-01T10:00:00.000Z",
    "updatedAt": "2026-07-01T10:00:00.000Z"
  }
}
```

### `PATCH /learning-resources/:id`

Request:

```json
{
  "isActive": false
}
```

Response:

```json
{
  "success": true,
  "message": "Learning resource updated successfully.",
  "data": {
    "id": "lr_001",
    "title": "Execution Planning Toolkit",
    "description": "Practical guide to planning and follow-through.",
    "provider": "PMEAT Academy",
    "url": "https://example.com/resources/execution-toolkit",
    "resourceType": "GUIDE",
    "competencyTags": ["execution_consistency"],
    "isActive": false,
    "createdAt": "2026-07-01T10:00:00.000Z",
    "updatedAt": "2026-07-03T10:00:00.000Z"
  }
}
```

### `DELETE /learning-resources/:id`

Response:

```text
204 No Content
```

## A5. Report export endpoint samples

### `GET /report-exports`

Response:

```json
{
  "success": true,
  "message": "Report exports retrieved successfully.",
  "data": [
    {
      "id": "export_001",
      "assessmentResultId": "result_001",
      "format": "PDF",
      "status": "COMPLETED",
      "storageUrl": "https://storage.example.com/reports/export_001.pdf",
      "previewUrl": "https://api.example.com/api/v1/report-exports/export_001/download?disposition=inline",
      "downloadUrl": "https://api.example.com/api/v1/report-exports/export_001/download",
      "createdAt": "2026-08-02T11:00:00.000Z",
      "updatedAt": "2026-08-02T11:01:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

### `POST /report-exports`

Request:

```json
{
  "assessmentResultId": "result_001",
  "format": "PDF"
}
```

Response:

```json
{
  "success": true,
  "message": "Report export generated successfully.",
  "data": {
    "id": "export_001",
    "assessmentResultId": "result_001",
    "format": "PDF",
    "status": "PENDING",
    "storageUrl": null,
    "previewUrl": "https://api.example.com/api/v1/report-exports/export_001/download?disposition=inline",
    "downloadUrl": "https://api.example.com/api/v1/report-exports/export_001/download",
    "createdAt": "2026-08-02T11:00:00.000Z",
    "updatedAt": "2026-08-02T11:00:00.000Z"
  }
}
```

### `GET /report-exports/:id`

Response:

```json
{
  "success": true,
  "message": "Report export retrieved successfully.",
  "data": {
    "id": "export_001",
    "assessmentResultId": "result_001",
    "format": "PDF",
    "status": "COMPLETED",
    "storageUrl": "https://storage.example.com/reports/export_001.pdf",
    "previewUrl": "https://api.example.com/api/v1/report-exports/export_001/download?disposition=inline",
    "downloadUrl": "https://api.example.com/api/v1/report-exports/export_001/download",
    "createdAt": "2026-08-02T11:00:00.000Z",
    "updatedAt": "2026-08-02T11:01:00.000Z"
  }
}
```

### `GET /report-exports/:id/download`

Response:

```text
200 OK
Content-Type: application/pdf
Content-Disposition: attachment; filename="assessment-report.pdf"
```

Or the backend may return a `302` redirect to a stored file URL.

## A6. Analytics endpoint samples

### `GET /analytics/pm/me`

Response:

```json
{
  "success": true,
  "message": "PM analytics retrieved successfully.",
  "data": {
    "latestResult": {
      "id": "result_001",
      "assessmentCycle": {
        "id": "cycle_001",
        "name": "Q3 2026 PM Assessment",
        "status": "COMPLETED"
      },
      "overallScore": 86.5,
      "overallClassification": "STRONG",
      "finalGrade": "B",
      "finalGradeLabel": "Very Good"
    },
    "competencies": [],
    "insights": [],
    "recommendations": []
  }
}
```

### `GET /analytics/pm/self-assessment/:cycleId`

Response:

```json
{
  "success": true,
  "message": "Self-assessment summary retrieved successfully.",
  "data": {
    "assessmentCycle": {
      "id": "cycle_001",
      "name": "Q3 2026 PM Assessment",
      "status": "UNDER_REVIEW",
      "startDate": "2026-07-10T00:00:00.000Z",
      "endDate": "2026-07-31T23:59:59.999Z",
      "reviewEndDate": "2026-08-10T23:59:59.999Z",
      "classificationThresholds": [
        { "classification": "EXCEPTIONAL", "minPercent": 90 },
        { "classification": "STRONG", "minPercent": 75 },
        { "classification": "DEVELOPING", "minPercent": 60 },
        { "classification": "NEEDS_SUPPORT", "minPercent": 0 }
      ]
    },
    "attempt": {
      "id": "attempt_001",
      "status": "SUBMITTED",
      "startedAt": "2026-07-10T09:00:00.000Z",
      "submittedAt": "2026-07-10T09:30:00.000Z",
      "responseCount": 5
    },
    "basedOn": ["SELF"],
    "isDraftAnalysis": true,
    "finalReportAvailable": true,
    "finalReport": {
      "id": "result_001",
      "status": "COMPLETED",
      "generatedAt": "2026-08-02T10:00:00.000Z"
    },
    "overallScore": 88,
    "overallClassification": "STRONG",
    "competencies": [
      {
        "competencyKey": "communication",
        "competencyName": "Communication",
        "selfScore": 90,
        "classification": "EXCEPTIONAL",
        "evidenceCount": 2,
        "order": 1
      }
    ],
    "recommendations": [
      {
        "title": "Strengthen execution consistency",
        "rationale": "Your self-assessment currently places execution consistency in the developing range.",
        "action": "Choose one concrete behavior to improve execution consistency before the cycle review closes.",
        "successMeasure": "Record at least three examples that demonstrate stronger execution consistency.",
        "competencyKey": "execution_consistency",
        "priority": "MEDIUM",
        "order": 1,
        "resources": []
      }
    ]
  }
}
```

### `GET /analytics/supervisor/portfolio`

Response:

```json
{
  "success": true,
  "message": "Supervisor portfolio analytics retrieved successfully.",
  "data": {
    "pmCount": 4,
    "completedReports": 3,
    "pendingCommentaries": 1,
    "openRisks": 2
  }
}
```

### `GET /analytics/users/me`

Response for supervisor:

```json
{
  "success": true,
  "message": "My user statistics retrieved successfully.",
  "data": {
    "role": "SUPERVISOR",
    "summary": {
      "totalUsers": 8,
      "byStatus": {
        "active": 6,
        "pending": 1,
        "inactive": 1,
        "suspended": 0
      },
      "byRole": {
        "PM": 3,
        "BA": 3,
        "LCI": 2
      }
    },
    "managedPms": [],
    "stakeholders": []
  }
}
```

### `GET /analytics/admin/overview`

Response:

```json
{
  "success": true,
  "message": "Administrative analytics retrieved successfully.",
  "data": {
    "users": {
      "total": 120
    },
    "cycles": {
      "total": 8,
      "active": 2,
      "underReview": 1,
      "completed": 5
    },
    "reports": {
      "completed": 42,
      "failed": 1
    }
  }
}
```

### `GET /analytics/admin/users`

Response:

```json
{
  "success": true,
  "message": "User statistics retrieved successfully.",
  "data": {
    "filters": {
      "regionId": null,
      "role": null,
      "status": null,
      "from": null,
      "to": null
    },
    "totalUsers": 120,
    "byStatus": {
      "active": 102,
      "pending": 8,
      "inactive": 6,
      "suspended": 4
    },
    "byRole": {
      "ADMIN": 2,
      "SUPERVISOR": 6,
      "PM": 40,
      "BA": 36,
      "LCI": 36
    }
  }
}
```

### `GET /analytics/assessment-flows`

Response:

```json
{
  "success": true,
  "message": "Assessment flow analytics retrieved successfully.",
  "data": {
    "filters": {
      "cycleId": null,
      "regionId": null,
      "role": null,
      "cycleStatus": null,
      "participantStatus": null,
      "reportStatus": null,
      "from": null,
      "to": null
    },
    "cycles": {
      "total": 8,
      "byStatus": [
        { "status": "ACTIVE", "_count": { "_all": 2 } },
        { "status": "COMPLETED", "_count": { "_all": 5 } }
      ]
    },
    "participants": {
      "total": 40,
      "byStatus": [
        { "status": "PENDING", "_count": { "_all": 4 } },
        { "status": "SUBMITTED", "_count": { "_all": 36 } }
      ]
    },
    "feedbackRequests": {
      "total": 80,
      "byStatus": [
        { "status": "PENDING", "_count": { "_all": 8 } },
        { "status": "SUBMITTED", "_count": { "_all": 72 } }
      ]
    },
    "selfAssessments": {
      "total": 40,
      "byStatus": [
        { "status": "SUBMITTED", "_count": { "_all": 36 } }
      ]
    },
    "stakeholderAssessments": {
      "total": 72,
      "byStatus": [
        { "status": "SUBMITTED", "_count": { "_all": 72 } }
      ]
    },
    "commentaries": {
      "total": 30,
      "byStatus": [
        { "status": "PENDING", "_count": { "_all": 4 } },
        { "status": "SUBMITTED", "_count": { "_all": 26 } }
      ]
    },
    "reports": {
      "total": 28,
      "byStatus": [
        { "status": "COMPLETED", "_count": { "_all": 27 } },
        { "status": "FAILED", "_count": { "_all": 1 } }
      ]
    }
  }
}
```

### `GET /analytics/insights`

Response:

```json
{
  "success": true,
  "message": "Insight analytics retrieved successfully.",
  "data": {
    "filters": {
      "cycleId": null,
      "regionId": null,
      "role": null,
      "cycleStatus": null,
      "participantStatus": null,
      "reportStatus": null,
      "from": null,
      "to": null
    },
    "results": {
      "totalCompleted": 27,
      "byClassification": [
        { "overallClassification": "STRONG", "_count": { "_all": 14 } },
        { "overallClassification": "DEVELOPING", "_count": { "_all": 10 } }
      ]
    },
    "partnershipHealth": {
      "total": 27,
      "byClassification": [
        { "classification": "STABLE", "_count": { "_all": 15 } },
        { "classification": "WATCH", "_count": { "_all": 8 } }
      ]
    },
    "insights": {
      "total": 96,
      "byType": [
        { "type": "STRENGTH", "_count": { "_all": 30 } },
        { "type": "DEVELOPMENT_AREA", "_count": { "_all": 28 } },
        { "type": "ALIGNMENT_GAP", "_count": { "_all": 18 } },
        { "type": "RISK", "_count": { "_all": 20 } }
      ]
    },
    "recommendations": {
      "total": 58,
      "byPriority": [
        { "priority": "HIGH", "_count": { "_all": 12 } },
        { "priority": "MEDIUM", "_count": { "_all": 46 } }
      ]
    },
    "risks": {
      "total": 20,
      "open": 7,
      "acknowledged": 13,
      "bySeverity": [
        { "severity": "MEDIUM", "_count": { "_all": 11 } },
        { "severity": "HIGH", "_count": { "_all": 9 } }
      ]
    }
  }
}
```

## A7. Workspace endpoint sample

### `GET /workspaces/me`

PM response:

```json
{
  "success": true,
  "message": "Your work queue retrieved successfully.",
  "data": {
    "role": "PM",
    "participation": [
      {
        "id": "participant_001",
        "status": "IN_PROGRESS",
        "assessmentCycle": {
          "id": "cycle_001",
          "name": "Q3 2026 PM Assessment",
          "status": "ACTIVE",
          "startDate": "2026-07-10T00:00:00.000Z",
          "endDate": "2026-07-31T23:59:59.999Z",
          "reviewEndDate": "2026-08-10T23:59:59.999Z"
        }
      }
    ],
    "attempts": [
      {
        "id": "attempt_001",
        "assessmentCycleId": "cycle_001",
        "status": "IN_PROGRESS",
        "startedAt": "2026-07-10T09:00:00.000Z",
        "submittedAt": null
      }
    ],
    "unreadNotificationCount": 3
  }
}
```

Stakeholder response:

```json
{
  "success": true,
  "message": "Your work queue retrieved successfully.",
  "data": {
    "role": "BA",
    "pendingFeedbackRequests": [
      {
        "id": "fr_001",
        "status": "PENDING",
        "assessmentCycle": {
          "id": "cycle_001",
          "name": "Q3 2026 PM Assessment",
          "status": "ACTIVE",
          "startDate": "2026-07-10T00:00:00.000Z",
          "endDate": "2026-07-31T23:59:59.999Z"
        },
        "targetPm": {
          "id": "pm_001",
          "firstName": "Pat",
          "lastName": "Manager"
        },
        "attempt": {
          "id": "attempt_010",
          "status": "IN_PROGRESS",
          "startedAt": "2026-07-11T10:00:00.000Z"
        }
      }
    ],
    "completedFeedbackRequestCount": 2,
    "unreadNotificationCount": 1
  }
}
```

Supervisor response:

```json
{
  "success": true,
  "message": "Your work queue retrieved successfully.",
  "data": {
    "role": "SUPERVISOR",
    "portfolio": {
      "pmCount": 3,
      "pms": [
        {
          "id": "pm_001",
          "firstName": "Pat",
          "lastName": "Manager",
          "email": "pat@example.com",
          "status": "active"
        }
      ]
    },
    "pendingCommentaries": [
      {
        "id": "commentary_001",
        "assessmentCycle": {
          "id": "cycle_001",
          "name": "Q3 2026 PM Assessment",
          "reviewEndDate": "2026-08-10T23:59:59.999Z"
        },
        "pm": {
          "id": "pm_001",
          "firstName": "Pat",
          "lastName": "Manager"
        }
      }
    ],
    "unacknowledgedRisks": [
      {
        "id": "risk_001",
        "assessmentResult": {
          "id": "result_001",
          "pm": {
            "id": "pm_001",
            "firstName": "Pat",
            "lastName": "Manager"
          },
          "assessmentCycle": {
            "id": "cycle_001",
            "name": "Q3 2026 PM Assessment"
          }
        }
      }
    ],
    "unreadNotificationCount": 4
  }
}
```

Admin response:

```json
{
  "success": true,
  "message": "Your work queue retrieved successfully.",
  "data": {
    "role": "ADMIN",
    "activeCycles": [
      {
        "id": "cycle_001",
        "name": "Q3 2026 PM Assessment",
        "status": "UNDER_REVIEW",
        "startDate": "2026-07-10T00:00:00.000Z",
        "endDate": "2026-07-31T23:59:59.999Z",
        "reviewEndDate": "2026-08-10T23:59:59.999Z"
      }
    ],
    "pendingCommentaryCount": 4,
    "unacknowledgedRiskCount": 7,
    "unreadNotificationCount": 5
  }
}
```
