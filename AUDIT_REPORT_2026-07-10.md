# PMEAT Backend Audit Report

Date: 2026-07-10

## A. Executive Summary

The codebase is a reasonably structured modular Express + Prisma backend with clear feature folders, typed DTO validation, a transactional outbox, and good test coverage density around the main modules. `npm run typecheck` passed during this audit.

It is not yet fully production-ready. I found several concrete issues that affect security, authorization scope, concurrency correctness, operational safety, and documentation trustworthiness. The most important confirmed defects are:

1. CORS allowlisting is effectively disabled while credentials are enabled.
2. Proxy trust is hardcoded, which can let clients spoof source IPs in the wrong deployment topology.
3. `/users?groupBy=region` bypasses the scoped visibility rules applied to normal user listing.
4. Assessment submission is vulnerable to concurrent double-submit side effects.
5. File uploads are buffered fully in memory and validated only by extension/MIME metadata.

## B. Architecture Snapshot

- Entry points: [src/server.ts](/Users/ennovatelab27/Desktop/projects/qeola/pmeat-api/src/server.ts), [src/app.ts](/Users/ennovatelab27/Desktop/projects/qeola/pmeat-api/src/app.ts)
- Core layers:
  - HTTP/routes/controllers in `src/modules/*/*.routes.ts` and `*.controller.ts`
  - Business logic in `*.service.ts`
  - Persistence in `*.repository.ts`
  - Shared infra in `src/common`, `src/jobs`, `src/workers`, `src/database`, `src/redis`
- Data layer: Prisma with modular model files under `prisma/models`
- Async side effects: transactional outbox plus BullMQ/Redis workers

Assessment: the project follows a layered modular-monolith style consistently enough to scale within one team, but there are a few places where policy, transport, and persistence rules diverge in ways that create security and correctness gaps.

## C. Findings Table

### 1. CORS allowlist is disabled while credentialed cross-origin requests are enabled

**Issue:** `cors({ origin: true, credentials: true })` is active and the allowlist from `appConfig.allowedOrigins` is commented out, so any requesting origin is reflected as allowed for credentialed requests.
**File:** `src/app.ts` — **Line(s):** 47-53
**Why it matters:** This weakens browser-origin protections and can expose authenticated endpoints to unintended frontends. Because `credentials: true` is enabled, this is especially risky if tokens or cookies are ever sent cross-origin from trusted browsers.
**Fix (place this directly below the issue):** Replace `origin: true` with an explicit allowlist callback using `appConfig.allowedOrigins`, and reject unknown origins except for non-browser requests with no `Origin` header.

```ts
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (appConfig.allowedOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-Id', 'Idempotency-Key'],
  }),
);
```

### 2. Proxy trust is hardcoded instead of deployment-controlled

**Issue:** The app always executes `app.set('trust proxy', 1)`.
**File:** `src/app.ts` — **Line(s):** 42-45
**Why it matters:** If the service is ever exposed directly or deployed behind a topology other than exactly one trusted proxy, Express can trust spoofed `X-Forwarded-*` headers. That affects rate limiting, audit trails, and IP-based abuse controls.
**Fix (place this directly below the issue):** Make proxy trust explicit in configuration and default it to `false`. Only enable it in environments where the ingress path is known.

```ts
// config.ts
TRUST_PROXY: z.union([z.literal('false'), z.literal('true'), z.string()]).default('false')

// app config
trustProxy: env.TRUST_PROXY === 'false' ? false : env.TRUST_PROXY === 'true' ? true : env.TRUST_PROXY,

// app.ts
app.set('trust proxy', appConfig.trustProxy);
```

### 3. Region grouping bypasses scoped user visibility rules

**Issue:** `UserService.getUsers()` applies scoped filtering to the normal listing path, but the `groupBy === 'region'` branch delegates directly to `UserRepository.groupByRegion(scopedParams)` without passing `scopedUserWhere(scope)`. `UserPolicy.scopeUserQuery()` is currently a no-op, so grouping can count users outside the caller's allowed scope.
**File:** `src/modules/users/user.service.ts` — **Line(s):** 539-547  
**File:** `src/modules/users/user.policy.ts` — **Line(s):** 74-77  
**File:** `src/modules/users/user.repository.ts` — **Line(s):** 514-520
**Why it matters:** This is a confirmed authorization leak. A supervisor or PM can receive aggregated counts for users they should not be able to see, which exposes organizational distribution information even when row-level reads are blocked.
**Fix (place this directly below the issue):** Pass an explicit scoped `where` clause into `groupByRegion`, and merge it with the query builder output in the repository.

```ts
// user.service.ts
if (params.groupBy === 'region') {
  return UserRepository.groupByRegion(scopedParams, scopedUserWhere(scope)) as Promise<
    T extends { groupBy: 'region' } ? UserRegionGroupResult : UserListResult
  >;
}

// user.repository.ts
async groupByRegion(params: Record<string, unknown>, scopedWhere: Prisma.UserWhereInput = {}) {
  const { query, where } = buildUserQuery(groupedQueryParams(params));
  const groups = await prisma.user.groupBy({
    by: ['regionId'],
    where: { AND: [where, scopedWhere] },
    _count: { _all: true },
  });
  // existing post-processing
}
```

