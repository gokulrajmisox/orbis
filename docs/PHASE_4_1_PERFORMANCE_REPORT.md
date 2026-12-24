# ORBIS Phase 4.1 performance report

24 December 2026 · Flowgrid · feature/backend-integration · disposable Neon only

## Day 1 follow-up under the seven-day MVP scope

The first optimization left an expensive burst when multiple requests crossed the one-minute activity threshold together. In three controlled trials, each with five simultaneous injected GET /me requests, the previous fallback made seven driver calls per request and had up to four sampled lock waiters. The revised fallback made two calls per request with zero observed waiters. Each trial used the same five-connection pool and a freshly aged synthetic session. The observer samples can miss short waits.

| Trial | Previous p50 / p95 ms | Final p50 / p95 ms | Previous / final req/s |
|---|---:|---:|---:|
| 1 | 2011 / 2769 | 400 / 404 | 1.81 / 12.38 |
| 2 | 2120 / 2891 | 478 / 493 | 1.73 / 10.14 |
| 3 | 2135 / 2886 | 494 / 511 | 1.73 / 9.78 |

All 30 refresh requests succeeded. At n=5 the nearest-rank p95 is the slowest observation. One trial exceeded 500 ms. [Before](performance/refresh-before.json) and [after](performance/refresh-after.json) include the network controls.

Ordinary reads retain a shared lock. When activity is due, the next statement repeats the identity lookup and sets local RLS context again. It takes an exclusive row lock, checks expiry and revocation after locking, and updates only if the current role can read and the timestamp is still due. It requires a recent timestamp or confirmation from UPDATE RETURNING. This keeps network waits outside the exclusive lock and avoids upgrading an existing shared lock. Denials and unconfirmed activity retain the previous revalidation and audit path. No new permission, cache or migration. The previous measurements and implementation discussion below describe the first optimization.

### Final workload verification

[Final matrix](performance/phase41-final.json) recorded 1151 successful endpoint responses, zero unexpected errors and zero 429s. Same workload order, test branch and five-connection pool. The two most direct indicators of the change were the controlled refresh trials and the shared workspace tail. General network timing varied between runs.

| Workload | n | First optimization p95 / p99 ms | Final p95 / p99 ms | Final req/s |
|---|---:|---:|---:|---:|
| Loopback HTTP /me, shared 5 | 100 | 317 / 354 | 338 / 349 | 19.48 |
| Workspaces, shared 5 | 100 | 308 / 3144 | 330 / 485 | 19.92 |
| Workspaces, separate 5 | 100 | 386 / 1702 | 339 / 509 | 15.80 |
| Preferences, shared 5 | 100 | 359 / 364 | 321 / 333 | 18.62 |
| Preferences, separate 5 | 100 | 375 / 378 | 329 / 330 | 15.64 |
| Readiness | 100 | 324 / 335 | 325 / 327 | 4.19 |
| Health, 10 | 100 | 4.13 / 4.14 | 3.31 / 3.32 | 5767.58 |

Injection unless marked HTTP. Shared /me at five concurrent requests had three 35-request p95s of 1462, 316 and 232 ms. Reacquisition after idle time remains expensive. Separate sessions measured 233, 271 and 250 ms. Twenty-way bursts measured 799–823 ms. Readiness remains above target. The final four PATCH requests measured 2899 ms p95. Login and logout measured 1572 and 1791 ms p95 over seven each. Leave writes unchanged for Day 1. Retest near the database before deployment, including cold connections and mutation tails. No client-facing availability guarantee follows from these synthetic measurements.

Reproduce the follow-up from backend with new labels using the existing guard. The targeted harness ages only its own synthetic session by two minutes before each trial. For an equivalent previous fallback, use a separate scratch copy as in the reproduction section, starting with the unmodified current service and replacing only `[false, true]` in its refresh loop with `[false]`. That keeps the shared read and sends due activity through the original transaction.

