# ORBIS Phase 7C · Exception management and financial reporting

Verified locally on feature/backend-integration with synthetic data on the guarded disposable Neon branch. The development branch received reviewed migrations only. No production changes, deployment, commit or push.

## Client workflow

Sign in, confirm both imports and run reconciliation. In **Exceptions**, search by reference or vendor and narrow by date, category or investigation state. Open a case to compare original amounts, dates, narration, direction and matching evidence. Follow its run link or read the investigation timeline. Start review, record findings and confirm resolution. Reopen a closed case if new evidence emerges.

**Reports** opens the latest completed run within the selected cutoff dates and bank account. Choose a historical run, then narrow its records by vendor, category or investigation state. Use **Download CSV** for all matching rows within the export limit or print the summary. Each exception links to its investigation history.

The workspace keeps filters in navigation, uses paged reads, debounces text filters and discards superseded responses. Loading, retry, sign-in recovery and confirmation controls cover slow reads and interrupted work. A stale write requires a fresh history check. The public landing page is unchanged.

## Database and authorization

The existing development guard checked the pinned orbis-development target, TLS connection settings, direct migration identity and separate pooled orbis_runtime role. Runtime readiness checked restricted privileges, forced row security on 21 tables and append-only audit protections. The branch check relies on configured pins and database identity, without an independent Neon control-plane lookup.

Reviewed the five installed checksums, then used the existing guarded `npm.cmd run migrate` from backend. Verified six checksums after the first change. After disposable verification, repeated preflight and guarded deployment for the seventh migration. Final status showed seven matching migration checksums, runtime ready and no Prisma schema difference.

- **202612260001_ledger_scope_plan** evaluates stable scope checks once per statement while retaining workspace row equality, restrictive write policies and WITH CHECK protections.
- **202612260002_exception_workflow** adds investigation states, pending cases for completed pending results, historical backfill and nullable author display names. The runtime can add findings and review events and update only investigation state, version and timestamp on cases. Existing immutable evidence and audit protections remain in place.

The [API contract](API_CONTRACT.md) covers the live list, history, review, report summary and download routes. All use the authenticated workspace. Admins and analysts with write and review permissions can submit changes. The server checks origin, CSRF, session and membership, locks the case, verifies the submitted version and writes the finding, transition when applicable and audit entry in one transaction. Events link actor, workspace, request, result, case, reason, timestamp and previous and new states. A note also advances the version. A stale version, duplicate request key or illegal transition returns 409.

Open and reopened cases enter review before resolution. Resolution requires at least 15 trimmed characters with a letter. Resolved and legacy reviewed cases may be reopened. Closing a case preserves the original classification and financial evidence. It never posts an adjustment, marks an invoice paid or creates an allocation.

## Financial definitions and export controls

- Each report uses one completed run. Date filters apply to statement cutoff. Vendor and investigation filters apply to results before totals. Run history is paged separately in groups of ten.
- Sum each primary invoice ID once and each primary transaction ID once. Keep unsigned debit and credit totals separate. Candidate evidence alone contributes no additional transaction. Count only persisted allocations attached to matched results.
- The signed difference compares the bank amount with the invoice amount. Identified discrepancies sum absolute amount mismatches. The unresolved portion excludes resolved investigations. Neither figure estimates outstanding payables. The run alone cannot establish a complete account balance.
- SQL aggregates and integer paise strings preserve precision. CSV uses exact INR decimals. Download checks export permission again, pins the selected run and queries a fresh snapshot under RLS. It includes workspace, period, generation time, source files, account, filters, totals, records and latest review information. Private notes and internal IDs stay out of the file.
- The query reads up to 2,001 result rows to detect overflow. More than 2,000 returns 422 with no partial file. CSV text is quoted, embedded quotes doubled, controls removed and potential formula prefixes guarded, including whitespace and full-width variants. Browser print rechecks identity and permission and prints the displayed snapshot. There is no server PDF or asynchronous large export.

## Performance

Authenticated loopback HTTP to disposable Neon. Each route had one excluded warmup followed by three batches of eight sequential requests. All 144 measured requests succeeded. Figures are nearest-rank milliseconds. The earlier Phase 7B baseline came from a separate run.