### 4. Assessment submission is not concurrency-safe and can emit duplicate side effects

**Issue:** `submitAttempt()` checks `attempt.status !== 'IN_PROGRESS'` before submission, but `submitAttemptAndMarkOwnership()` updates by `id` only, not by `(id, status='IN_PROGRESS')`. Two concurrent requests can both pass the service-layer precheck, both mark the attempt submitted, and both emit email/outbox side effects.
**File:** `src/modules/assessment-attempts/assessment-attempt.service.ts` — **Line(s):** 1282-1362  
**File:** `src/modules/assessment-attempts/assessment-attempt.repository.ts` — **Line(s):** 333-366
**Why it matters:** This can send duplicate submission emails, duplicate supervisor notifications, and produce inconsistent audit history. It is a real correctness bug under normal retry or double-click conditions.
**Fix (place this directly below the issue):** Make the submission update conditional at the database layer and fail fast if the row was already submitted by a competing request.

```ts
// repository
const updated = await tx.assessmentAttempt.updateMany({
  where: { id: attemptId, status: 'IN_PROGRESS' },
  data: { status: 'SUBMITTED', submittedAt, ...score },
});

if (updated.count !== 1) {
  throw ConflictError('Assessment attempt already submitted.');
}

const attempt = await tx.assessmentAttempt.findUniqueOrThrow({
  where: { id: attemptId },
  select: { id: true, participantId: true, feedbackRequestId: true },
});
```

Also consider putting the outward side effects behind an idempotent outbox event keyed by `attemptId + SUBMITTED`.

### 5. File upload path is vulnerable to memory-pressure abuse and trusts client-declared file types

**Issue:** Uploads use `multer.memoryStorage()`, which buffers each file in RAM, and validation relies on `file.mimetype` plus filename extension. There is no content sniffing, malware scanning, or streaming path.
**File:** `src/modules/files/file.routes.ts` — **Line(s):** 10-16, 57-62  
**File:** `src/modules/files/file.service.ts` — **Line(s):** 80-119
**Why it matters:** A few concurrent large uploads can exhaust process memory. MIME type and extension checks are client-controlled metadata, so disguised files can pass validation and be stored as trusted assets.
**Fix (place this directly below the issue):** Move to streamed uploads and inspect file signatures server-side before persistence. At minimum:

- Replace `memoryStorage()` with a streaming or temporary-file strategy.
- Verify file signatures using a library such as `file-type` against the first bytes of the payload.
- Enforce per-category byte caps before buffering whole files.
- Add asynchronous malware scanning for document categories before making files available.

If keeping Multer temporarily:

```ts
const upload = multer({
  storage: multer.diskStorage({ /* temp dir */ }),
  limits: { fileSize: storageConfig.maxFileSizeBytes, files: storageConfig.maxFilesPerRequest },
});
```

Then inspect the actual bytes before calling the storage provider.

### 6. Invite-acceptance password setup is not rate-limited

**Issue:** Most sensitive auth endpoints use `authRateLimiter`, but `/auth/accept-invite` does not.
**File:** `src/modules/auth/auth.routes.ts` — **Line(s):** 67-77
**Why it matters:** This endpoint performs account activation and password hashing. Leaving it unthrottled increases abuse surface for token guessing, credential stuffing against leaked invite URLs, and resource exhaustion through repeated expensive password-hash work.
**Fix (place this directly below the issue):** Apply the same auth rate limiter to `/accept-invite`, and consider a tighter invite-specific limit keyed by token hash + IP.

```ts
authRoutes.post(
  '/accept-invite',
  authRateLimiter,
  validateRequest({ body: acceptInviteSchema }),
  AuthController.acceptInvite,
);
```

### 7. Documentation and deployment artifacts are materially inconsistent with the codebase

**Issue:** The README documents unsupported email providers (`smtp`, `resend`, `brevo`) while `config.ts` only allows `mailtrap`, `zepto`, `mock`, and `gmail`. The README also points to documentation files that are not present, and the Docker documentation explicitly states production build details are still “TODO” while the only container build artifact is a `Dockerfile.bak`.
**File:** `README.md` — **Line(s):** 151-163, 219-223  
**File:** `src/config.ts` — **Line(s):** 31-43  
**File:** `docs/deployment/docker.mdx` — **Line(s):** 8-13  
**File:** `Dockerfile.bak` — **Line(s):** 1-48
**Why it matters:** This creates false operational confidence. Teams relying on the docs can configure unsupported providers, chase missing runbooks, or assume container deployment is first-class when it is not committed as an actual supported artifact.
**Fix (place this directly below the issue):** Align docs to runtime truth immediately:

- Update README provider docs to `mailtrap | zepto | gmail | mock`.
- Remove or replace references to nonexistent docs files.
- Rename `Dockerfile.bak` to `Dockerfile` only after validating the image path in CI.
- Replace “TODO: Verify” deployment docs with tested instructions or explicitly mark container deployment unsupported.

