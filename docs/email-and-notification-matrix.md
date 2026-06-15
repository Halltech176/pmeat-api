# PMEAT Email and Notification Matrix

This document records the communication contract implemented by the backend. Email delivery and
most domain notifications are persisted to the transactional outbox before delivery. The outbox
worker retries transient failures with backoff; a failed provider call does not roll back the
business transaction.

## Content Standard

- Address the recipient by first name and name the assessment cycle or affected PM where relevant.
- Use a single clear action and a frontend URL appropriate to the recipient.
- Give dates in an unambiguous format.
- BA and LCI messages explain whose feedback is requested and use appreciative language.
- PM report emails state that stakeholder identities and individual answers are private.
- Report emails attach the generated PDF and provide an authenticated report link.
- Do not include passwords, raw tokens, stakeholder answers, AI reasoning, or internal scoring
  snapshots in email or notification text.

## User Lifecycle

| Event | Recipient | Email | In-app notification | Trigger |
| --- | --- | --- | --- | --- |
| User invited/onboarded | New user | `invite` | No | Admin, supervisor, or PM onboarding succeeds |
| Invite accepted | Activated user | `welcome` | No | Password or social invite acceptance succeeds |
| Password reset requested | Existing account | `password_reset` | No | Enumeration-safe reset request |
| Password changed | Account owner | `password_changed` | No | Reset token is consumed |
| Account suspended | Account owner | `account_suspended` | No | Authorized suspension |
| Account reactivated | Account owner | `account_reactivated` | No | Authorized reactivation |

## Assessment Lifecycle

| Event | Recipient | Email | Notification | Rule |
| --- | --- | --- | --- | --- |
| Active cycle assigned | PM | `assessment_assigned` | `assessment_assigned` | PM is an active cycle participant |
| Feedback assigned | BA/LCI | `assessment_assigned` | `assessment_assigned` | Active PM assignment produced a feedback request |
| Pending reminder | PM or BA/LCI | `assessment_reminder` | `assessment_reminder` | Active window and no submitted attempt |
| Attempt started | Supervisor, when applicable | `assessment_started` | Event notification | First attempt activity |
| PM submitted | PM | `assessment_submitted` | Event notification | Required answers and PM AI evidence rules pass |
| Stakeholder submitted | Supervisor, when applicable | `feedback_submitted` | Event notification | BA/LCI attempt submitted |
| Window closed incomplete | Incomplete PM/BA/LCI | `assessment_closed` | `assessment_closed` | Cycle enters `UNDER_REVIEW` without their submission |
| All assigned feedback received | PM | `all_feedback_received` | `all_feedback_received` | PM submitted and every assigned feedback request submitted |
| Review ready | Supervisor | `supervisor_review_pending` | `supervisor_review_pending` | Cycle enters review and PM self-assessment is submitted |
| Draft missed start date | Active admins | `draft_cycle_overdue` | `draft_cycle_overdue` | Daily reminder, deduplicated per admin/cycle/day |

Assessment reminders run daily. Scheduled cycle activation and lifecycle transitions are checked
every five minutes. Draft-cycle reminders run daily. Exact schedules are defined in
`src/jobs/recurring-jobs.ts`.

## Results and Reports

| Event | Recipient | Email | Notification | Delivery |
| --- | --- | --- | --- | --- |
| Report generated | PM | `report_ready` | `report_ready` | Durable outbox; PDF attached; authenticated link included |
| Result publication confirmed | Supervisor | `supervisor_results_published` | `supervisor_results_published` | Separate durable outbox event |
| Explicit export completed | Requester | `report_ready` | Export state available through API | Artifact attached when supported |

`results_published` remains a renderable template for integrations that publish results separately,
but the current report-generation workflow deliberately uses `report_ready` to avoid duplicate PM
emails for the same result.

## Notification Query Contract

`GET /api/v1/notifications` is scoped to the authenticated user. It supports:

- `q` or `search`: title/message search.
- `type`, `entityType`, `entityId`, `read`: exact filters.
- `from`, `to`: creation date range.
- `sortBy`: `createdAt`, `readAt`, or `type`.
- `sortOrder`, `page`, and `limit`.

Mark-read and delete operations always include the authenticated `userId` in the database predicate,
preventing one user from modifying another user's notifications.

## Template Inventory

All HTML templates under `src/email/templates` are exercised by
`src/email/email.templates.test.ts`. Rendering escapes interpolated HTML, supports optional
sections, and resolves frontend links from validated application configuration.
