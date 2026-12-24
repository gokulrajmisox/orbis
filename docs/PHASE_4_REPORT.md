# ORBIS Phase 4 • implementation review

**Phase 4 development acceptance passed.** Verified on 23 December 2026, feature/backend-integration at baseline 84262ab plus uncommitted changes, Windows, Node 24.19.0, npm 11.17.0 and TypeScript 7.0.2. No production writes, deployment, commits, pushes or frontend source edits. The ten Phase 3 documents remain intact. Root .gitignore, package.json, package-lock.json and neon.ts already contained the developer?s Neon setup.

## Changes

New isolated [backend](../backend/README.md) with package/lock, TypeScript and Vitest config, ignored environment and generated files, Prisma config, [schema](../backend/prisma/schema.prisma), [initial SQL](../backend/prisma/migrations/202612230001_foundation/migration.sql), synthetic seed, guarded CLI, benchmark, Fastify factory, server, environment, database and Swagger plugins, authentication service, money utilities, unit and integration tests. Additional [database](DATABASE_SETUP.md) and [auth](AUTHENTICATION_GUIDE.md) guides. All new source and docs untracked pending approval. No frontend dependency changes.

Exact installed runtime dependencies: fastify 5.12.10, @fastify/cookie 11.1.6, cors 11.4.3, helmet 13.2.1, rate-limit 10.3.0, swagger 9.10.0 (all Fastify plugins scoped), @prisma/client and @prisma/adapter-pg 7.10.1, pg 8.23.1, argon2 0.45.3, dotenv 18.0.10 and pino 10.4.0. Ajv 8.20.0 via Fastify. Dev: prisma 7.10.1, swagger-ui-dist 5.36.0, typescript 7.0.2, vitest 4.1.12, tsx 4.23.16, prettier 3.10.3, @types/node 24.19.5 and @types/pg 8.23.1. Phase 3 compatibility references remain applicable except the UI plugin was replaced. Initial audit found eight advisories. Removed affected static plugin chain, pinned Prisma tooling transitives effect 3.22.6 and mysql2 3.27.0 within majors. Subsequent npm audit reported zero. No forced peers. The pinned CLI passed both deployments.

21 planned tables, all present in generated migration: users, workspaces, memberships, sessions, user_preferences, vendors, bank_accounts, imports, import_errors, invoices, invoice_items, transactions, matching_rules, reconciliation_runs, reconciliation_results, payment_allocations, exceptions, exception_notes, exception_reviews, notifications, audit_logs. Prisma generated 50 foreign keys. Custom SQL adds checks, triggers, partial uniqueness and forced RLS. Immutable sources, unique parties per analytical run, one active run per workspace and one exact allocation per matched pair are designed for v1. No cross-run aggregate settlement guarantee. Historical snapshots are alternatives. Future split and grouped allocation requires transactional sum controls. Full publication conservation, evidence verification and case generation remain engine obligations.

Implemented GET /health, GET /ready, POST /api/v1/auth/login, POST /api/v1/auth/logout, GET /api/v1/me, GET /api/v1/workspaces, GET and PATCH /api/v1/me/preferences. No fake financial routes. Local password login supersedes proposed OIDC. Active workspace selected on login. Roles share personal access, future privileged operations not implemented. No public registration.

## Evidence and two review passes

1. Structure, compatibility and regression: isolated install succeeded. Prisma format, validate, generate and from-empty SQL generation passed. Reviewed SQL definitions, relationships, policies and locking assumptions statically. TypeScript builds with original major. Restricted Vitest discovery to source files after detecting duplicated compiled tests. Verified Swagger lists eight operations and serves local assets. Original npm run build passed before and after. Final root npm run lint exited 0 with 22 warnings, no errors. No browser visual regression test performed.
2. Security and correctness: checked role guard, scoped transaction context, session expiry and revocation paths, redacted errors, secret handling, monetary precision and audit permissions. Restricted definer search paths and session insert checks. Local .env ignored, generated secret values absent from Git-visible backend files. Native Argon2 hashing runs. Local tests exercise origin rejection, rate limits, cookie flags, role map, log redaction, malformed inputs, exact bigints, connection failure and shutdown. Connected verification follows below.

### Connected acceptance evidence

The Neon CLI confirmed org-royal-mouse-39941751, project misty-shadow-21260752 (orbis-development), aws-eu-west-2. Default production differs from the root .env.local selection dev (br-still-wildflower-bjfipxv2). Neon refused children of expiring dev, so both new branches were created with --schema-only against the default parent. No production data rows were copied. Before setup both neondb public schemas had zero tables, views, materialized views or foreign tables. Each new endpoint provided its own unpooled migration URL, mapped to DIRECT_URL or TEST_DIRECT_URL. Pooled runtime logins are branch-specific. Root credentials were not repurposed. Both environment files are Git-ignored. Local session and seed secrets were preserved.

