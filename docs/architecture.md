# PMEAT Modular Monolith Architecture

## Runtime Shape

```mermaid
flowchart LR
  Client["Web or Postman client"] --> API["Express API"]
  API --> Auth["JWT, permissions, role and ownership policies"]
  API --> Modules["Feature modules"]
  Modules --> Prisma["Prisma repositories and read models"]
  Prisma --> PostgreSQL["PostgreSQL"]
  Modules --> Outbox["Transactional outbox"]
  Scheduler["BullMQ recurring jobs"] --> Worker["Maintenance worker"]
  Worker --> Outbox
  Outbox --> Email["Email provider"]
  Outbox --> Notifications["In-app notifications"]
  Outbox --> Audit["Audit log"]
```

## Principles

- A module owns its business rules, application use cases, persistence adapter, API presentation, and tests.
- Controllers and routes are thin presentation adapters. They validate transport concerns and invoke application services.
- Services coordinate use cases and policies. Repositories contain persistence operations and transaction boundaries.
- Repositories never depend on services, controllers, or routes.
- Command-oriented services do not import Prisma directly. Analytics and workspace query services are explicit read-model exceptions.
- Cross-module calls should use a deliberate public service, policy, serializer, or domain component rather than another module's controller.
- Shared domain rules belong in a focused domain module, not in `common`. `assessment-scoring` is the canonical scoring and classification implementation.
- `common` is reserved for transport-neutral primitives and platform-wide utilities.
- Side effects are durable outbox events. The generic outbox owns claiming, retry, backoff, and completion; business modules own event handlers.
- Read endpoints do not perform hidden state transitions. Scheduled lifecycle changes belong to maintenance workers.
- External/public response models use explicit projections. Sensitive records are private by default.

## Dependency Direction

```text
routes/controllers
        |
        v
application services/policies
        |
        v
repositories and domain components
        |
        v
Prisma/database

workers -> outbox dispatcher -> module-owned event handlers
```

## Current Modules

- `auth`: authentication, tokens, invitation acceptance, account access.
- `users`: user lifecycle, roles, supervisors, and PM assignments.
- `assessment-templates`: reusable questionnaire definitions.
- `assessment-cycles`: cycle-owned questionnaire snapshots and lifecycle.
- `assessment-attempts`: eligibility, answers, AI follow-ups, submission, aggregation, and progress.
- `assessment-scoring`: reusable deterministic score normalization and classification.
- `reports`: result generation, projections, artifacts, delivery handlers, risks, commentary, and learning resources.
- `analytics`: read models and aggregate organizational insight queries.
- `workspaces`: role-specific work queues/read models.
- `notifications`, `audit-logs`, and `outbox`: cross-cutting operational modules.

## Module Anatomy

New modules follow:

```text
src/modules/example/
  example.dto.ts          Zod transport schemas, types, query allow-lists
  example.policy.ts       Pure authorization/business-state rules when needed
  example.repository.ts   Prisma reads, writes, transactions
  example.service.ts      Application use cases and cross-component coordination
  example.serializer.ts   Explicit public/role-specific response projection
  example.controller.ts   HTTP-to-service adaptation
  example.routes.ts       Middleware, permissions, validation, route registration
  example.service.test.ts Unit/service tests
  example.routes.test.ts  Integration tests where transport behavior matters
```

Use `npm run generate:module`. The generator writes Prisma models into `prisma/models`, adds route
registration markers, creates CRUD permissions, optionally assigns default role permissions, and
generates strict request validation. `npm run plop:check` protects these conventions.

## Request Lifecycle

1. Global middleware applies security headers, CORS, body limits, correlation IDs, logging, and
   rate limiting.
2. `authenticate` validates the access token and loads canonical user/role/permission context.
3. `authorize` checks the permission action.
4. `requireRoles` and module policy code enforce role, ownership, region, supervisor, or assignment
   scope.
