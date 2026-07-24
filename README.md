# PMEAT Backend

PMEAT Backend is the Node.js API for the Partnership Manager Evaluation, Assessment, and Tracking platform. It is an Express + TypeScript service using Prisma with PostgreSQL, Redis-backed BullMQ queues, JWT authentication, role/permission authorization, audit logging, email delivery, and a modular route/service/repository structure.

## Tech Stack

- **Runtime:** Node.js with TypeScript
- **HTTP framework:** Express
- **Database:** PostgreSQL
- **ORM:** Prisma 7 with `@prisma/adapter-pg`
- **Queue system:** BullMQ with Redis
- **Validation:** Zod
- **Authentication:** JWT access and refresh tokens
- **Password hashing:** bcrypt
- **Email:** Nodemailer/SMTP, ZeptoMail, and mock mode
- **Logging:** Pino, file logging, console logging, and optional Better Stack transport
- **Testing:** Jest, ts-jest, Supertest
- **Code quality:** ESLint, Prettier, TypeScript
- **Scaffolding:** Plop module generator

## Project Structure

```txt
src/
  app.ts                    Express app setup, middleware, and route registration
  server.ts                 API boot process, database/Redis startup, graceful shutdown
  config.ts                 Environment validation and typed runtime config
  database/                 Prisma client and database connection helpers
  redis/                    Redis client setup
  modules/                  Feature modules
  common/                   Shared middleware, guards, errors, responses, query helpers
  workers/                  Queue worker processes
  jobs/                     Recurring jobs, durable side-effect dispatch, outbox routing
  email/                    Email service and HTML templates
  seeds/                    Seed logic for regions, permissions, roles, and admin user
  scripts/                  Seed, architecture, Plop, and Postman generation/check scripts
tests/                      Shared Jest helpers and test setup
prisma/                     Prisma schema and migrations
plop-templates/             Templates used by the module generator
```

## Prerequisites

Install these before running the backend:

- Node.js 20+
- npm
- Docker Desktop, if using the included PostgreSQL and Redis services
- PostgreSQL 16, if not using Docker
- Redis 7, if not using Docker

## Quick Start

1. Install dependencies:

```bash
npm install
```

2. Create your environment file:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

3. Start PostgreSQL and Redis:

```bash
docker compose up -d
```

This starts:

- PostgreSQL on `localhost:5432`
- Redis on `localhost:6379`

4. Run database migrations:

```bash
npm run db:migrate
```

5. Seed default data:

```bash
npm run seed
```

This creates the configured regions, permissions, roles, and admin user.

6. Start the API in development mode:

```bash
npm run dev
```

The API should be available at:

- Health check: `http://localhost:3000/health`
- API root: `http://localhost:3000/api/v1`

## Running Workers

Queue workers are responsible for email, audit, and notification jobs.

Run workers in a separate terminal during development:

```bash
npm run worker:dev
```

For faster reloads:

```bash
npm run worker:dev:fast
```

Alternatively, set this in `.env` to run workers inside the API process:

```env
START_WORKERS_WITH_API=true
```

For review and local development, the separate worker terminal is usually easier to inspect.

## Environment Variables

The app validates environment variables at startup in `src/config.ts`. If a required value is missing or invalid, startup fails with a clear validation error.

Important variables:

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | `development`, `production`, or `test` |
| `APP_PORT` | HTTP server port, default `3000` |
| `API_PREFIX` | API route prefix, default `/api/v1` |
| `START_WORKERS_WITH_API` | Starts BullMQ workers inside the API process when `true` |
| `APP_BASE_URL` | Backend base URL |
| `FRONTEND_URL` | Frontend app URL used for CORS/email flows |
| `ALLOWED_ORIGINS` | Comma-separated CORS allowlist |
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string |
| `JWT_ACCESS_SECRET` | Access token signing secret, minimum 32 characters |
| `JWT_REFRESH_SECRET` | Refresh token signing secret, minimum 32 characters |
| `EMAIL_PROVIDER` | `mailtrap`, `gmail`, `zepto`, `resend`, `sendbyte`, or `mock` |
| `EMAIL_FROM` | Sender email address |
| `LOG_TRANSPORTS` | Comma-separated transports: `console`, `file`, `betterstack` |
| `SEED_ADMIN_EMAIL` | Seeded admin email |
| `SEED_ADMIN_PASSWORD` | Seeded admin password |

Email provider-specific requirements:

- `EMAIL_PROVIDER=mailtrap` requires `MAILTRAP_HOST`, `MAILTRAP_PORT`, `MAILTRAP_USER`, and `MAILTRAP_PASS`.
- `EMAIL_PROVIDER=gmail` requires `GMAIL_USER` and `GMAIL_PASS`.
- `EMAIL_PROVIDER=zepto` requires `ZEPTO_API_KEY`.
- `EMAIL_PROVIDER=resend` requires `RESEND_API_KEY`.
- `EMAIL_PROVIDER=sendbyte` requires `SENDBYTE_API_KEY` and `SENDBYTE_EMAIL_FROM`.
- `EMAIL_PROVIDER=mock` is useful for tests and local non-email flows.

