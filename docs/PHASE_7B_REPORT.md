# ORBIS Phase 7B | Live workspace and performance

26 December 2026 · feature/backend-integration · Local production frontend build, loopback API and guarded Neon orbis-disposable-test branch. The database contained synthetic fixtures. No production data, deployment, commit or push was involved.

## Financial behavior

The live navigation covers Overview, Invoices, Transactions and imports/reconciliation. The old preview shell loads only on other routes. The public landing page, public assets and index.html have no Git diff.

- Overview reads GET /api/v1/overview. The ledger object groups invoices by the latest completed outcome **per invoice**, including invoices without a result as unresolved. Invoice face values and recorded allocations remain separate. Each invoice counts once. Matched and unresolved amounts add back to the invoice ledger. Unresolved means no current confirmed match, not a proven unpaid balance.
- The progress bar uses matched invoice count over total invoice count. Queued and running jobs use an indeterminate indicator and a five-second refresh. Open exception counts span runs. The latest completed run supplies allocated payments, mismatch differences and run counts. Historical allocations are never added together. Bank activity is gross unsigned volume, with debits and credits separate.
- GET /api/v1/invoices and /transactions use 25-row pages, literal search, status, date bounds and stable ID tie-breaks. Transactions include account choices in the same response, plus account and direction filters. Search waits 300 ms. URL filters survive reload and opening or closing a detail drawer. Mobile cards have separate sorting controls.
- GET /api/v1/invoices/:id and /transactions/:id supply source rows, amounts and completed evidence ordered by completion time and result ID. The run link honors the requested run even outside the latest 20. Only persisted matches produce linked invoice labels. The UI formats integer paise using BigInt and Indian grouping.
- GET /api/v1/me supplies the active workspace. The existing restrictive policies expose ledger records to analysts and administrators. Other roles see an access message. Switching workspaces revokes the old session with CSRF protection and requires a fresh login to the chosen membership. Session changes invalidate open tabs. Requests share only pending work within a mounted authenticated view. Settled data is not cached. Superseded requests are aborted and obsolete generations cannot update the view.

## Profiling

Phase 7A's six-request p95 figures were 1,317 / 1,024 / 635 ms. For this phase the loopback benchmark used one warm-up and three batches of eight sequential GETs per route. Lists requested page 1 with 20 rows. Percentiles use nearest rank and times include reading JSON. The disposable data grew from 56,695 invoices and 30,154 transactions to 57,807 and 31,263 during testing.

| Route | Before p50 / p95 ms | After p50 / p95 ms | Before / after database p50 ms |
| --- | ---: | ---: | ---: |
| Overview | 1448 / 1665 | 335 / 395 | 1439 / 325 |
| Invoices | 1002 / 1373 | 274 / 309 | 995 / 261 |
| Transactions | 654 / 904 | 313 / 599 | 642 / 297 |

Both series had zero failed HTTP requests. The transaction p95 exceeded 500 ms in this series.

A second isolated repeat after the complete PostgreSQL suite used 60,017 invoices and 33,471 transactions. All 72 timed HTTP requests succeeded.

| Route | n | p50 ms | p95 ms | Database p50 ms |
| --- | ---: | ---: | ---: | ---: |
| Overview | 24 | 339 | 409 | 328 |
| Invoices | 24 | 234 | 408 | 222 |
| Transactions | 24 | 306 | 410 | 295 |

All three p95 values fell below 500 ms in the repeat. The two series show variability, particularly on transactions. These results describe sequential loopback requests with remote Neon. They do not establish production or concurrent performance.

### What took time

- The warm pool median rounded to 0 ms. A separate 30-request SELECT 1 probe measured 211 ms p50 and 347 ms p95 with 1,537 ms for initial acquisition. Increasing pool size would not remove that round trip.
- Before optimization the runtime EXPLAIN ANALYZE invoice and transaction counts took 1249.54 and 506.50 ms. The indexed 50-row date pages took just 2.33 and 2.43 ms. The tenant policy repeated a session/membership lookup for every row.
- Migration 202612260001_ledger_scope_plan factors out the stable authorization check for the current workspace into a statement-local subquery. Row workspace equality, scope_ok, restrictive policies, forced RLS, original WITH CHECK, role restrictions and session locking remain in force. The same counts after migration took 13.25 and 6.95 ms. The migration was applied only to the disposable branch. Other environments need the reviewed migration before expecting comparable timings.
- Further six-sample diagnostics found expensive evidence lookups during sorts and status filtering. Page IDs now precede detail joins. Status filters select the newest result before testing its classification. Observed p95 moved from 931 to 316 ms for amount-sorted invoices, 930 to 472 ms for matched invoices and 2719 to 403 ms for matched transactions. Debit page two moved from 262 to 308 ms. Six-sample maxima are directional only.
- Development and guarded test Server-Timing measures digest processing, pool acquisition, statement start through identity, context initialization and session lock, the complete query round trip, serialization and application elapsed time. PostgreSQL uses one implicit transaction. There is no separate BEGIN round trip. The identity and lock intervals are contained in database time. One post-change Overview warm-up measured 0.274 ms digest processing, 0.117 ms through identity, 0.023 ms context/lock, 0.2 ms pool wait, 354.3 ms database and 0.303 ms serialization.
- Browser request events capture network times. User Timing entries measure response handling to the next animation frame, an approximation of rendering that excludes final compositing.

## Verification

