# Complete Assessment Cycle Example

This example uses one PM, one BA, one LCI, one supervisor, and an administrator. It shows the current system behavior from setup through report export.

## 1. Seed and choose templates

Run:

```bash
npm run seed:assessment-templates
npm run seed:learning-resources
```

The JSON seed creates:

- `PM Core Self Assessment` for the PM self-assessment.
- `BA and LCI Stakeholder Feedback` for normal BA/LCI feedback.
- `BA and LCI Partnership Impact Review` for a deeper BA/LCI review.

Each template has five sections and three questions per section. The JSON `targetRoles` property
defines which respondent roles may use the template.

## 2. Create and publish a cycle

The administrator creates a cycle with:

- PM self template: `PM Core Self Assessment`
- Stakeholder template: `BA and LCI Stakeholder Feedback`
- Target roles: `PM`, `BA`, and `LCI`
- Start: July 1
- Assessment end: July 21
- Review end: July 28

Publishing before July 1 changes the cycle to `SCHEDULED` and freezes the participant snapshot. A recurring worker runs every five minutes. On or after July 1 it changes the cycle to `ACTIVE` and sends assignment notifications.

The same worker moves an expired active cycle to `UNDER_REVIEW`, then to `COMPLETED` after the review end date. An administrator can start review early with:

```http
POST /api/v1/assessment-cycles/{cycleId}/review
```

## 3. Complete the assessments

The PM starts a `SELF` attempt. The BA and LCI each start a `STAKEHOLDER` attempt with the PM's ID as `targetPmId`.

Example answers for the Delivery section:

| Respondent | Answer        | Normalized score |
| ---------- | ------------- | ---------------: |
| PM         | Rating 5 of 5 |              100 |
| BA         | Rating 3 of 5 |               50 |
| LCI        | Rating 4 of 5 |               75 |

For a 1-5 rating, normalization is:

```text
(selected - minimum) / (maximum - minimum) * 100
```

Therefore, a rating of 3 becomes `(3 - 1) / (5 - 1) * 100 = 50`.

Single-choice scores are divided by the highest option score. Boolean answers default to `true = 100` and `false = 0`, but boolean questions can now define `trueScore` and `falseScore` so either answer can carry the stronger weight when that better matches the assessment intent. Multiple-choice scoring uses the average selected option score divided by the highest available option score. Text answers provide evidence but do not add a numeric score.

AI validation checks narrative quality and may request follow-up evidence. It does not replace or secretly change the selected numeric answer. Final competency scoring uses the submitted answers.

## 4. Combine PM and stakeholder scores

Stakeholder responses are averaged first. If BA scores 50 and LCI scores 75:

```text
stakeholder score = (50 + 75) / 2 = 62.5
combined score = PM score * 40% + stakeholder score * 60%
combined score = 100 * 0.40 + 62.5 * 0.60 = 77.5
```

Default classifications are:

- `EXCEPTIONAL`: 90-100
- `STRONG`: 75-89.99
- `DEVELOPING`: 60-74.99
- `NEEDS_SUPPORT`: below 60

The example competency is therefore `STRONG`.

## 5. Supervisor review

The supervisor does not currently submit another scored assessment. The supervisor reviews the submitted evidence and adds commentary, then submits it. This avoids silently counting one person twice.

If supervisors should provide scored answers in a future product version, that should be introduced as a distinct `SUPERVISOR` audience with an explicit weight, not hidden inside commentary.

Reports require:

- A submitted PM self-assessment.
- Any stakeholder feedback that was submitted before closure.
- Submitted supervisor commentary.
- Cycle status `UNDER_REVIEW` or `COMPLETED`.

Missing BA or LCI feedback does not block closure. The report uses available submitted evidence, records the actual stakeholder count, and exposes insufficient-data classifications where evidence is absent.

## 6. Generate results and recommendations

An administrator or the PM's supervisor generates the final report. The deterministic scoring is authoritative; AI enriches summaries, themes, partnership health, risks, and recommendation wording.

Recommendations now use a high eligibility threshold:

- A competency below 95 may receive a recommendation.
- A competency at 95 or above does not receive one.
- If every scored competency is at least 95, `recommendations` is an empty array.
- Learning resources are attached only when their competency tags match a generated recommendation.

Before the final report exists, the PM can view a self-only draft:

```http
GET /api/v1/analytics/pm/self-assessment/{cycleId}
```

That draft clearly reports `basedOn: ["SELF"]`. The final report combines self, submitted stakeholder evidence, and supervisor commentary.

## 7. Download and export

The export endpoints generate PDF or spreadsheet content from the stored assessment result. The current implementation streams generated files to the caller rather than persisting them in S3 or Cloudinary.

Object storage becomes useful when reports need permanent signed links, asynchronous large-file generation, retention policies, or repeated download without regeneration. Streaming is acceptable while reports are small and generated on demand.