|Target|Branch ID|Deployment evidence|
|---|---|---|
|orbis-disposable-test|br-cool-art-bjju5acg|Guarded deploy, status, empty Prisma diff, seed twice and 10 integration tests passed|
|orbis-development|br-delicate-poetry-bj09extr|Guarded deploy, status, empty Prisma diff, seed twice and live HTTP session checks passed|

The project runs PostgreSQL 18.7. Updated both hard version checks from 17 to 18, retaining the existing identity, role and branch safety checks. Direct migration role neondb_owner and pooled orbis_runtime are distinct. Runtime has no inherited memberships, database/schema creation, superuser or RLS bypass. Configured 10 s statement and 4 s lock limits. No further Neon service enabled. Each database has one finished migration, 21 application tables, 50 foreign keys, 100 application indexes including PK/unique, 42 policies and 16 non-internal triggers. Catalog inspection found zero tables missing a primary key, CHECK or forced RLS and zero unvalidated constraints. Catalog verification does not exercise every future financial rule.

After two seed passes per database: 2 workspaces, 2 users, 2 memberships, 2 vendors, 2 bank accounts, 4 imports, 2 invoices, 2 transactions and 0 reconciliation results. All synthetic. Real restricted pooling verified with a one-connection test pool: own scoped vendor visible, absent context returns zero, foreign write rejected with 42501 and mismatched membership FK rejected with 23503. Persisted login, denial, preference and logout audit events observed. Runtime audit update denied.

**Tests: 38 passed, 0 failed, 0 skipped** across separate runs (28 offline, 10 disposable Neon). Prisma generation and backend and frontend builds passed. Root lint passed with 22 warnings. Offline unavailable-DB test also verified 503 readiness and disabled production docs. Live development HTTP returned 200 for /health, /ready, /docs after redirect and the existing ORBIS Vite server on localhost:5173. A duplicate Vite start exited because the port was already occupied by the working frontend. Login, /me, /workspaces and preference reads/writes returned 200. Logout returned 204, replay returned 401. Re-login confirmed the saved change, then the original preference was restored and the session revoked.

## Recorded performance

Windows Intel Core i5-11300H, Node 24.19.0, logs silent, Fastify injection without socket, Neon or external I/O. One startup from service construction including dummy Argon2 hash through app.ready: 1081.21 ms, excluding module load and database startup. One warm-up then nearest-rank request latencies. Initial shared-IP trial was throttled (90 errors in second batch). Corrected workload uses distinct client addresses per scenario while retaining rate limits.

|GET /health|Requests|Concurrency|p50 ms|p95 ms|p99 ms|Errors|
|---|---:|---:|---:|---:|---:|---:|
|Sequential|100|1|0.626|1.325|1.734|0|
|Concurrent|100|10|3.039|10.159|10.200|0|

### Connected benchmark

Disposable branch in London, Fastify injection, local Windows client, same processor and runtime. Initialization through app.ready 788.98 ms. First fresh runtime pool connection plus permission/readiness query 2345.99 ms (one sample). The direct guard contacted the branch first, so this measures fresh client setup, not a suspended Neon compute wake-up. One authenticated session shared across five concurrent readers. Separate synthetic client addresses per workload prevent rate-limit contamination. Nearest-rank milliseconds, 100 samples each.

|Route|Concurrency|p50|p95|p99|Failures|
|---|---:|---:|---:|---:|---:|
|/health|1|0.313|1.018|1.345|0|
|/health|10|2.349|3.478|3.486|0|
|/ready|1|205.35|348.42|521.73|0|
|/api/v1/me|5|2231.77|3400.52|3593.58|0|

Authenticated latency is high. Profile repeated database round trips and session row locking before increasing concurrency. These are single-run observations, no reconciliation measurements or production SLA claim.

## Reproduction and remaining gates

From backend: npm.cmd ci, npm.cmd run generate, npm.cmd run build, npm.cmd test. After checking [targets](DATABASE_SETUP.md), npm.cmd run test:db runs the ten integration cases. npm.cmd run status checks development. npm.cmd run bench -- --neon measures the disposable branch. npm.cmd start binds the backend. From root use npm.cmd run build, npm.cmd run lint and npm.cmd run dev if the frontend is not already running. Never run a migration against the root linked branch. The offline-only Vitest invocation without the guard intentionally skips Neon tests.

Phase 5 requires separate approval. Confirm CSV templates, vendor/account provisioning, coverage semantics, limits, retention and financial policies. No ingestion, reconciliation, AI or frontend authentication integration was started.
