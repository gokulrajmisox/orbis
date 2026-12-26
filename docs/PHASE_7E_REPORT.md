# Phase 7E · Performance and reliability

## Method

Local Fastify HTTP on loopback with restricted pooled PostgreSQL on the disposable Neon branch. From backend run `npm run bench:financial-reads -- --search`, `npm run bench:financial-reads`, `npm run bench:financial-reads -- --workflow` and `node dist/scripts/financial-rtt-bench.js` after build. The benchmark authenticates and excludes one warmup per route, then samples three batches of eight sequential requests. Nearest-rank milliseconds. At n=24, p99 is the sample maximum. The first benchmark overlapped the end of a synthetic Chrome workflow. These figures are diagnostic and do not establish production capacity or a service level.

| Read | Scope | n | Failures | p50 | p95 | p99 | DB call p50 | Auth stages p50 |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Invoice search sorted by amount | 90 hits, 25 per page | 24 | 0 | 265 | 342 | 372 | 258 | 0.245 |
| Overview | 65,555 invoices | 24 | 0 | 299 | 334 | 345 | 288 | 0.264 |
| Invoices | 65,555 | 24 | 0 | 224 | 322 | 407 | 214 | 0.238 |
| Transactions | 39,006 | 24 | 0 | 226 | 307 | 308 | 217 | 0.248 |
| Exceptions | 52 | 24 | 0 | 245 | 420 | 504 | 234 | 0.276 |
| Report summary | 6 results | 24 | 0 | 236 | 356 | 409 | 229 | 0.251 |
| Completed runs | 142 | 24 | 0 | 230 | 375 | 382 | 221 | 0.254 |

All 168 timed reads succeeded. Phase 7C warm p95 was 365, 371, 309, 361, 311 and 409 ms for the six non-search routes respectively. Workload and network conditions differ. The Exceptions warmup spent 569 ms in the database call. Its slowest timed request exceeded 500 ms.

## Interpretation

- One fresh connection acquisition took 1,551 ms. Warm pool p50 rounded to 0 ms on every route. Thirty standalone SELECT 1 round trips had p50 200, p95 324 and p99 410 ms with no failed calls. This includes wire, pooler and server overhead. It does not isolate physical network latency.
- The DB call column includes remote transport, identity lookup, session lock, RLS, execution and result transfer. Auth stages combine local token processing and server timing checkpoints through identity and lock. They overlap the database figures. These times exclude password verification. Median backend elapsed time for invoice search was 259 ms, with 258 ms in the database call. Avoid adding overlapping values or subtracting independent percentiles as exact SQL CPU time.
- On the first full browser pass, response-to-frame observations were 9 ms for Overview, 5–26 ms across five invoice list updates, 11–46 ms across four transaction list updates and 36/50 ms for the two details. These are application timing marks, not paint or input-latency guarantees. Four confirmations had median 2,542 ms and maximum 2,914 ms. Three investigation writes had median 993 ms and maximum 1,042 ms.
- Multiple remote round trips remain expensive. Keep persistent workers and use a host near the approved database region. There was no evidence of sustained warm pool contention. No pool expansion, query timeout increase, RLS reduction or financial cache was introduced.

## Failure handling

One historical invoice search timed out during Phase 7C. Repeat searches returned the expected records. The current benchmark exercises the same amount sort with a broader suffix and the UI page size. The underlying historical timeout and intermittent Neon connection failures remain unexplained. Track connection failures separately from query read timeouts and record request IDs and route timings without financial search terms.

The frontend retries an interrupted GET or HTTP 502/504 once after 180 ms within the original 12-second deadline. Cancelled requests, CSV exports and mutations are excluded. Explicit errors remain visible with recovery controls. Server-side import connection recovery is restricted to pre-publication acquisition. A lost mutation response requires checking persisted history. Existing request keys, row versions, workspace locks and unique receipts prevent duplicate publication.

The frontend suite holds an obsolete request during search and workspace changes, verifies only three original workspace reads for the initial, old and current query, confirms stale rows cannot reappear and verifies detail navigation avoids extra list reads. Another test aborts the initial read and requires exactly one retry. The live workflow aborts both attempts before manual retry. Browser cancellation discards stale views and need not cancel a query already running on PostgreSQL.

## Second live Chrome pass

The development-only pool profiler recorded the following milliseconds while the browser used the actual API. Transaction duration spans sending BEGIN through completion of COMMIT or ROLLBACK. It includes transport and intervening application work. Acquisition includes both warm reuse and new TLS connections. The counts reflect different operations and cannot be added together.

| Stage | Samples | p50 | p95 | p99 |
|---|---:|---:|---:|---:|
| Connection acquisition | 174 | 0.085 | 0.835 | 2,283 |
| SQL round trip | 372 | 203 | 379 | 940 |
| BEGIN | 31 | 209 | 315 | 322 |
| COMMIT | 31 | 180 | 319 | 320 |
| Explicit transaction | 31 | 1,458 | 2,992 | 3,005 |

All 31 observed BEGINs had a corresponding COMMIT count. One invalid login was deliberately submitted for the recovery check. Four import confirmations had a median of 2,686 ms and maximum 3,403 ms. Three investigation changes had a median of 957 ms and maximum 964 ms. The browser received the CSV in 222 ms. This mixed workflow shows connection acquisition outliers even though warm pool p95 was under 1 ms. It does not prove the cause of the earlier invoice timeout.
