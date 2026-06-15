# Security and Privacy Review

## Implemented Controls

- Helmet security headers, explicit CORS allow-list, 1 MB body limit, and global/auth rate limits.
- JWT access tokens plus rotating persisted refresh tokens with separate signing secrets.
- Bcrypt password hashing and hashed reset, invite, public-share, and idempotency secrets where
  applicable.
- Enumeration-safe password reset behavior.
- Permission, role, supervisor, assignment, region, and ownership checks at service/repository
  boundaries.
- Zod request validation with strict mutation schemas and query allow-lists.
- Case-insensitive role normalization before Prisma enum filtering.
- Soft deletion for historical user/domain integrity.
- Correlation IDs, structured logs, and durable audit events.
- Transactional outbox delivery for email, notification, report, and audit side effects.
- Explicit PM-safe report and attempt serializers.
- Public cycle preview protected by a random hashed token and safe read-only projection.
- User-scoped notification update/delete predicates and export ownership checks.

## Assessment Privacy Rules

- A PM cannot retrieve another PM's self-assessment analytics.
- BA/LCI respondents only access feedback requests created from their PM assignments.
- PM report responses do not expose stakeholder identity, individual stakeholder answers, raw
  evidence snapshots, or model reasoning.
- AI validation checks PM narrative evidence quality but does not manufacture or silently alter the
  selected numeric answer.
- Missing stakeholder feedback remains missing and is not synthesized.
- Email content never includes stakeholder answers, passwords, access/refresh tokens, or raw AI
  reasoning.

## Operational Requirements

- Use production-only secrets of at least the configured minimum length.
- Restrict `ALLOWED_ORIGINS` to deployed frontend origins.
- Run the API and worker under separate least-privilege service identities where possible.
- Use TLS for PostgreSQL, Redis, SMTP/provider APIs, and public HTTP traffic.
- Back up PostgreSQL and test restoration.
- Set retention policies for audit logs, notifications, exports, and assessment evidence.
- Rotate provider/JWT secrets using a documented incident process.
- Monitor failed outbox events, authentication lockouts, report failures, and abnormal export volume.

## Dependency Audit

On June 14, 2026, `npm audit --omit=dev` reported five moderate transitive findings:

- `@hono/node-server` through Prisma development tooling.
- `uuid` through ExcelJS.

npm only proposed `--force` fixes that downgrade Prisma and ExcelJS across breaking major versions.
Those downgrades were not applied automatically. Track upstream patched releases, retest, and
upgrade through a normal dependency change rather than bypassing compatibility review.