5. `validateRequest` parses strict Zod schemas and replaces request values with normalized output.
6. Controllers call one service use case and format through `ApiResponse`.
7. Services enforce business state and coordinate repositories/domain components.
8. Repositories execute Prisma operations and own atomic transaction boundaries.
9. Serializers remove private/internal fields before the response leaves the module.
10. The global error handler emits the standard error envelope with correlation ID.

## Data and Schema Layout

Prisma uses a multi-file schema:

- `prisma/schema.prisma`: generator and datasource.
- `prisma/enums.prisma`: shared database enums.
- `prisma/models/*.prisma`: bounded model groups.
- `prisma/migrations/*`: immutable migration history.

Never manually add a model to the root file. Run `npm run db:generate` after schema changes and add a
migration. Production/review environments use `npm run db:migrate:deploy`; local schema development
uses `npm run db:migrate`.

## Commands, Queries, and Side Effects

- Command services own mutations and must use repositories rather than importing Prisma directly.
- Analytics and workspace modules are explicit read-model exceptions because they compose
  cross-module aggregates without changing state.
- HTTP GET handlers do not transition lifecycle state.
- Scheduled state changes run in the maintenance worker.
- Email, notification, and audit side effects are written to the transactional outbox in or directly
  after the owning transaction.
- Module-owned handlers perform business delivery; the generic outbox only claims, retries, backs
  off, and marks completion/failure.

## Transaction Rules

- State changes that must remain consistent are committed in one Prisma transaction.
- Attempt creation and participation/feedback-request status changes are atomic.
- Attempt submission and ownership submission status are atomic.
- Cycle question and option creation is atomic.
- Final report replacement and report delivery events are atomic.
- Other domain side effects are persisted durably before the application command returns.

## Enforcement

`npm run architecture:check` rejects:

- Static import cycles.
- Repositories importing upper layers.
- Controllers/routes reaching directly into another module.
- Business dependencies inside the generic outbox.
- Infrastructure dependencies inside the scoring domain.

The architecture check is part of `npm run check` and the Husky pre-push gate.

## Security and Privacy Boundaries

- Access tokens are signed separately from refresh tokens.
- Refresh, reset, invite, public-share, and idempotency secrets are stored hashed where applicable.
- Passwords use bcrypt; reset requests do not reveal whether an account exists.
- Login and authentication-sensitive routes have dedicated rate limits.
- Request bodies are capped at 1 MB and unknown strict-schema properties are rejected.
- Query filters and sort fields use explicit allow-lists; enum values are normalized before Prisma.
- Ownership predicates are applied in repositories/services, not trusted from client-supplied IDs.
- Public cycle previews use random hashed tokens and an explicit safe projection.
- PM report serialization removes stakeholder identities, answers, raw evidence, and model internals.
- Logs and email payloads must not contain passwords, raw access/refresh tokens, or private response
  bodies.

## Testing and Delivery

The standard gate is `npm run check`:

1. Architecture dependency check.
2. Plop generator structure check.
3. Postman regeneration and route inventory check.
4. TypeScript typecheck.
5. ESLint.
6. Prettier check.
7. Jest tests.
8. Production build and email-template asset copy.

Husky runs the same gate before push. Database migration and seed verification are run separately
because they require configured PostgreSQL.

## Reusing This Structure

To use this architecture for another domain:

1. Keep platform primitives (`common`, auth, config, database, logging, outbox) domain-neutral.
2. Create one module per cohesive business capability rather than per database table.
3. Put pure calculations in a dedicated domain component similar to `assessment-scoring`.
4. Keep transport schemas and database models separate; do not expose Prisma records by default.
5. Define permissions as verbs over capabilities and add ownership policies for contextual access.
6. Snapshot mutable definitions when historical reproducibility matters.
7. Persist external side effects through an outbox when the business write must survive provider
   failure.
8. Add a read-model module for cross-capability dashboards instead of coupling write services.
9. Enforce the intended dependency direction with a script in CI.
10. Generate executable API artifacts from source-controlled route inventory.
