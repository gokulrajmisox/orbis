# ORBIS Phase 6B â€” Reconciliation Backend Integration

## Scope and result

Stage 6B implements authenticated creation, background processing, history, and paginated result retrieval for a single confirmed invoice import plus a single confirmed statement import. The public landing page was not modified. Stage 6C workspace integration has not started, so this report does not claim full Phase 6 completion.

## Execution model

- `POST /api/v1/reconciliation/runs` validates a UUID import pair and optional request key. The caller's live session determines the workspace and actor.
- Both imports must be confirmed and have the expected kinds. The cutoff is taken from statement coverage end. Cross-workspace or foreign IDs are hidden by RLS and return not found.
- A workspace-scoped transaction freezes the pair, actor, cutoff, engine identifier and matching rule. If no rule exists, the service creates immutable rule version 1 (`exact-v1`, zero amount tolerance, five-day date window).
- A durable `queued` row is acknowledged before processing. The worker claims it into `running` with a 120-second lease. GET of a queued or stale running run attempts safe recovery. Results, exceptions, exact allocations and the completed state publish in one transaction. Failed publication rolls back all results and records an explicit failure state.
- A workspace can run one reconciliation job at a time. Creation checks active work while holding the workspace advisory lock. An expired running lease is explicitly failed and audited before another job is accepted; a live queued/running job returns a conflict.
- Repeated request keys and repeated input tuples return the existing run. Completed runs/results are immutable. A partial unique index prevents the same invoice or transaction from being automatically settled by another run.

## Financial rules

The engine uses `exact-v1.1`, integer paise (`bigint` in TypeScript and PostgreSQL, decimal integer strings in JSON), exact amount comparison, explicit or bounded description invoice-reference evidence, a matching vendor ID, INR, debit direction and an inclusive five-day date window. Difference is payment minus invoice. Automatic allocations are created only for exact eligible matches. Variances, unsupported direction, unverified/conflicting vendor, duplicate identity, amount-only evidence and competing candidates remain review outcomes. Missing payment requires an overdue invoice and an explicitly complete statement whose start date reaches back to the invoice due date; otherwise the outcome is pending.

Existing schema constraints require `amount_delta = transaction.amount - invoice.amount`, result provenance to match the run imports, and allocations to equal both matched invoice and debit transaction amounts. The additive result constraint update permits both records on manual-review evidence and permits unresolved duplicate evidence without choosing a canonical invoice. Duplicate candidates are never allocated.

## API operations

All routes below are relative to `/api/v1`; writes require the same-origin policy and `X-CSRF-Token`.

| Operation | Contract |
|---|---|
| `POST /reconciliation/runs` | `{ invoiceImport, statementImport, requestKey? }`; responds 202 with `{ run }` |
| `GET /reconciliation/runs?page=1&limit=50&status=completed` | Returns a workspace-scoped page of run metadata |
| `GET /reconciliation/runs/:id` | Returns current persisted status; queued/stale rows can be recovered |
| `GET /reconciliation/runs/:id/results?page=1&limit=50` | Returns a workspace-scoped result page with exact evidence and paise strings |

## Verification evidence

- Backend build: passed (`npm.cmd run build`).
- Backend unit tests: 52 passed (`npm.cmd test`), including added vendor-verification and statement-start coverage cases.
- Latest focused reconciliation integration suite: 4 passed, including exact allocation, cross-workspace denial, injected atomic-publication failure, and 100/1000-record actual import/reconciliation with retrieval after closing and recreating the application.
- Latest full guarded integration suite: 28 passed, 1 failed. The failure is the synthetic 100/1000-record benchmark, which returns persisted `PROCESSING_FAILED` during the full suite. The same benchmark passes alone. Earlier full-suite attempts also encountered Neon pool-readiness failures. This load/suite-sensitive issue is unresolved, so Stage 6B acceptance is not met.
- Migrations `202612240002_reconciliation_runtime` and `202612240003_reconciliation_read_columns` were applied only through the guarded disposable-test command. The test guard still verifies pinned project/branch identity and restricted runtime role.

### Synthetic workload measurements

One successful focused test run on the local Node.js 24 environment against the authorized disposable Neon branch. These are single samples, not p95 claims. The run timer starts immediately before the authenticated create request and ends when polling first observes `completed`; result read is a separate HTTP request. The 1000-record workload had zero polling retries.

| Records in each confirmed import | Acknowledgement | Acknowledgement to completed | First result page (100 rows) |
|---:|---:|---:|---:|
| 100 | 2,728 ms | 9,879 ms | 619 ms |
| 1,000 | 3,061 ms | 22,600 ms | 582 ms |

Measured worker phases from the latest successful focused run: 100 rows — database retrieval 1,386 ms, matching 3 ms, result persistence 3,075 ms; 1000 rows — database retrieval 2,220 ms, matching 19 ms, result persistence 14,213 ms. Persistence includes result, exception/allocation and run publication statements. These are single successful samples and do not establish full-suite reliability.

The worker also emits structured, sanitized `retrievalMs`, `computeMs`, `persistMs` and result-count timings. These per-stage values are available in application logs; no financial values or tokens are logged. Processing duration includes remote database round trips and transactional publication, so it is not a pure algorithm benchmark.

## Database and security notes

The runtime remains `orbis_runtime`. The new migrations add workspace writer policies for the reconciliation tables, narrowly scoped grants, a check-constraint adjustment, and partial unique indexes for automatic settlement. Existing forced RLS and composite workspace foreign keys remain in effect. Session context is transaction-local, revalidated by `readSql`, and not persisted in the job row. Worker state contains no raw session token. Reads and result rows remain private to the active workspace.

## Limitations and Stage 6C handoff

- Worker scheduling is application-process based. Queued rows are durable and a client GET can recover queued/stale work, but there is no independent queue service. Recovery waits for the current lease to expire when a run was interrupted while marked running.
- Only one invoice import and one statement import can be selected per run because that is the existing schema contract. Explicit failed-run retry and cancellation APIs are not implemented.
- The full guarded database suite must be green on the final source state before Stage 6B is closed. The 100/1000 benchmark currently passes by itself but fails intermittently inside the full suite with a generic worker failure; a previous full run also observed Neon pool readiness false. The worker failure's root cause remains unresolved. No p95 or broad concurrency guarantee is claimed.
- Stage 6C must add selection UI, real run polling, evidence/result views, history and safe retry presentation. The existing reconciliation page has not yet been connected to these endpoints.

## Files changed in Stage 6B

- `backend/src/modules/reconciliation/routes.ts`
- `backend/src/modules/reconciliation/engine.ts`
- `backend/src/app.ts`
- `backend/scripts/guard.ts`
- `backend/tests/unit/reconciliation.test.ts`
- `backend/tests/integration/reconciliation.test.ts`
- `backend/prisma/migrations/202612240002_reconciliation_runtime/migration.sql`
- `backend/prisma/migrations/202612240003_reconciliation_read_columns/migration.sql`
- `docs/PHASE_6B_REPORT.md`

No commit, push or external deployment was performed.
