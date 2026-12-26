# ORBIS deployment guide

## Release boundary

No production environment or paid service is provisioned. Use a single persistent Linux host with an HTTPS reverse proxy and one long-running Node 24 process. Keep Fastify on 127.0.0.1. The disposable database endpoint is in eu-west-2. Evaluate a host in London if the authorized production Neon endpoint is there and data residency permits it. Benchmark from the candidate host before choosing it. The development workstation's network is a separate environment.

## Build and package

1. From a reviewed revision run `npm ci` and `npm run build`. Publish only dist as a versioned static release. No Vite secret or separate browser API origin is required.
2. From the root run `docker build -t orbis-api:<revision> backend` on a trusted builder. The allowlist excludes .env, fixtures, test scripts, local binaries and migration credentials. The runtime image includes production dependencies and compiled src without source maps. Scan the image, record its digest and start as the unprivileged node user. Without Docker, build with Node 24, install backend dependencies, generate Prisma and compile with `npx --no-install tsc --sourceMap false` in backend. Package dist/src, package manifests and production dependencies only.
3. Supply values from deploy/runtime.env.example through a secret manager. Generate a fresh 32-byte random hex SESSION_SECRET. Use only the restricted orbis_runtime pooled URL with sslmode=verify-full. Use a single exact HTTPS FRONTEND_ORIGIN without trailing slash. Never include migration URLs, fixture credentials or a developer .env. Changing the session secret invalidates existing sessions.
4. For Linux Docker use host networking with the backend loopback bind and a host-level proxy. Do not publish the port. Allow external traffic only to the HTTPS proxy and its certificate challenge port. Run one instance with automatic restart and a stop grace period long enough to drain the largest measured import. Caddy must overwrite forwarded client addresses. The production server trusts only the immediate IPv4 loopback proxy.
5. Configure ORBIS_DOMAIN with the public hostname and point /srv/orbis/current to the static release. Validate deploy/Caddyfile with Caddy before activating it. Verify DNS, certificate renewal, origin and SPA fallback on direct /app links. Keep access logs free of query strings and bodies. The proxy limits multipart requests and the API independently limits files to 10 MiB and 10,000 rows.
6. Run the smoke checks below with synthetic data only. Require explicit release authorization before switching client traffic.

## Database release

The existing migration command accepts only pinned development identities. Never substitute production credentials or change its allowlist for a release. On development, verify project, endpoint, branch, role, database and applied checksums with the approved operator configuration. Use `npm run status` in backend, review pending migration SQL and test on disposable first. Only then use `npm run migrate` on authorized development and repeat status, drift and readiness checks.

Production requires a separately approved operator runbook with independent branch verification, a direct migration role and a recoverable pre-change backup. Rehearse all eight immutable migrations in order on an isolated clone. Verify PostgreSQL 18, pre-existing restricted runtime role, forced RLS, audit immutability, migration checksums, privileges and schema diff. Use the approved release runner with Prisma migrate deploy against the verified direct target during a write freeze. No production runner is enabled by the development scripts. Never use seed, reset, db push or a disposable test harness on production.

## Administrator onboarding

Account creation belongs to a trusted identity operator. Public registration is disabled. Confirm the named user's identity, workspace UUID and role with the workspace owner through a separate channel. Use a unique password generated in a password manager and shared through an approved one-time secure channel. Hash it inside a trusted operator process using argon2id and the options exported by backend/src/modules/auth/service.ts. Never put a password in a shell argument, SQL script, log or ticket.

For a new account use a parameterized transaction from the approved provisioning process. Bind the normalized email, display name, encoded Argon2id hash, verified workspace UUID, approved role and existing operator membership UUID in that order. Verify the operator is an active administrator of this workspace first. Require exactly one audit insertion before commit.

~~~sql
WITH person AS (
  INSERT INTO users(email,display_name,password_hash) VALUES(lower(trim($1)),trim($2),$3) RETURNING id
), grant_row AS (
  INSERT INTO memberships(workspace_id,user_id,role)
  SELECT $4,id,$5 FROM person RETURNING id,workspace_id
)
INSERT INTO audit_logs(workspace_id,actor,action,target_type,target_id,metadata,outcome)
SELECT workspace_id,$6,'account_provisioned','membership',id,jsonb_build_object('role',$5::text),'success'
FROM grant_row;
~~~

Existing accounts need only an authorized membership, never an overwritten password. Use analyst for daily finance operations or admin for directory administration. Viewer and reviewer access is restricted by the current database policies. Bootstrap of the very first administrator needs an independently approved database operator and recorded authorization. Test sign-in, permitted workspaces and sign-out with the user. No self-service password reset is exposed. For recovery, verify identity again, replace the hash through the operator process, revoke all sessions and append an audit record. Revoke membership and sessions promptly on departure.

## Operations, backups and rollback

- Probe GET /health for liveness and /ready for database readiness. Remove an unready instance from service and investigate connection errors before restarting. Never print connection strings. Capture route templates, request ID, response status, duration and worker failure events. Alert on repeated readiness failure, 5xx, slow read percentiles, failed jobs, login bursts and pool pressure.
- SIGTERM and SIGINT close Fastify, drain active jobs and close database clients. A confirmed import is atomic. On interruption inspect history first. A ready draft may need explicit confirmation again. Reopen a queued reconciliation or a running one after the 120-second lease expires to resume it with a valid session. Avoid overlapping workers. Do not blindly repeat writes.
- Agree recovery objectives and retention with Flowgrid. Enable protected database backups and point-in-time recovery before live data. Limit access to snapshots, drafts and exported reports. Restore to an isolated target and compare invoice counts, debit and credit totals, allocations, result links and audit history before an approved cutover. Never test recovery against client data in development.
- Keep previous image and frontend release together. Drain writes, switch the static symlink and restart the previous compatible API, then verify readiness and a read-only workflow. If a schema rollback is required, keep writes frozen, preserve post-backup entries and use a reviewed forward correction or reconciled restore. Never drop financial history.
- Smoke test health, readiness, secure cookie attributes, login, sign-out, authorization, uploads, reporting, restart and rollback on an approved staging host. The local dry run uses compiled code with the disposable database via `node dist/scripts/deployment-check.js` from backend after the normal build. It does not exercise container networking, public TLS or DNS.