~~~powershell
node_modules/.bin/tsx.cmd scripts/matrix.ts repeat-refresh --refresh
node_modules/.bin/tsx.cmd scripts/matrix.ts repeat-final
~~~

### Day 1 verification and proposed Git checkpoint

44 tests passed (28 unit and 16 PostgreSQL). The additional test checks the refresh statement against missing grants, repeated refreshes using row revision, revocation and pool isolation. The concurrent multi-user test now forces a due refresh. Prisma generation, guarded migration status and schema comparison, backend TypeScript, dependency audit (zero reported vulnerabilities), frontend build and lint passed. Lint retained 22 warnings. Git diff against HEAD showed no changes under src, public or index.html. No browser acceptance test in this backend phase.

Proposed checkpoint on feature/backend-integration at 84262ab is **Backend foundation and measured authenticated read optimizations**. The baseline backend was already untracked. A dry run selected 43 files under backend, this report, docs/performance/phase41* and docs/performance/refresh-*.json. Generated files, local credentials and unrelated root changes are excluded. Nothing staged, committed, pushed or deployed. CSV ingestion has not started.

## First optimization summary

Five concurrent requests sharing one session reached **317 ms p95 over loopback HTTP**, down from 3569 ms (91% lower, 100 requests each). Throughput rose from 1.52 to 19.09 requests/s. Recent authenticated reads now require one exchange instead of six for identity or seven for preferences. The optimized matrix returned **1151 successful endpoint responses out of 1151**, versus 1119 before. All 32 baseline errors were HTTP 500 in bursts of 10 or 20. Neither matrix returned 429. The matrix excludes warm-ups and standalone database probes from those totals.

The 500 ms target is attainable on warm reads here. The first 35-request injected shared batch still hit 1456 ms p95 with acquisition at 1253 ms p95 after idle eviction was possible. The next two were 272 and 240 ms. Twenty-way bursts still exceeded 800 ms. Five simultaneous activity refresh fallbacks drove shared workspaces p99 to 3144 ms despite 308 ms p95. PATCH and logout tails increased in small samples with unchanged call counts. No mutation improvement claimed. Readiness missed 300 ms at 324 ms p95, consistent with a single remote exchange (optimized SELECT 1 p95 365 ms). Health stayed under 10 ms in both matrix groups. Keep the readiness safety checks.

See the [baseline matrix](performance/phase41-before.json), [optimized matrix](performance/phase41-after.json) and [sanitized plan and component samples](performance/phase41-inspect.jsonl). The matrices include per-group CPU milliseconds, RSS deltas, status counts and per-operation timing distributions. The initial session counts were 15 and 25 respectively. The optimized matrix connection took 1636 ms. Its startup probe overlapped the end of the regression suite. No other authenticated benchmark ran during either matrix's measured endpoint groups.

## Reproducing Phase 4

Original Fastify injection measured 789 ms initialization, 2346 ms fresh readiness, health p95 of 1.02 / 3.48 ms (one / ten), readiness p95 of 348 ms and shared-session /me p50/95/99 of 2232/3401/3594 ms. All 400 requests succeeded.

The unchanged bench.ts ran three times on each implementation. Each row covers four groups of 100 requests. Initialization includes service construction and Fastify ready. Fresh combines pool connection with the first readiness check after a separate administrative guard connection. Neither measures compute wake time. One health warm-up, real fixture login, sequential readiness and batches of five shared-session reads. No authenticated warm-up in this harness. The first two baseline processes briefly overlapped. Treat run-to-run differences cautiously.