### 8. AI integration relies on unsafe casts that bypass SDK type guarantees

**Issue:** Both AI modules cast `generateText` and `Output.object` through `unknown` to custom function shapes.
**File:** `src/modules/assessment-attempts/assessment-attempt.ai.ts` — **Line(s):** 69-72  
**File:** `src/modules/reports/report.ai.ts` — **Line(s):** 49-52
**Why it matters:** This suppresses compile-time safety around one of the most failure-prone integration points in the codebase. SDK contract changes can silently break runtime behavior while TypeScript continues to pass.
**Fix (place this directly below the issue):** Wrap the AI SDK in a small typed adapter instead of force-casting the third-party API at each call site.

```ts
type StructuredResult<T> = Promise<{ output: T }>;

async function generateStructured<T>(options: {
  model: unknown;
  system: string;
  schema: z.ZodType<T>;
  prompt: string;
  temperature?: number;
}): StructuredResult<T> {
  const result = await generateText({
    model: options.model as never,
    system: options.system,
    output: Output.object({ schema: options.schema }),
    prompt: options.prompt,
    temperature: options.temperature,
  });
  return { output: options.schema.parse(result.output) };
}
```

Then replace the duplicated casts with calls to `generateStructured(...)`.

## D. Security Review

Overall security posture is mixed:

- Good: environment validation is strict, refresh tokens are stored hashed, sensitive user state is checked on access-token auth, and RBAC is consistently attached to routes.
- Weak: browser-origin policy is misconfigured, proxy trust is overly implicit, invite acceptance is missing throttling, and uploads trust client metadata too much.

## E. Database and Domain Review

Strengths:

- Prisma schema uses meaningful relational constraints and composite uniqueness for major business entities.
- Attempts, participants, and feedback requests are modeled with useful uniqueness boundaries.
- Refresh tokens are hashed before persistence.

Main concern:

- The schema has the right uniqueness guard for attempts, but the service/repository boundary still permits duplicate submission side effects because the final state transition is not enforced atomically on `status`.

## F. AI Slop / Low-Quality Code Signals

Confirmed low-trust signals:

**Issue:** The documentation layer contains explicit “TODO: Verify with backend team” placeholders in production-facing docs.
**File:** `docs/deployment/docker.mdx` — **Line(s):** 12-13
**Why it matters:** This is incomplete implementation at the documentation layer and lowers confidence in deployment readiness.
**Fix (place this directly below the issue):** Replace placeholders with validated instructions or remove the section until it is verified.

**Issue:** The AI modules use repeated `as unknown as` casts to coerce external SDK types instead of isolating that risk in one adapter.
**File:** `src/modules/assessment-attempts/assessment-attempt.ai.ts` — **Line(s):** 69-72  
**File:** `src/modules/reports/report.ai.ts` — **Line(s):** 49-52
**Why it matters:** This is a maintainability concern and a common generated-code smell because it suppresses the exact type contracts that should protect these integrations.
**Fix (place this directly below the issue):** Introduce a single typed AI adapter and remove the repeated casts from module code.

## G. Production Readiness

Current state: partially ready for an internal environment, not fully ready for a hardened production rollout.

What is in good shape:

- Typed configuration and startup validation
- Clear module layout
- Transactional outbox pattern
- Distinct worker process support
- Automated tests and passing typecheck

What blocks stronger production confidence:

- CORS and proxy trust need deployment-safe defaults.
- Authorization scoping needs to be fixed for aggregated user reads.
- Submission idempotency/concurrency needs a database-backed guard.
- Upload handling needs a safer transport and validation path.
- Deployment docs and artifacts need to reflect what is actually supported.

## H. Prioritized Remediation Plan

### Immediate

1. Fix CORS allowlisting and make `trust proxy` environment-driven.
2. Patch the user `groupBy=region` authorization leak.
3. Make attempt submission conditional on `status = IN_PROGRESS` in the transaction.
4. Rate-limit `/auth/accept-invite`.

### Near-Term

1. Replace in-memory upload buffering with streamed or temp-file processing.
2. Add magic-byte file signature validation and malware scanning workflow.
3. Consolidate AI SDK usage behind a typed adapter.

### Before External Production Rollout

1. Reconcile README, deployment docs, and actual runtime config.
2. Promote a validated `Dockerfile` and CI build path, or explicitly de-scope container deployment.
3. Add concurrency tests for double-submit and authorization tests for grouped user reads.

## I. Verification Performed

- Reviewed application entry points, config, shared middleware, auth, user, assessment cycle, assessment attempt, file upload, outbox, worker, schema, and deployment docs.
- Ran `npm run typecheck` successfully.

## J. Final Verdict

The backend has a solid foundation and is clearly beyond scaffold quality, but it still has several confirmed gaps that prevent me from calling it fully secure or production-ready today. The highest-risk items are fixable without an architectural rewrite, and the codebase should improve quickly once the scope leak, submission race, and HTTP boundary hardening are addressed.