For initial Resend testing, use `EMAIL_FROM=onboarding@resend.dev`. Production sending should use an address on a domain verified in Resend.

SendByte live keys also require `SENDBYTE_EMAIL_FROM` to use a domain verified in SendByte. A personal Gmail address cannot be used as a live sender; use a SendByte sandbox key for non-delivering tests or verify a domain for real delivery.

## Database

Prisma uses `prisma/schema.prisma`, shared `prisma/enums.prisma`, and modular
`prisma/models/*.prisma` files.

Current models:

- `User`
- `Region`
- `Role`
- `Permission`
- `UserRole`
- `RolePermission`
- `RefreshToken`
- `AuditLog`
- `Assessment`

Current enums:

- `UserStatus`: `active`, `pending`, `inactive`, `suspended`, `deleted`
- `RegionStatus`: `active`, `inactive`
- `RoleName`: `ADMIN`, `SUPERVISOR`, `PM`, `BA`, `LCI`

Useful database commands:

| Command | Description |
| --- | --- |
| `npm run db:generate` | Generate Prisma client |
| `npm run db:migrate` | Create/apply local development migrations |
| `npm run db:migrate:deploy` | Apply migrations in production/review environments |
| `npm run db:studio` | Open Prisma Studio |

## Seeding

Run all seeders:

```bash
npm run seed
```

Run a specific seeder:

```bash
npm run seed:regions
npm run seed:permissions
npm run seed:roles
npm run seed:admin
npm run seed:assessment-templates
npm run seed:learning-resources
npm run seed:clear
```

## Documentation

- System flow and business rules: `docs/system-end-to-end-guide.md`
- Detailed assessment lifecycle and scoring: `docs/complete-assessment-lifecycle-reference.md`
- Email/notification contract: `docs/email-and-notification-matrix.md`
- Architecture and reuse guide: `docs/architecture.md`
- Human-readable Postman reference: `.codex-docs/POSTMAN_API_DOCUMENTATION.md`
- Importable Postman artifacts: `postman/`

Regenerate and validate Postman artifacts with:

```bash
npm run postman:check
```

Clear all application data in the local/development database:

```bash
npm run seed:clear
```

This command is hard-blocked outside local/test-style targets. It only runs when `NODE_ENV` is `development` or `test`, the database host is local (`localhost`, `127.0.0.1`, `::1`, or the Docker Compose `postgres` host), and the database target includes a `local`, `dev`, or `test` marker. It also skips Prisma migration history.

Seed order is handled for dependent seeders. For example, role seeding ensures permissions exist, and admin seeding ensures permissions and roles exist.

Default seed admin credentials come from `.env`:

```env
SEED_ADMIN_EMAIL=admin@pmeat.org
SEED_ADMIN_PASSWORD=Admin@PMEAT2026!
```

Reviewers should change these values outside local development.

## API Modules

The API prefix defaults to `/api/v1`.

| Module | Base Path | Notes |
| --- | --- | --- |
| Health | `/health` | Public service health check |
| API info | `/api/v1` | Public API metadata |
| Auth | `/api/v1/auth` | Login, logout, refresh, password reset, invite acceptance, current user |
| Users | `/api/v1/users` | User lifecycle, onboarding, supervisors, roles, and PM assignments |
| Roles | `/api/v1/roles` | Role CRUD and permission assignment |
| Permissions | `/api/v1/permissions` | Permission list/create/read |
| Regions | `/api/v1/regions` | Public read, protected create/update |
| Audit logs | `/api/v1/audit-logs` | Protected audit log listing |
| Templates | `/api/v1/assessment-templates` | Draft/active role-targeted questionnaire definitions |
| Cycles | `/api/v1/assessment-cycles` | Snapshot creation, publication, review, completion, and sharing |
| Attempts | `/api/v1/assessment-attempts` | Self-assessment and BA/LCI feedback response workflow |
| Reports | `/api/v1/reports` | Commentary, result generation, recommendations, insights, and risks |
| Exports | `/api/v1/report-exports` | JSON, CSV, XLSX, and PDF artifacts |
| Workspaces | `/api/v1/workspaces` | Role-specific work queues |
| Analytics | `/api/v1/analytics` | PM, supervisor, and admin analytics |

Most protected routes require:

```http
Authorization: Bearer <access_token>
```

Some write routes also use the idempotency middleware and can accept:

```http
Idempotency-Key: <unique-request-key>
```

## Authorization Model

The backend uses roles and permissions seeded into the database.

Default roles:

- `ADMIN`
- `SUPERVISOR`
- `PM`
- `BA`
- `LCI`

Default permissions include:

- `users.create`
- `users.read`
- `users.update`
- `users.delete`
- `users.onboard`
- `roles.manage`
- `permissions.manage`
- `audit.read`
- `regions.manage`
- `assessmentTemplate.*`
- `assessmentCycle.*`
- `assessmentAttempt.*`
- `reports.*`
- `analytics.read`

Route authorization is enforced with `authenticate`, `authorize(...)`, and in some cases `requireRoles(...)`.

## Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start API with nodemon and ts-node |
| `npm run dev:fast` | Start API with ts-node-dev fast reload |
| `npm run clean` | Remove `dist` and `coverage` |
| `npm run build` | Generate Prisma client, compile TypeScript, copy email templates |
| `npm start` | Run the compiled API from `dist/server.js` |
| `npm run typecheck` | Run TypeScript checking without emitting files |
| `npm run lint` | Run ESLint |
| `npm run lint:fix` | Run ESLint with auto-fixes |
| `npm run format` | Format source, tests, and root config files |
| `npm run format:check` | Check formatting |
| `npm run check` | Run typecheck, lint, format check, tests, and build |
| `npm run db:generate` | Generate Prisma client |
| `npm run db:migrate` | Run Prisma development migrations |
| `npm run db:migrate:deploy` | Deploy migrations |
| `npm run db:studio` | Open Prisma Studio |
| `npm run seed` | Run all seeders |
| `npm run seed:regions` | Seed regions only |
| `npm run seed:roles` | Seed roles, ensuring permissions exist |
| `npm run seed:permissions` | Seed permissions only |
| `npm run seed:admin` | Seed admin user, ensuring permissions and roles exist |
| `npm run worker:dev` | Start workers with nodemon and ts-node |
| `npm run worker:dev:fast` | Start workers with ts-node-dev fast reload |
| `npm run worker:start` | Run compiled workers from `dist` |
| `npm test` | Run all Jest tests serially |
| `npm run test:unit` | Run service/query-builder tests |
| `npm run test:integration` | Run route-pattern tests if present |
| `npm run test:e2e` | Run health-check tests |
| `npm run test:watch` | Run Jest in watch mode |
| `npm run test:coverage` | Run tests with coverage |
| `npm run generate` | Open Plop generator |
| `npm run generate:module` | Generate a new PMEAT module |

## Testing

Run tests:

```bash
npm test
```

Run coverage:

```bash
npm run test:coverage
```

Tests load `.env.test`, which points to:

```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/pmeat_test?schema=public
EMAIL_PROVIDER=mock
LOG_LEVEL=silent
```

Important reviewer note: the included Docker Compose file creates `pmeat_dev`. It does not create `pmeat_test`. Before running tests locally, create the test database in PostgreSQL:

```bash
createdb -h localhost -U postgres pmeat_test
```

If using Docker and `createdb` is not installed locally:

```bash
docker exec -it pmeat-postgres createdb -U postgres pmeat_test
```

Then apply migrations to the test database if needed:

```bash
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/pmeat_test?schema=public" npm run db:migrate:deploy
```

On Windows PowerShell:

```powershell
$env:DATABASE_URL="postgresql://postgres:postgres@localhost:5432/pmeat_test?schema=public"
npm run db:migrate:deploy
```

## Production Build

Build:

```bash
npm run build
```

Start the compiled API:

```bash
npm start
```

Start compiled workers:

```bash
npm run worker:start
```

In production-like environments, use:

```bash
npm run db:migrate:deploy
```

instead of `npm run db:migrate`.

## Module Generator

The project includes a Plop generator for creating new modules:

```bash
npm run generate:module
```

The generator creates:

- DTO
- Repository
- Service
- Controller
- Routes
- Service test
- Prisma model stub
- Route registration in `src/app.ts`
- Default CRUD permissions
- Optional role permission assignment

After generating a module, review the generated Prisma model, create a migration, and adjust the business logic/tests as needed.

## Logging

Logs are configured through `LOG_TRANSPORTS`.

Examples:

```env
LOG_TRANSPORTS=console,file
LOG_FILE_PATH=logs/app.log
```

Supported transports:

- `console`
- `file`
- `betterstack`

If `betterstack` is enabled, `BETTER_STACK_SOURCE_TOKEN` is required.

## Middleware and Request Behavior

The app registers these global behaviors:

- Helmet security headers
- CORS based on `ALLOWED_ORIGINS`
- JSON and URL-encoded body parsing with a `10kb` limit
- Correlation IDs via `X-Correlation-Id`
- HTTP request logging outside test mode
- Global rate limiting
- Not-found handler
- Global error handler

Auth routes have their own tighter rate limit using `AUTH_RATE_LIMIT_MAX`.

## Local Development Checklist

For a clean local run:

```bash
npm install
cp .env.example .env
docker compose up -d
npm run db:migrate
npm run seed
npm run dev
```

In another terminal:

```bash
npm run worker:dev
```

Verify:

```bash
curl http://localhost:3000/health
curl http://localhost:3000/api/v1
```

## Reviewer Notes

- `.env.example` contains the complete expected environment shape.
- `.env` is ignored by git and should contain local secrets only.
- The API will not start unless PostgreSQL and Redis are reachable.
- The API connects to both PostgreSQL and Redis during startup, even if workers are run separately.
- Development database defaults to `pmeat_dev`.
- Test database defaults to `pmeat_test` and must be created separately.
- Email can be set to `mock` for local review if real provider credentials are unavailable.
- `npm run check` is the broad verification command before handing off changes.
- `START_WORKERS_WITH_API=false` is the default; run workers separately unless intentionally testing embedded workers.