| Route | Scope | 7B p95 | 7C p50 | 7C p95 |
|---|---|---:|---:|---:|
| Overview | 62,230 invoices | 409 | 304 | 365 |
| Invoices | 62,230 invoices | 408 | 273 | 371 |
| Transactions | 35,683 transactions | 410 | 240 | 309 |
| Exceptions | 37 cases | — | 250 | 361 |
| Report summary | 3 results | — | 250 | 311 |
| Run summaries | 126 runs | — | 271 | 409 |

Warm reads met the 500 ms target in this sample. The first Exceptions request took about 1,014 ms. In the first successful Chrome run, three review writes had a median of 1,272 ms and a maximum of 1,464 ms. That CSV request took 303 ms. On the next successful run the CSV took 252 ms and three review writes had a median of 1,429 ms. These samples do not establish production, concurrency, cold-start or large-report performance. Existing workspace indexes, pooled connections and the Phase 7B scope optimization remain in use. No timeout increases.

### Intermittent invoice search timeout

Between two successful end-to-end runs, one browser run stopped during an invoice reference search sorted by amount. The database client reported a query read timeout. Six follow-up HTTP samples for the same synthetic reference with a 20-row limit all succeeded (median 275 ms, maximum 382 ms). A broader search for -501 with amount sorting at the UI limit of 25 returned 87 matches. All 24 timed requests passed with median 283 ms and p95 357 ms (bench:financial-reads -- --search). The cause remains unconfirmed. The subsequent complete Chrome run passed with seven invoice list requests (median 312 ms, maximum 2,158 ms) and seven exception list requests (median 285 ms, maximum 2,037 ms). Monitor tail latency under load. The timeout was left unchanged. The final UI copy change distinguishes unavailable records from loading and offers read-specific recovery. This change is covered by the controlled Chrome 503 test.

## Verification

- Backend TypeScript and frontend production builds passed. Vite flagged future native loader compatibility with __dirname. Frontend lint exited successfully with 19 warnings.
- Backend unit tests passed 56/56. Seven Chrome frontend integration tests passed with controlled API responses, including precision, stale reads, conflicts, expired sessions and empty reports.
- Guarded PostgreSQL tests passed 39/39 in 253.62 seconds. Coverage included missing authentication, session expiry, CSRF, insufficient grants, an equally privileged analyst in a separate empty workspace, read/write/export isolation, a one-paise mismatch and concurrent resolution. Two competing writes produced one success and one conflict, one resolution audit event and no disputed allocation. Unit tests also covered CSV formula neutralization and oversized download rejection.
- Installed Chrome completed the live workflow using synthetic CSV uploads, authenticated imports, reconciliation, evidence inspection, findings, resolution, refresh, download and comparison with persisted data. The browser also exercised isolation, mobile layout and retry after a failed request.

### Browser evidence

The two invoices totaled ₹95,356.25. Three transactions comprised ₹95,355.25 in debits and ₹100.00 in credits. The matched allocation was ₹1,250.50. The disputed ₹94,105.75 invoice had a ₹94,104.75 debit. After resolution the signed difference remained −₹1.00, identified discrepancies remained ₹1.00 and unresolved mismatch value became ₹0.00. PostgreSQL showed one resolution audit event and zero allocations on the disputed result.

[Import](performance/phase7c/preview.png) · [Validation](performance/phase7c/validation.png) · [Results](performance/phase7c/reconciliation-results.png) · [Evidence](performance/phase7c/reconciliation-evidence.png) · [Cases](performance/phase7c/exceptions.png) · [Investigation](performance/phase7c/investigation.png)

![Resolution history](performance/phase7c/resolution.png)

![Run report](performance/phase7c/report.png)

[Print layout](performance/phase7c/print-summary.png) · [Mobile report](performance/phase7c/report-mobile.png) · [Workspace isolation](performance/phase7c/isolation.png) · [Network recovery](performance/phase7c/network-recovery.png)

See the [startup guide](../README.md) and [backend verification commands](../backend/README.md). Run guarded database tests before the browser and benchmarks because session fixtures change during testing.