| Run | Init | Fresh + check | Health p95 (1 / 10) | Ready p95 | /me p50 | /me p95 | /me p99 | Errors |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| [base1](performance/phase41-base1.txt) | 871 | 1485 | 1.49 / 5.43 | 321.77 | 2219.74 | 3378.92 | 3714.49 | 0 |
| [base2](performance/phase41-base2.txt) | 816 | 2253 | 0.91 / 4.61 | 312.60 | 2344.97 | 3480.92 | 3590.87 | 0 |
| [base3](performance/phase41-base3.txt) | 1976 | 1775 | 3.27 / 9.09 | 351.46 | 2355.63 | 3503.27 | 3705.02 | 0 |
| [after1](performance/phase41-after1.txt) | 548 | 1293 | 0.61 / 3.61 | 320.06 | 224.45 | 326.22 | 1803.29 | 0 |
| [after2](performance/phase41-after2.txt) | 535 | 2039 | 0.42 / 2.45 | 291.50 | 215.35 | 324.29 | 1479.17 | 0 |
| [after3](performance/phase41-after3.txt) | 613 | 1585 | 0.60 / 3.09 | 320.29 | 232.49 | 328.12 | 1686.92 | 0 |

## Test environment and method

Windows 10.0.26300, Core i5-11300H, Node 24.19.0, TypeScript 7.0.2, Fastify 5.12.10, pg 8.23.1, Prisma Client and adapter-pg 7.10.1. PostgreSQL 18 on AWS eu-west-2, verify-full TLS, pooled orbis_runtime, one application pool (max 5, connect 2500 ms, idle 15000 ms, query 5000 ms, Prisma maxWait 2500 ms and transaction timeout 6000 ms). The development guard checks project, distinct test endpoint, branch, role, history and confirmation. Administrative access only for verification, observation, test setup and assertions. No production or persistent development data used.

The matrix uses two synthetic users, two memberships and two different workspaces, four imports, two invoices and two transactions. Same fixtures and workload order. Session and audit history accumulate and preference versions advance, so physical snapshots differ. Login creates six sessions for the first user and one for the second. Shared uses one, separate rotates five for user one, mixed alternates two users in separate workspaces. Mixed combines user and tenant effects. Above five, separate reuses sessions. These are bounded bursts, not twenty distinct users or sustained capacity estimates.

GET bodies empty, cookie value including name 70 bytes, CSRF header value 64 bytes, login JSON 98 bytes, PATCH JSON carries version and motion (31 bytes plus decimal version digits, excluding transport headers). Injection includes origin and CSRF header. HTTP uses Node fetch over 127.0.0.1 with cookie and reads the full body. Warm each route once and issue five parallel identity requests before the matrix read groups. HTTP has its own warm-up. The long readiness loop can leave four connections idle past eviction. The first concurrent batch can therefore include reconnects. Rate limits unchanged, independent simulated client address per injection group, seven sequential logins below ten per minute. Four sequential preference changes and seven logouts bound persistent audit writes. Small bursts and authentication tails are descriptive only.

## Execution path and evidence

Fastify security, cookie, CORS, rate and origin hooks precede validation and dispatch. The service checks token shape, computes HMAC, then originally ran BEGIN, session_identity, transaction-local set_config, SELECT FOR UPDATE, conditional activity UPDATE, COMMIT. Preferences added a read. Identity already combines session, active membership, enabled user and an aggregate of active workspace choices. No N+1 loop. The sessions policy checks workspace, member and digest. Preferences additionally invoke scope_ok. No application-defined financial triggers run on these reads. The original exclusive lock survived two more network exchanges even when the minute condition skipped the update.

In the first shared batch of 35, means in ms were 146 acquisition (median 0.11), 196 BEGIN, 199 identity including grants, 189 context, 905 locking read, 193 conditional touch, 202 COMMIT, 0.37 pre-handler and 0.03 serialization window. Four sampled runtime lock waiters versus zero and a 191 ms mean locking read in the first separate batch. Lock query duration includes transport and execution. pg_stat_activity counts concurrent waiters, not exact wait duration. HTTP 500 bursts coincide with heavy queueing at a pool of five. No exception text or binds captured, so individual error causes remain unconfirmed.

