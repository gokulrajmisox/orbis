# ORBIS Phase 7A — Financial Read API Report

Date: 2026-12-25
Branch: `feature/backend-integration`
Database test target: guarded `orbis-disposable-test` Neon branch. No production target was used.

## Result

Implemented authenticated, workspace-scoped read routes for overview statistics, invoice and bank transaction ledgers/details, persisted reconciliation exceptions, and per-run report summaries. The active session chooses the workspace; requests cannot supply a workspace override. Monetary values are returned as decimal integer strings in paise, and missing comparisons remain null.

The read layer is available for frontend integration. The current Overview, Invoices, Transactions, Exceptions, and Reports pages still use their existing demonstration repositories; this phase does not claim that those five screens are fully connected. Reconciliation import, execution, results, history, and evidence remain connected to the verified backend.

## API and data behavior

- `GET /api/v1/overview`: invoice and transaction totals for optional ledger date bounds and classifications from only the latest completed run in the requested cutoff scope. Historical allocation volumes are not accumulated across runs.
- `GET /api/v1/invoices` and `GET /api/v1/transactions`: bounded server pagination, literal case-insensitive search, date bounds, stable sorting with ID tie-break, latest completed classification, exact money strings. Transaction lists also accept a workspace-scoped bank `accountId`.
- `GET /api/v1/invoices/:id` and `/transactions/:id`: joined vendor/source/account details and historical reconciliation references; a foreign-workspace ID returns 404.
- `GET /api/v1/exceptions`: persisted exception state, type/run/date filters, pagination and result evidence joined with nullable invoice/transaction data.
- `GET /api/v1/reports`: one summary per completed run, with invoice and transaction populations counted separately.

Each endpoint uses one PostgreSQL statement and joined or correlated projections; there are no per-row network queries. Inputs are validated for date, UUID, status, sort and page bounds. Empty lists return a zero total and an empty array. Read responses remain no-store.

## Database and security

All requests use the existing `orbis_runtime` pool and `readSql()` session identity path, which applies transaction-local RLS context. Authenticated membership and role are checked on every request. Read-only routes do not bypass RLS, expose SQL parameters, or use a privileged connection. Existing CSRF controls continue to protect mutations; this phase adds no mutation route.

Added migration `202612250001_financial_read_indexes` on authorized development and disposable test branches. It adds `(workspace_id, issue_date, id)` for invoice date pages and `(workspace_id, posted, id)` for transaction date pages. Existing indexes were inspected first; no constraints, policies, or triggers changed. The guarded disposable integration run reported all five migrations applied and no schema difference.

## Verification

- Backend TypeScript build: passed.
- Backend unit suite: 52/52 passed.
- Guarded PostgreSQL suite: final serialized run passed 32/32 (4 files). The final financial-read test also passed separately 3/3, including persisted exception evidence and foreign-workspace denial. The suite includes authenticated reads, cross-workspace 404/empty behavior, exact string amounts, aggregate values compared to PostgreSQL sums, report empty state, and Swagger registration.
- Focused financial-read integration test after the last evidence assertion change: 3/3 passed.
- Synthetic browser workflow: passed twice; no uncaught browser page errors. It exercised upload, confirmation, reconciliation, persisted result retrieval, evidence display, reload recovery, retry after a deliberately unavailable request, and session-expiry feedback. Evidence files are linked below in the Phase 6D report.
- Frontend production build: passed.
- Frontend lint: exited successfully with warnings. Remaining warnings are in existing UI files; the introduced test diagnostic regex and unused reconciliation timing locals were cleaned up.

One full-suite repeat between successful runs encountered a Neon read timeout during the 1,000-record reconciliation test, after the result page request. A separate focused run also briefly saw a connection reset during test login. Both were retried; the focused test passed and the final complete suite passed 32/32. No timeout was increased and no failures were suppressed. These transient incidents are recorded as availability limitations, not fixed application defects.

## Query plans and latency

`EXPLAIN (ANALYZE, BUFFERS)` was run through the restricted runtime connection on the disposable branch. Invoice date-page plan: 1.773 ms with `invoices_workspace_issue_id_idx`, 50 returned rows. Transaction date-page plan: 1.703 ms with `transactions_workspace_posted_id_idx`, 50 rows. Exception page: 0.297 ms using the existing workspace/result index path, 11 rows. These are PostgreSQL plan times for simplified date-page statements, not full HTTP endpoint timings.

Latest warm HTTP loopback measurement: one warm-up followed by six requests per route, zero non-200 responses. The percentile uses nearest rank, so p95 for six samples is the maximum sample and is not a stable production percentile.

| Route | n | p50 ms | p95 ms | Mean ms | Failures |
|---|---:|---:|---:|---:|---:|
| `/api/v1/me` | 6 | 204 | 309 | 221 | 0 |
| `/api/v1/overview` | 6 | 1,254 | 1,317 | 1,263 | 0 |
| `/api/v1/invoices` | 6 | 921 | 1,024 | 930 | 0 |
| `/api/v1/transactions` | 6 | 604 | 635 | 591 | 0 |
| `/api/v1/exceptions` | 6 | 206 | 234 | 208 | 0 |
| `/api/v1/reports` | 6 | 510 | 523 | 509 | 0 |

An earlier six-request probe before the added date indexes measured p50 around 1,532 ms for invoices and 826 ms for transactions; the latest probe measured 921 ms and 604 ms respectively. The small samples and changing disposable test data make these directional observations, not a causal or production performance guarantee. Overview and invoice/transaction p95 remain above the 500 ms target. The measured SQL plans are much shorter than their full HTTP requests, but this does not isolate network, authentication, pool wait, serialization, or Neon scheduling as the sole cause. No timeout was increased.

The final guarded reconciliation suite measured actual 100-record and 1,000-record runs at 8.404 s and 11.808 s total. Acknowledgement was 2.423 s and 2.455 s; engine matching was 7 ms and 65 ms; retrieval was 1.417 s and 2.148 s; result persistence was 2.251 s and 4.090 s. Result-page reads were 926 ms and 929 ms. These are one run per size from the suite, not p95 values. No poll retries occurred in that run.

## Limitations and next integration work

- Full-list frontend replacement remains outstanding: the five pages named above still consume demonstration data. `financialRepository` exposes the new client operations, but page wiring and browser verification for those pages are not part of the verified result.
- The six-request API sample is too small for a production SLO. Run larger warmed samples from the intended backend region before claiming the under-500 ms target.
- Neon produced a read timeout in one repeat of the full suite and a separate connection reset during an earlier focused attempt; retries passed. The service remains intermittently variable in this local-to-London environment.
- No index was added for search fields; search is bounded and may scan a workspace. Add specialized indexes only after representative query-plan evidence.
- Exports and exception review writes are not introduced here.

## Reproduction commands

From `backend/` with the existing local configuration and target confirmation intact:

```powershell
npm.cmd run build
npm.cmd test
npm.cmd run test:db
npm.cmd run test:browser
```

The guarded database command validates the disposable branch identity, migration status, restricted role and schema drift before invoking integration tests. The read latency and plan scripts are `scripts/financial-read-bench.ts` and `scripts/financial-read-plans.ts`; both use the same disposable-target harness and print aggregates only.

## Working tree and landing page

No landing page source, public copy, scene, animation, styling, or scroll behavior is included in the changes. No commit, push, or deployment was performed. The working tree is intentionally left for review.
