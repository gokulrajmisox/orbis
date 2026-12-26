# Implementation gates • proposed, no authorization to start

|Stage|Deliverable|Exit evidence|
|---|---|---|
|P0 before Phase 4|Approve scope, CSV templates, rule examples, directory provisioning, identity and retention|Flowgrid decision log, synthetic expected outputs and explicit implementation approval|
|4 foundation|Isolated ESM server, lockfile, local PostgreSQL, schema migrations, identity and permissions, API generation, test harness|Verify engine and peer constraints, compile Prisma client and generated SPA contracts, validate migration on clean disposable database, demonstrate RLS with pooled requests and no UI regression|
|5 imports|Private CSV intake, parser, actual preview, confirmation, durable jobs|Acceptance 11–15, 31, 33, retry and crash recovery|
|6 engine|Versioned rules, deterministic decisions, allocations, evidence, atomic publication|01–10, 16–22, 29–30, 32, 34, 36 and conservation checks|
|7 integration|Workspace adapters, auth gate, real run and ledger screens|Real file changes alter results, reload and deep links survive, no sample financial fallback, visual checks pass|
|8 review and reporting|Notes, alerts, consistent metrics, exports and audit|23–28, 35, CSV safety and dashboard parity|
|9 readiness|Bounded load, recovery, security, deployment documentation|Measured baseline, restore drill, policy sign-off and all regression gates before real data|
|Later|XLSX, layout-specific PDF and advanced financial cases|Separate compatibility, extraction accuracy and business approvals|

## Local performance plan — targets only

No measurements exist. Proposed reference: 4 logical CPUs, 8 GiB RAM, SSD, same-host PostgreSQL 17 and Node 24, production build, one worker, pool 5. Record OS, CPU, memory, patch versions, commit, configuration, seed, file bytes and query plans. Generate synthetic 80% exact, 10% variances, 10% unresolved plus separate high-collision data. Keep CSV within limits.

|Workload|Proposed gate|
|---|---|
|1,000 then 10,000 rows/file, upload to ready|p95 <= 3 s and 15 s per file respectively|
|10,000-row confirm including reparse and commit|p95 <= 12 s per file|
|10,000 invoices + 10,000 bank records from claim through publication|p95 <= 20 s|
|25,000 per side, one shared ambiguous reference|<= 60 s per run, bounded evidence, no pair explosion|
|10 concurrent readers, 25,000-row snapshot, 14-row ledger and detail|p95 <= 350 ms warm|
|Overview, search and weekly aggregation at same concurrency|p95 <= 750 ms warm|
|25,000-row authorized export|First byte <= 2 s, complete <= 15 s on localhost|

Run three warmups then 30 independent job trials and at least 500 requests per read mix. Separate cold and warm, isolate idempotent replay from new work using fresh synthetic snapshots. Report median, nearest-rank p95, maximum, errors, queue wait, RSS, CPU, DB time and query count. Require zero incorrect results, lost writes or unexpected errors. Include concurrent upload and read contention separately.

Stream parse and export with backpressure, 500-row batches, cap candidate samples at 10, one workspace job at once, target worker RSS under 512 MiB, 120 s job deadline, heartbeat every 10 s with 45 s lease. Page via stable indexed order and bounded limits. Inspect EXPLAIN ANALYZE on disposable data for snapshot/status, reference, date and scoped case queries. Avoid per-record fetches. Profile literal substring search before considering trigram indexes. Use grouped aggregates, pin snapshots and revisit pagination if deep offsets miss targets. Record misses and retest before changing infrastructure.