The baseline warm SELECT 1 median/p95 was 205/317 ms (100), acquisition 0.061/0.120 ms. Twelve sequential BEGIN, SELECT 1 twice, COMMIT cycles had median/p95 1022/1193 ms. BEGIN and COMMIT medians were 213 and 205 ms. Six sequential exchanges at the lightweight median already suggest about 1.23 seconds without contention. Initial matrix connection took 1587 ms including TLS and authentication, not separable here. Local CPU work is minor. Isolated 1000-operation samples after 100 warm-ups had p95 in ms of 0.006 cookie parsing, 0.049 token HMAC, 0.002 permission lookup, 0.048 CSRF HMAC and comparison, 0.002 silent log call. These are microbenchmarks, not additive spans or production log sink measurements. Hooks and database metrics run only in the development harness, bounded to 4096 samples per fixed label. No profiling endpoint.

## Change and safeguards

One change to authenticated GETs. A parameterized pg statement uses the same pool and a single implicit transaction. A materialized identity sets transaction-local workspace, member and digest before a correlated RLS-protected FOR SHARE. The outer query checks revocation and wall-clock expiry after locking. Concurrent readers are compatible. Logout conflicts with the shared lock. A preference subquery reads only the requested fields within that scope. No identity caching, parallel transactions or privileged fallback. No additional role grants, index, migration or configuration change.

A recent row already failed the old update predicate (last_seen less than transaction time minus one minute). Only its complement returns immediately after role validation. Older activity and denied roles take the original transaction with fresh identity, exclusive validation and conditional touch or denial audit. This costs an extra trip on the slow path and can still serialize a burst after idle time. The 30-minute idle and eight-hour absolute limits remain, including the existing one-minute activity granularity. Login, Argon2, mutation CSRF checks, preference versioning, logout, audit writes and cookie flags are unchanged.

The existing 100 application indexes were inventoried, zero invalid. Read-only EXPLAIN ANALYZE showed 0.16 ms for the baseline identity function and 0.173–0.244 ms across six combined reads. Plans show sessions_token_digest_key and user_preferences_workspace_id_member_id_key. The function scan hides internal plans and timings for membership aggregation. No independent estimate of RLS overhead or extrapolation to large tenants. No mutation EXPLAIN ANALYZE. No evidence to expand the pool, change logging, cache decisions, add indexes or parallelize scoped queries.

## Equivalent matrix

Each pair is baseline → optimized. Milliseconds except requests per second, counts and mean driver calls per attempt (including transaction control). Pool p95 covers acquisitions, including connection creation. Peak counts sampled lock waiters. The three consecutive 35-request rows per main case are separate trials. Percentiles are nearest rank and include errors. Shared, separate and mixed refer to injected GET /me unless a route or HTTP is specified. Each n applies to each implementation.

