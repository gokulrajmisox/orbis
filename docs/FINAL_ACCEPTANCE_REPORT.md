# ORBIS · Flowgrid acceptance record

27 December 2026 · feature/backend-integration · baseline bcdd429

## Scope and decision

Development verification uses synthetic data on approved Neon targets. Release remains gated on a production host rehearsal, operations sign-off and explicit deployment approval. No live data, paid infrastructure or production deployment was used.

| Gate | Evidence |
|---|---|
| Workspace and settings | [Phase 7D audit](PHASE_7D_REPORT.md), [vendor directory](performance/final/directory.png), [masked account](performance/final/account-mobile.png). The authenticated routes use persisted data. |
| Client access | Session login, workspace isolation, expiry, logout and return to Settings. Admin-only edits and analyst lookup. See [client guide](CLIENT_USER_GUIDE.md). |
| Templates and ingestion | Chrome downloaded both header-only CSVs, uploaded actual synthetic files, corrected an ambiguous mapping, previewed and confirmed, reopened renamed duplicate bytes and declared partial and complete coverage separately. [Validation](performance/final/validation.png) and [preview](performance/final/preview.png). |
| Reconciliation | [Results](performance/final/reconciliation-results.png), [matching evidence](performance/final/reconciliation-evidence.png), [refresh](performance/final/reconciliation-refresh-recovery.png). A second run covered pending, missing, duplicate, unmatched and manual review with a reload during processing. |
| Live ledgers | [Overview](performance/final/overview-live.png), [invoice search](performance/final/invoices-live.png), [invoice detail](performance/final/invoice-details-live.png), [transactions](performance/final/transactions-live.png), [transaction detail](performance/final/transaction-details-live.png). |
| Investigation | [Cases](performance/final/exceptions.png), [findings](performance/final/investigation.png), [resolution history](performance/final/resolution.png). One resolution event, zero allocations for the disputed result. Reopening and concurrent review covered in database tests. |
| Reporting | [Report](performance/final/report.png), [print](performance/final/print-summary.png) and [mobile](performance/final/report-mobile.png). Chrome parsed the actual download. |
| Recovery and responsive UI | [Network recovery](performance/final/network-recovery.png), [workspace isolation](performance/final/isolation.png), [mobile ledger](performance/final/transactions-mobile.png), [mobile upload](performance/final/mobile.png), [complete coverage](performance/final/coverage.png). Test viewports include 1344×880, 820×960 and 390×844. |
| Speed | [Phase 7E measurements](PHASE_7E_REPORT.md) cover 168 timed HTTP reads and 30 database round trips. Warm p95 met 500 ms on the tested workload. |
| Schema | Guarded development and disposable targets have eight migrations. Development postflight verified checksums, pinned target, restricted runtime readiness and no drift. The operator pins are the branch identity source. No independent Neon control-plane attestation. |
| Operations | [Deployment guide](DEPLOYMENT_GUIDE.md), backend Dockerfile, Caddy configuration and runtime template. Production-mode loopback with restricted disposable database passed health, readiness, cookie checks, restart, session reuse and logout. |

## Financial verification

The primary synthetic run imported two invoices for ₹95,356.25, two debits totaling ₹95,355.25 and a ₹100.00 credit. The exact allocation was ₹1,250.50. The mismatch was ₹94,104.75 bank minus ₹94,105.75 invoice, or −₹1.00. After resolution the CSV retained ₹1.00 of identified discrepancy and ₹0.00 of unresolved mismatch value. Chrome compared the exported disputed invoice and bank amounts with PostgreSQL integer paise and checked the state, signed difference, empty allocation and expected financial totals. The second synthetic run had two duplicate results, one missing, one pending, one manual review and one unmatched transaction. A direct result-to-allocation join verified no payment for any of these six records.

## Automated checks

Commands run from the repository root unless marked backend. Repeat tests serially because the disposable suite changes sessions.

