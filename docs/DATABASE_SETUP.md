# Neon PostgreSQL 18 • Phase 4 local setup

The two authorized development and disposable branches now have eight migrations through 202612270001_directory. See [deployment notes](DEPLOYMENT_GUIDE.md) before applying changes. See PHASE_4_REPORT.md for branch identities. The root dev branch is separate. Use dedicated empty targets with synthetic records only. A Neon project name does not uniquely identify an endpoint. Confirm endpoint, project, branch, region, database and role in the authorized Neon console before writing the local confirmation. Do not use production, a shared database or a clone containing company data.

## Target preparation

1. In orbis-development, identify a dedicated development branch and a separate disposable test branch. Guard defaults require branch labels orbis-development and orbis-disposable-test. If actual authorized names differ, reconcile the guard with the owner before proceeding. Do not relabel a different branch locally. The guard compares operator-pinned hosts and labels, it cannot independently query Neon control-plane metadata.
2. Use a separate schema-owning role on each target with permission to create tables, indexes, functions and policies. Have the database administrator provision orbis_runtime as a dedicated LOGIN through SQL with a securely managed password, NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS, no inherited memberships or ownership. Grant database CONNECT and schema USAGE only. Ensure no CREATE on database or public (including via PUBLIC), no additional writable schemas and no elevated Neon console defaults. Prefer a restricted search path and role-level statement and lock timeouts. Do not reuse the migration account for API traffic.
3. Use [Neon secure connections](https://neon.com/docs/connect/connect-securely). Runtime requires pooled ep-…-pooler hostname and direct privileged CLI requires the same endpoint without -pooler. Both must use sslmode=verify-full as the only query parameter, percent-encoded credentials, default port 5432 and database path. Never disable certificate checks. The URL is the single TLS configuration source per [node-postgres](https://node-postgres.com/features/ssl). Both pooled and direct TLS connections succeeded during Phase 4.

## Local inputs

Edit only D:\orbis\backend\.env. Do not print this file. The [template](../backend/.env.example) contains no credentials. Fresh checkouts can run node scripts/local-env.mjs from backend. Current workspace already generated SESSION_SECRET and SEED_PASSWORD. Protect files with local access controls. Deployment should inject only required runtime variables, never the privileged connection or seed password.

|Variable|Value|
|---|---|
|NODE_ENV, HOST, PORT|development, 127.0.0.1, 8000|
|FRONTEND_ORIGIN, LOG_LEVEL|http://localhost:5173, info. Production requires HTTPS. Other levels warn/error/silent|
|SESSION_SECRET|Random 32 bytes as 64 hex characters. Rotation invalidates all existing cookies|
|SEED_PASSWORD|Generated synthetic-only password, minimum 24 characters. Existing user hash is preserved on reseed|
|NEON_PROJECT|orbis-development|
|NEON_BRANCH, TEST_NEON_BRANCH|orbis-development, orbis-disposable-test respectively|
|NEON_HOST, TEST_NEON_HOST|Each direct hostname only. Must be distinct|
|NEON_DATABASE, TEST_NEON_DATABASE|Actual dedicated database name on each branch|
|MIGRATION_ROLE, TEST_MIGRATION_ROLE|Actual authorized non-runtime owner on each branch|
|DATABASE_URL, TEST_DATABASE_URL|Each pooled runtime URL for orbis_runtime|
|DIRECT_URL, TEST_DIRECT_URL|Each unpooled migration URL for its corresponding migration role|
|CONFIRM_TARGET, TEST_CONFIRM_TARGET|For each verified target concatenate direct hostname/branch/database/migration-role with literal slashes and no spaces. No password|
|SHADOW_DATABASE_URL|Leave empty. Deploy and schema diff use no shadow. Future migrate dev needs its own separately approved disposable target|
|NEON_REGION|Region of disposable benchmark branch as shown in console|

## Guarded workflow

From backend, use npm.cmd run generate and npm.cmd run build first. Review the [migration chain](../backend/prisma/migrations). Use these commands only after confirming authorization.

1. npm.cmd run test:db checks separate test target, deploys and checks status and diff, then runs the isolated suite including two seed passes, real runtime RLS and FK tests. Requires TEST_* and development NEON_HOST for comparison. Reproduce on a second empty disposable branch by explicitly repinning test metadata. Never reset a shared target.
2. npm.cmd run migrate checks development target, runs Prisma migrate deploy, status and live schema diff. npm.cmd run status repeats checks without deploying. Prisma diff is supplementary. Verify custom SQL, RLS, triggers and privileges with runtime tests because ORM diff cannot establish them.
3. npm.cmd run seed uses a privileged, transaction-locked synthetic fixture script. It preserves existing hashes and inserts synthetic snapshot descriptors with inline source bytes reproducible from seed.ts, no files in object storage and no reconciliation outputs. Use only on the vetted empty development environment after successful deployment.
4. npm.cmd run start, then check /health, /ready and /docs. npm.cmd run bench -- --neon uses only the approved seeded test target. Keep benchmark runs separate from rate tests.
5. Commands stop on missing authorization, unexpected table history, unsafe runtime role, deployment failure or diff. CLI subprocess output is suppressed to protect URLs. Inspect the failed stage and restricted Neon migration history locally, never paste secrets. A failed migration requires operator review, no automatic destructive recovery.

Pool max five, 2.5 s connect timeout, 15 s idle, 5 s client query timeout, 6 s Prisma transaction timeout. Only readiness retries a failed query once. HTTP readiness has a three-second deadline. Deployments must configure database-side cancellation and role limits separately. No financial mutations retried. See [PostgreSQL RLS](https://www.postgresql.org/docs/18/ddl-rowsecurity.html) and [Prisma connection pools](https://www.prisma.io/docs/orm/prisma-client/setup-and-configuration/databases-connections/connection-pool).