| Workload | Width | n | OK | Mean | p50 | p95 | p99 | req/s | Calls | Pool p95 | Peak |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| select1 | 1 | 100 | 100 → 100 | 237.54 → 246.73 | 204.86 → 211.21 | 316.7 → 365.48 | 409.66 → 415.39 | 4.21 → 4.05 | 1 → 1 | 0.12 → 0.13 | — |
| transaction | 1 | 12 | 12 → 12 | 1015.3 → 958.24 | 1022.09 → 950.22 | 1192.84 → 1126.15 | 1192.84 → 1126.15 | 0.98 → 1.04 | 4 → 4 | 0.11 → 0.12 | — |
| login | 1 | 7 | 7 → 7 | 1579.72 → 1518.71 | 1638.25 → 1524.04 | 1948.96 → 1740.54 | 1948.96 → 1740.54 | 0.63 → 0.66 | 6 → 6 | 0.27 → 0.34 | — |
| /health | 1 | 100 | 100 → 100 | 0.34 → 0.35 | 0.28 → 0.31 | 0.72 → 0.78 | 1.38 → 1.34 | 2914.96 → 2799.82 | 0 → 0 | — → — | — |
| /health | 10 | 100 | 100 → 100 | 2.06 → 2.09 | 1.93 → 1.43 | 3.3 → 4.13 | 3.31 → 4.14 | 4765.29 → 4709.27 | 0 → 0 | — → — | — |
| /ready | 1 | 100 | 100 → 100 | 239.74 → 218.08 | 204.53 → 194.05 | 331.78 → 324.09 | 395.58 → 335.28 | 4.17 → 4.59 | 1 → 1 | 0.13 → 0.27 | — |
| shared | 1 | 6 | 6 → 6 | 1508.56 → 271.71 | 1535.38 → 301.58 | 1637.87 → 312.92 | 1637.87 → 312.92 | 0.66 → 3.68 | 6 → 1 | 0.11 → 0.08 | — |
| shared | 5 | 35 | 35 → 35 | 2033.48 → 356.14 | 1973.63 → 212.36 | 3133.39 → 1455.58 | 3528.88 → 1458.82 | 1.75 → 12.42 | 6 → 1 | 1276.19 → 1252.9 | 4 → 0 |
| shared | 5 | 35 | 35 → 35 | 2040.39 → 218.46 | 1981.17 → 210.26 | 3010.76 → 272.09 | 3167.9 → 272.35 | 1.74 → 22.07 | 6 → 1 | 0.22 → 0.79 | 4 → 0 |
| shared | 5 | 35 | 35 → 35 | 2077.68 → 210.17 | 1996.58 → 209.57 | 3145.31 → 240.16 | 3161.66 → 243.99 | 1.73 → 22.85 | 6 → 1 | 0.91 → 2.88 | 4 → 0 |
| shared | 10 | 10 | 8 → 10 | 2636.96 → 317.4 | 2517.96 → 222.68 | 4098.45 → 431.84 | 4098.45 → 431.84 | 2.44 → 23.15 | 5 → 1 | 2516.66 → 220.68 | 4 → 0 |
| shared | 20 | 20 | 8 → 20 | 2607.5 → 503.09 | 2516.62 → 426.16 | 3700.72 → 809 | 4244.47 → 815.8 | 4.71 → 24.51 | 2.4 → 1 | 2514.83 → 608.64 | 4 → 0 |
| separate | 1 | 6 | 6 → 6 | 1414.63 → 243.21 | 1376.02 → 203.9 | 1744.72 → 335.3 | 1744.72 → 335.3 | 0.71 → 4.11 | 6 → 1 | 0.1 → 0.11 | — |
| separate | 5 | 35 | 35 → 35 | 1203.45 → 223.88 | 1173.76 → 210.59 | 1429.5 → 319.99 | 1429.69 → 320.4 | 4.09 → 21.56 | 6 → 1 | 0.78 → 0.79 | 0 → 0 |
| separate | 5 | 35 | 35 → 35 | 1225.91 → 228.58 | 1194.07 → 213.77 | 1371.81 → 331.47 | 1372.02 → 331.65 | 4.03 → 20.71 | 6 → 1 | 0.27 → 0.92 | 0 → 0 |
| separate | 5 | 35 | 35 → 35 | 1253.24 → 218.92 | 1215.08 → 207.22 | 1467.35 → 301.03 | 1467.58 → 301.28 | 3.94 → 21.84 | 6 → 1 | 0.2 → 0.68 | 0 → 0 |
| separate | 10 | 10 | 10 → 10 | 1941.13 → 381.98 | 1337.35 → 277.9 | 2558.95 → 504.16 | 2558.95 → 504.16 | 3.91 → 19.83 | 6 → 1 | 1333.37 → 276.1 | 0 → 0 |
| separate | 20 | 20 | 12 → 20 | 2205.92 → 504.23 | 2361.11 → 428.06 | 3356.88 → 811.02 | 3363.65 → 811.67 | 5.95 → 24.64 | 3.9 → 1 | 2504.78 → 608.81 | 0 → 0 |
| mixed | 1 | 6 | 6 → 6 | 1508.18 → 283.2 | 1471.69 → 289.97 | 1740.52 → 409.04 | 1740.52 → 409.04 | 0.66 → 3.53 | 6 → 1 | 0.12 → 0.05 | — |
| mixed | 5 | 15 | 15 → 15 | 1470.31 → 247.55 | 1508.85 → 227.57 | 2008.56 → 306.27 | 2008.56 → 306.27 | 2.59 → 19.6 | 6 → 1 | 0.52 → 1.71 | 3 → 0 |
| mixed | 10 | 10 | 10 → 10 | 2107.59 → 412.28 | 2008.48 → 310.65 | 3166.45 → 529.42 | 3166.45 → 529.42 | 3.16 → 18.88 | 6 → 1 | 2006.18 → 308.4 | 3 → 0 |
| mixed | 20 | 20 | 10 → 20 | 2324.46 → 517.65 | 2517.76 → 429.68 | 2805.77 → 829.2 | 3171.75 → 840.65 | 6.31 → 23.79 | 3.2 → 1 | 2516.46 → 623.28 | 3 → 0 |
| workspaces shared | 5 | 100 | 100 → 100 | 2274.01 → 336.5 | 2171.66 → 208.49 | 3394 → 308.35 | 3666.7 → 3144.26 | 1.57 → 12.46 | 6 → 1.3 | 0.58 → 0.87 | — |
| workspaces separate | 5 | 100 | 100 → 100 | 1355.09 → 311.52 | 1328.58 → 247.52 | 1656.54 → 385.64 | 1737.81 → 1702.36 | 3.66 → 12.55 | 6 → 1.24 | 0.62 → 0.65 | — |
| me/preferences shared | 5 | 100 | 100 → 100 | 2974.24 → 244.23 | 2872.61 → 220.47 | 4505.76 → 359.44 | 4784.3 → 364.02 | 1.14 → 19.58 | 7 → 1 | 1.85 → 0.81 | — |
| me/preferences separate | 5 | 100 | 100 → 100 | 1371.92 → 281.52 | 1356.68 → 278.06 | 1527.92 → 375.37 | 1582.56 → 379.29 | 3.58 → 17.44 | 7 → 1 | 0.3 → 1.21 | — |
| patch | 1 | 4 | 4 → 4 | 2008.94 → 2559.94 | 1965.66 → 2483.12 | 2126.75 → 2753.11 | 2126.75 → 2753.11 | 0.5 → 0.39 | 10 → 10 | 0.11 → 0.08 | — |
| http me | 5 | 100 | 100 → 100 | 2332.19 → 252.44 | 2282.1 → 234.05 | 3568.96 → 317.04 | 3891.75 → 353.9 | 1.52 → 19.09 | 6 → 1 | 0.05 → 0.06 | — |
| logout | 1 | 7 | 7 → 7 | 1698.52 → 1664.31 | 1726.46 → 1591.32 | 1746.01 → 2051.96 | 1746.01 → 2051.96 | 0.59 → 0.6 | 7 → 7 | 0.11 → 0.09 | — |