Run npm run build and npm run lint from the root. From backend run npm run build, npm test, npm run test:db, npm run test:frontend and npm run test:browser. For profiling use npm run bench:financial-reads, the same command with -- --filters, npm run bench:financial-rtt and npx --no-install tsx scripts/financial-read-plans.ts. Database scripts require the existing pinned disposable target configuration.

| Check | Observed outcome |
| --- | --- |
| Backend TypeScript build | Passed |
| Backend unit tests | 52/52 passed |
| Guarded PostgreSQL | 34/34 passed in four files, 243.30 seconds, all six migrations current, no drift |
| Frontend production build | Passed. Vite flagged the existing __dirname use in vite.config.ts for a future native loader. |
| Frontend lint | Exit 0, 20 warnings, including legacy React effect and refresh warnings |
| Chrome frontend integration | 5/5 passed with intercepted synthetic API responses |
| Chrome with disposable PostgreSQL | Passed with no uncaught page errors |

The five frontend tests cover empty state, temporary 503 and retry, exact large money values, request counts, stale response rejection, rapid workspace changes, keyboard detail navigation, page retention, expiry, and a one-paise mismatch without allocation. These use the built frontend in installed Chrome, separate from the live API workflow.

The full Chrome workflow entered from the landing page, signed in, submitted invalid and corrected files, confirmed two invoices and two transactions, checked duplicate handling, reconciled, and verified the stored run after reload. It compared Overview totals to returned integer paise, checked the one matched invoice and 125,050 paise allocation, opened page two of each ledger, searched unique references, applied dates, status, amount sorting and debit filtering, and inspected both sides of the match. It checked a reload with a detail drawer open, the run link, Escape, a 390 × 844 viewport, interrupted requests and retry, forced session expiry, a new sign-in, and an explicit workspace change. The second workspace was checked by ID and by a zero-result query for the first workspace's unique reference. The tablet check ran at 820 × 960 with synthetic responses.

In the first successful live Chrome run the network medians were 429 ms for Overview (2 requests), 275 ms for invoices (7) and 350 ms for transactions (5), including verification requests. The response-to-frame measures were 12 ms for Overview, 1–66 ms for invoice lists, 25 ms for invoice details, 10–37 ms for transaction lists and 29 ms for transaction details. A second complete run after the final evidence wording change also passed with zero uncaught page errors. The screenshots below are from this repeat. Network medians were 355 ms for Overview, 265 ms for invoices and 295 ms for transactions. Both list routes reached a 544 ms maximum. Response-to-frame timings were 10 ms for Overview, 14–74 ms for invoice lists, 11 ms for invoice details, 6–40 ms for transaction lists and 95 ms for transaction details. The three login requests had a median of 1,575 ms and the two import confirmations took 2,891 and 3,194 ms. These are individual workflow observations.

### Issues observed during verification

An early benchmark lost an idle admin connection. The harness now logs that event and failed queries still fail the run. A browser attempt failed at statement upload without a captured status. An early assertion used an incorrectly encoded currency symbol. Another assumed a multi-membership account would default to a specific workspace. A subsequent overlapping run was signed out during the database session tests. Run those suites sequentially. A transaction search assertion also assumed a reference substring would be unique. It now compares the ordered page and exact filter counts with independent SQL. A later reports read timed out followed by Neon DNS failures and skipped tests. After DNS recovered, a fresh full run passed all 34 tests, including the independent search comparison and direct RLS checks with a changed workspace and a reused connection. No timeouts or identity checks were relaxed. Run the database, browser and timing commands separately because the database tests expire fixture sessions.

The successful suite measured 10.994 seconds for a 100-record reconciliation and 18.439 seconds for 1,000 records. In the latter run the acknowledgement took 3.589 seconds, data retrieval 2.848 seconds, matching 41 ms, result persistence 8.186 seconds and a results read 1.131 seconds. These are single background-job measurements. Phase 7C should profile persistence and acknowledgement separately from interactive ledger reads.

Git diff checks found no landing source, public asset or index.html change. The workspace already contained uncommitted work. A local scan of tracked and non-ignored files found no matching configured credential values, private key markers or credential-bearing PostgreSQL URLs. The environment files remain ignored. This check covers the working tree, not repository history.

## Synthetic Chrome evidence

[CSV validation](performance/phase7b/validation.png) · [Invoice preview](performance/phase7b/preview.png) · [Run results](performance/phase7b/reconciliation-results.png) · [Matching evidence](performance/phase7b/reconciliation-evidence.png) · [Reload recovery](performance/phase7b/reconciliation-refresh-recovery.png)

![Overview](performance/phase7b/overview-live.png)

[Invoices](performance/phase7b/invoices-live.png) · [Invoice evidence](performance/phase7b/invoice-details-live.png) · [Transactions](performance/phase7b/transactions-live.png) · [Transaction evidence](performance/phase7b/transaction-details-live.png) · [Mobile ledger](performance/phase7b/transactions-mobile.png) · [Network retry](performance/phase7b/network-recovery.png) · [Mobile imports](performance/phase7b/mobile.png) · [Workspace isolation](performance/phase7b/isolation.png)

## Remaining work for Phase 7C

Connect the separate Exceptions and Reports preview routes, implement audited review actions and exports, and replace remaining preview settings and notifications before enabling those links for clients. Review read-only role requirements against current restrictive policies. Evaluate concurrent load, longer regional benchmarks, cold starts, deep offset pages, large search workloads and long evidence histories. Verify on physical phones and additional browsers. Live reads refresh on navigation, retry or reload. Only active reconciliation progress polls automatically.