| Command | Outcome |
|---|---|
| npm run build and npm --prefix backend run build | Both passed. Vite reported a future native config loader compatibility warning. |
| npm run lint | Exit 0, two Preloader warnings remain. |
| npm --prefix backend test | 57 unit tests passed. |
| npm --prefix backend run test:db | 40/40 passed twice in 271.12 s and 289.93 s after the initial 39/40 rollback described in Phase 7D. |
| npm --prefix backend run test:frontend | 8 controlled Chrome tests passed, including a repeat after the final UI changes. |
| npm --prefix backend run test:browser | Two full installed Chrome passes with no uncaught page errors. The second also tested invalid credentials, the date suggestion, beforeprint and a preference round trip. |
| npm audit in root and backend | Both returned zero known advisories at check time. |
| npm --prefix backend run check:deployment | Two production-mode loopback starts passed. |
| Production packaging | Compiled backend without source maps, installed locked runtime dependencies in an ignored staging directory and imported app and database modules. npm reported pending install-script review for Prisma, Prisma engines and argon2. |

The automated suites total 105 distinct passing tests. The two end-to-end runs are additional. After those runs, the history row was updated to reflect the completed status immediately while the background history refresh finishes. A follow-up Chrome run with --capture-results reopened both completed runs on the rebuilt UI and verified their labels.

## Security and failure coverage

- Password validation uses Argon2id. Sessions have an eight-hour hard limit and 30-minute idle limit. Production cookies use the __Host- prefix, Secure, HttpOnly, SameSite=Lax and root path. Mutations check Origin and authenticated changes require CSRF. Login and general rate limits are active. Production disables development docs.
- Workspace access comes from server-managed sessions and current membership. Forced RLS, restricted column permissions and composite foreign keys remain. Tests exercise revoked grants, parallel sessions, cross-workspace reads/writes/exports, duplicate request keys, stale versions, denied directory writes and audit immutability. SQL binds user values and uses fixed or allowlisted query fragments.
- CSV validation covers bad amounts, unknown vendors, header ambiguity, malformed files, duplicate uploads and overlapping coverage. Import and allocation failure injection demonstrates transaction rollback. Background import drafts may remain ready if interrupted. Check history before reconfirming. Reconciliation uses durable state and a lease. Refresh and service restart are tested separately. No destructive host crash or real regional outage was induced.
- The frontend tests exercise stale responses, interrupted reads, expired sessions, exact large integers and empty states. API startup tests simulate an unavailable database and assert readiness 503. Browser recovery blocks both attempts to force manual retry. No mutation replay was added.
- Export authorization is rechecked and CSV formula prefixes neutralized. Results are capped at 2,000 rows. Runtime logging uses request identifiers, route patterns and timings. Uploaded source is cleared on confirmation or discard. Authorized previews and financial records still contain sensitive data and require operational retention controls.
- The build scan covered 105 static and no-map runtime files. No known local credentials, private key markers, checked fixture markers or source maps were detected. The ordinary local backend build retains 45 ignored debug maps. The runtime package build explicitly disables them. The working-tree scan covered 262 tracked and unignored files and checked local secret values and common credential patterns. This is a targeted scan, not an exhaustive historical secret audit.

## Git checkpoint and proposed pull request

At development acceptance, the backend, ledger and reporting changes were still uncommitted. The subsequent GitHub submission covers the feature branch only. Merging and deployment require separate approval. The upstream history and contributor credit remain. The public landing path, preloader, public assets, app entry points and HTML match HEAD. No standalone license was found. Verify redistribution terms before external delivery.

Proposed review order

1. Review the existing read indexes, scope plan, investigation migration and directory migration in chronological order, together with Prisma schema, guard, RLS and permission changes.
2. Review API, reconciliation, directory and financial regression tests with the matching frontend clients and live routes. Keep import validation, version checks and evidence semantics together.
3. Review browser automation, performance harness and synthetic evidence. Exclude ignored builds, environment files, downloaded reports and operator data.
4. Review the production packaging, deployment controls, README and handover documents. Require separate authorization to open or merge a PR.

**Proposed PR title** — Complete authenticated reconciliation, directory administration and financial reporting for Flowgrid

**Proposed description** — Connect the live workspace to scoped PostgreSQL data, add controlled investigations and directory changes, validate imports with explicit statement coverage and provide bounded financial exports. Include regression evidence and a persistent-process deployment plan. Reviewers should check permissions, database migration order, allocation accuracy and recovery evidence. Keep production traffic disabled until container, TLS, backup restore, rollback and target-region load checks pass.

## Remaining release gates

Docker and Caddy were unavailable locally. Build and scan the Linux image, validate proxy configuration, verify actual HTTPS and forwarded-address handling, run a staged rollback and restore, approve retention and account onboarding, and measure concurrent traffic near the intended database. The earlier invoice timeout remains unexplained. No claim of production reliability or zero future errors is made.