## Security and financial regression evidence

All 28 unit tests and 15 disposable PostgreSQL tests passed, including the original 38. Five new integration cases cover signed BIGINT beyond safe JS number range through PostgreSQL, Prisma and JSON, role downgrade and deactivation, activity refresh and absolute expiry, concurrent identities and logout with five unscoped pool reads, and a read proven blocked behind committing revocation. The latter returned 401. Added preference readback after PATCH. Existing tests include idle expiry, invalid login, replay, scoped reuse, cross-workspace denials and composite FK enforcement, stale preference versions, CSRF denial, audit persistence and denied audit UPDATE, origin, cookie, rate limits, redaction, readiness failure and money precision. No financial schema or write path edits. These tests do not prove arbitrary race freedom or production capacity.

Frontend build passed with a Vite configuration warning, lint exited zero with 22 warnings. Backend generation, TypeScript build, npm audit (zero reported vulnerabilities), guarded migration status and schema diff passed. The existing test command includes migrate deploy against the verified disposable branch with the existing foundation migration. No migration files added or changed.

## Deployment recommendation

First measure the same API in AWS London near the existing database and compare database RTT, user-to-API latency, pooled acquisition and tails at representative tenant sizes. [Neon regions](https://neon.com/docs/introduction/regions) lists AWS London and alternatives. A backend near the database reduces repeated long-distance exchanges for mutations and idle refreshes. Each 10 ms removed from an exchange would save roughly 60 ms over six sequential exchanges before contention, a sensitivity estimate only. A different database region would need separate approval and residency review. No cloud project created, moved or deployed.

Retain one bounded pool per API process. Size across replicas against actual connection budgets. Watch pending acquisition, query deadlines, lock waits and 5xx rates. Test sustained traffic, session rollover bursts, large membership lists and cold starts before production. Keep ingestion and reconciliation off the HTTP critical path with limited worker concurrency, separate connection budgets, bounded batches and short scoped transactions. Retain audit events, exact integer amounts, immutable sources and financial checks.

## Reproduction

From D:\orbis with the existing ignored development environment and approved disposable target. The matrix refuses existing labels. Use unique output names. Keep runs sequential. The original Phase 4 backend is untracked, so checking out HEAD would not reproduce it. To replay equivalent pre-change behavior use a separate scratch copy of src and scripts inside backend, omitting the new GET branch only. The original Prisma transaction remains intact. The historical measurements used the original source before extraction of response helpers.

~~~powershell
npm.cmd run lint
npm.cmd run build
Set-Location backend
npm.cmd run generate
npm.cmd run build
npm.cmd audit
npm.cmd test
npm.cmd run test:db
$copy = New-Item -ItemType Directory -Path ("replay-" + [guid]::NewGuid().ToString("N"))
Copy-Item -Recurse src,scripts -Destination $copy.FullName
$file = Join-Path $copy.FullName "src/modules/auth/service.ts"
$code = Get-Content -Raw $file
$start = $code.IndexOf('    if (op === "me" || op === "workspaces" || op === "prefs") {')
$end = $code.IndexOf('    const result = await db.client.$transaction', $start)
if ($start -lt 0 -or $end -le $start) { throw "Unexpected source" }
Set-Content $file $code.Remove($start,$end-$start)
foreach ($i in 1,2,3) { node_modules/.bin/tsx.cmd "$copy/scripts/bench.ts" --neon }
node_modules/.bin/tsx.cmd "$copy/scripts/matrix.ts" replay-before
node_modules/.bin/tsx.cmd scripts/inspect-performance.ts
node_modules/.bin/tsx.cmd scripts/matrix.ts replay-after
foreach ($i in 1,2,3) { npm.cmd run bench -- --neon }
~~~

## Files and working tree

Changes under backend include src/modules/auth/service.ts, new src/modules/auth/read.ts, scripts/matrix.ts, scripts/profile.ts, new scripts/inspect-performance.ts and tests/integration/neon.test.ts. This report and phase41-* outputs are under docs. During harness development I overwrote the untracked profile.ts before discovering its existing matrix consumer. I reconstructed its logic and exports from the local tsx transform cache and retyped it. Original formatting, type annotations and comments could not be verified byte-for-byte. The reconstructed profiler was used on both sides. The existing baseline.json and original.txt were left untouched.

Git status on feature/backend-integration still shows pre-existing modified root .gitignore, package.json and package-lock.json, untracked backend, Phase 3/4 documents, docs/performance and neon.ts, plus this report. No frontend source edits, resets, commits or pushes.
