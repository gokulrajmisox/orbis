# ORBIS API • /api/v1

## Settings and directory (Phase 7D)

GET /me now includes the current motion preference. GET /me/preferences and PATCH /me/preferences read and save versioned preferences for the signed-in membership. The workspace exposes motion only.

Use /directory/vendors or /directory/accounts relative to /api/v1. GET accepts search (literal substring up to 100 characters) and page from 1. Admin and analyst see 25 items per page and a more flag. Records carry id, name, code, version, active and last_four on accounts. POST requires name and code plus lastFour for accounts. Codes use 1–32 letters, digits, hyphens or underscores and start with a letter or digit. New codes are uppercased. Account names and codes allow at most four digits each. PATCH requires id, version, name and active. Both mutations require admin, session, approved Origin and X-CSRF-Token. Both return id and version. Duplicate codes and stale versions return 409. The API has no directory deletion or code reassignment route. Inactive entries are excluded from new import validation.

## Investigations and reports (Phase 7C)

These routes take precedence over earlier read contracts and proposals below. All use the active workspace in the authenticated session. Amounts are integer paise encoded as strings. Pages start at 1, with a default limit of 50 and maximum of 100. Dates use YYYY-MM-DD inclusive bounds.

| Route | Input | Result |
|---|---|---|
| GET /exceptions | search, type, status, from/to on creation, runId, exceptionId, page, limit, sort (date, exposure, severity, type), order (asc, desc) | items, total, page, limit, pages. Each item includes version, state, result_status, linked evidence, amount_delta and available source amounts |
| GET /exceptions/:id/history | page, limit | Current state and version with paged findings and transitions |
| POST /exceptions/:id/review | JSON action, version, reason, requestKey (fresh UUID) | 200 with state and incremented version |
| GET /reports/summary | from/to on run cutoff, accountId, runId, historyPage, vendor, type, status, page, limit | Selected completed run, available history, totals and paged evidence. Defaults to the newest eligible run |
| GET /reports/export | Same filters with required runId | UTF-8 CSV attachment across all result pages. Requires export permission and rejects over 2,000 rows with 422 |
| GET /reports | Existing run summary filters | Paginated completed runs |

Use type values amount_mismatch, duplicate_invoice, missing_payment, unmatched_transaction, pending or manual_review. Status selects investigation state independently of the matching result. Vendor matches literal name or code. The report uses distinct primary invoice and bank records within one run. See [calculation rules](PHASE_7C_REPORT.md).

Review requires an allowed Origin, session, X-CSRF-Token and both write and review permissions. Send action under_review from open or reopened, resolved from under_review, or reopened from resolved or legacy reviewed. Action note preserves state. Every action requires 3–1,000 trimmed characters and resolution requires at least 15 with a letter. Reload history after a lost response or 409 before deciding whether to submit again. No action adjusts financial records.

Expect 400 for invalid inputs, 401 for missing or expired authentication, 403 for rejected permissions or request protections, 404 for unavailable cases or selected runs, and 409 for conflicting versions, duplicate keys or invalid transitions.

## Implemented CSV endpoints • Phase 5

This section takes precedence over the original proposal below. POST /auth/login with email and password establishes the HTTP-only session. GET /me returns current permissions and csrfToken. The active workspace comes exclusively from that session. All import routes require an active admin or analyst. Send an allowed Origin and X-CSRF-Token on every mutation including DELETE. Use same-origin requests. Errors contain error.code, error.message and error.requestId. The server also returns x-request-id and no-store.

| Method and route | Request | Successful result |
|---|---|---|
| POST /imports | multipart field file, query kind=invoices or kind=statement with account (UUID), from and to | 200 receipt with preview, issues and duplicate flag on replay |
| GET /imports | page from 1 | items newest first, 50 per page, more and accounts |
| GET /imports/:id | optional page for issues | receipt and preview, including processing state |
| GET /imports/:id/preview | optional page | same response as detail |
| GET /imports/:id/errors | page from 1 | issues with row, field, code and message, plus total |
| PATCH /imports/:id/mapping | JSON version and mapping from canonical names to unique zero-based header indexes | revalidated receipt and fresh preview.version |
| POST /imports/:id/confirm | JSON version, complete boolean for statements and acceptDuplicates=true for flagged invoices | 200 confirmed receipt or 202 processing for large files |
| DELETE /imports/:id | JSON version | 200 expired receipt for a draft |

Use preview.version from the last reviewed response. The filename, digest (checksum), kind, row count, status, errors, coverage and timestamps accompany the receipt. Preview fields include headers, fields, mapping, values, normalized, warnings and warningCount. Monetary values in normalized records are decimal strings in paise. Poll a processing job with GET detail. A failed job returns to ready with processingError while this instance retains the failure. Recheck history after restart. Synchronous failures return 400/413/415/422 for bad inputs, 401 for absent or expired session, 403 for rejected grants, origin or CSRF, 404 for missing or foreign drafts, 409 for conflicts, 429 for rate limiting and 5xx for service failures. No general retry endpoint or caller-selected idempotency key. Import digest, version and the locked confirmation receipt implement idempotency. See [financial rules](FILE_INGESTION.md).

## Historical proposal • future endpoints are not implemented

## Implemented reconciliation operations — Phase 6B

All routes below are relative to `/api/v1`. They use the active server-managed session and workspace. POST requires an admin or analyst, same-origin request and `X-CSRF-Token`. Request keys are `invoiceImport`, `statementImport`, and optional UUID `requestKey` (generated by the server if omitted). `cutoff` is frozen to the confirmed statement import's `coverage_to`; the latest immutable `exact-v1` workspace rule is selected, or a version 1 rule with zero amount tolerance and a five-day date window is created transactionally. Repeating the request key with a different import pair returns 409. Repeating the same import pair returns its existing run.

| Method and route | Request | Success |
|---|---|---|
| POST `/reconciliation/runs` | `{ "invoiceImport":"<uuid>", "statementImport":"<uuid>", "requestKey":"<uuid>" }` | 202 `{ "run": { id, invoiceImport, statementImport, engine, requestKey, status, createdAt, startedAt, finishedAt, attempts, failureCode } }` |
| GET `/reconciliation/runs?page=1&limit=50&status=completed` | Optional page, limit 1–100, status queued/running/completed/failed | 200 `{ items, page, limit }` |
| GET `/reconciliation/runs/:id` | Run UUID | 200 `{ run }`; a queued or stale run can be safely re-enqueued |
| GET `/reconciliation/runs/:id/results?page=1&limit=50` | Run UUID and optional page | 200 `{ status, items, page, limit }`; amounts are decimal integer strings in paise |

Only confirmed invoice and statement imports in the caller's workspace are accepted. Statement coverage end is the run cutoff. Results, exceptions, exact matched allocations and completed state publish atomically. Current outcomes are `matched`, `amount_mismatch`, `duplicate`, `missing_payment`, `pending`, `unmatched`, and `manual_review`. Caller-selected rules/cutoff, explicit retry/cancel, and global result search remain unimplemented.

## Live financial read additions — Phase 7B

The Overview response now includes a ledger object with matched, matchedAmount, unresolved and unresolvedAmount. Counts partition the invoice population by each invoice's most recent completed result (finished_at then result ID descending). Date filters restrict invoice issue dates. A missing result counts as unresolved. The top-level matchedInvoices and matchedInvoiceAmount refer to distinct invoices matched by the single latest completed run within the cutoff bounds, limited to that invoice population. matchedPaymentVolume remains the allocated payment amount for the selected run. Never sum these amounts together.

Both lists support literal, case-insensitive substring search. The invoice list includes allocated_amount for its current matched result. Transaction pages also return accounts (id, label, last_four) for the filter. History in both detail responses uses the same completion ordering as the lists. Permissions for these records are subject to existing restrictive RLS policies. The live workspace presents an access notice to members without write permission so hidden rows are not mistaken for a zero balance.

## Implemented financial read APIs — Phase 7A

All routes are authenticated, use the session's active workspace, set transaction-local RLS context, and return `Cache-Control: no-store`. There is no client workspace selector. Money fields are decimal integer strings in paise; nullable comparisons remain `null`. Lists return `{ items, total, page, limit, pages }` and stable ID tie-breaks. Page size defaults to 50 and is capped at 100. Empty lists return `items: []` and `total: 0`.

| Method and route | Query | Success |
|---|---|---|
| GET `/overview?from=YYYY-MM-DD&to=YYYY-MM-DD` | Optional invoice/transaction date bounds and latest completed run cutoff bounds | Persisted invoice totals, gross bank transaction total plus separate debit/credit totals, unresolved invoice totals, latest-run outcomes and allocated volume, open exception exposure, and five recent imports/runs. Historical runs are not summed together. |
| GET `/invoices?page=1&limit=50&search=...&status=matched&from=...&to=...&sort=date&order=desc` | Search, latest completed classification, issue-date range, stable sort (`date`, `amount`, `number`, `vendor`) | Invoice, vendor, source import IDs, exact amount and dates. |
| GET `/invoices/:id` | Invoice UUID | Workspace-scoped invoice, vendor, exact recorded allocation, source filename/row and historical result evidence with run ID, transaction reference, difference and reason. |
| GET `/transactions?page=1&limit=50&search=...&status=unmatched&direction=debit&accountId=<uuid>&from=...&to=...&sort=date&order=desc` | Search, latest completed classification, direction (`debit`/`credit`), authorized bank account, posted-date range, stable sort (`date`, `amount`, `reference`) | Bank transaction, optional vendor, source import/account label, exact amount/direction, latest persisted classification and matched invoice number where available. |
| GET `/transactions/:id` | Transaction UUID | Workspace-scoped transaction, vendor, source file/row, bank account label and historical result evidence with run ID, invoice number, exact difference and reason. |
| GET `/exceptions?page=1&limit=50&search=...&status=open&type=amount_mismatch&from=...&to=...&runId=<uuid>` | Persisted state (`open`/`reviewed`), type, date, run and reference search | Exception plus persisted result evidence and nullable related invoice/transaction values. |
| GET `/reports?page=1&limit=50&from=...&to=...` | Reconciliation run cutoff period | One summary per completed run, with invoice and transaction counts separately and discrepancy totals in paise. Each run is counted once. |

Read APIs use one PostgreSQL statement per request with correlated aggregate/list projections and joined detail fields; there are no per-row network queries. Invoice status and transaction status use the newest completed result per record. Overview matched volume is restricted to its one latest completed run to avoid historical allocation duplication; invoice totals, transaction totals and allocation totals remain separate measures. Invoice detail allocation is limited to allocations in the latest completed matched result. `direction` filtering is applied by PostgreSQL. Migration `202612250001_financial_read_indexes` adds workspace/date/id indexes for invoice issue dates and transaction posting dates, justified by the date-sorted ledger access plans. The restricted runtime role remains the application connection; all money values cross the API as decimal integer strings in paise. Development/test-only `Server-Timing` reports pool acquisition, database statement and total server duration; test access requires the guarded approval flag and production does not emit it.

## Shared operation rules

All paths relative to base. Same-origin HTTPS JSON except multipart upload, login redirects and CSV. P public, M active session member, W admin/analyst, R admin/analyst/reviewer, A admin, X admin/analyst export grant. Every non-P operation checks session, current membership and object workspace. No client workspace override. Require CSRF token and same Origin for authenticated mutations. UUID path IDs. Reject unknown keys. Dash means no body or query. Query fields optional unless marked !. Except the two OIDC handshake routes, every GET safe and repeatable, no request body.

L = page (1+), pageSize (1..100, default 20), sort and order asc/desc, stable id tie-break, nulls last. Page<T> = {items:T[],page,pageSize,total}, plus runId for scoped snapshots. Default createdAt descending unless specified. S = optional runId, latest completed by default. Empty workspace returns empty lists and overview.available=false, no fabricated metrics. Explicit noncompleted snapshot 409. q is trimmed case-insensitive literal search up to 128 chars. Financial tables include unfiltered snapshot summary and tab counts independently of page. Monetary strings are integer paise, ISO dates, UTC RFC3339 instants. Null unavailable. Use decimal strings for quantities.

Common errors on applicable operations: 400 invalid field/query, 401 expired session, 403 permission/CSRF, 404 absent or foreign resource, 409 state or version conflict, 413 limit, 415 unsupported media, 422 semantic error, 429 throttled with Retry-After, 500 redacted internal, 503 unavailable. K = mandatory Idempotency-Key UUID scoped to actor/action, normalized payload digest and stored receipt, same key different payload 409. V = required version body, compare and increment atomically, stale 409, refetch before retry. K replay checked before V. Natural PUT/mark actions set desired state. No retries of unknown mutations without their original key.

## Session and workspace

|Method path and purpose|Grant|Body / query|Success|Special failures and replay|
|---|---|---|---|---|
|GET /auth/login • start OIDC|P|– / returnTo (allowlisted app path)|302 provider redirect|400 invalid return. Fresh challenge each visit, no financial effects|
|GET /auth/callback • redeem|P|– / code!, state!|303 app, Set-Cookie|401 invalid nonce, state or code. Single-use callback only|
|POST /auth/logout • revoke|M|– / –|204 empty|Expired session also 204. Repeat safe|
|GET /me • bootstrap|M|– / –|200 {id,name,email,workspaceId,role,permissions,csrfToken,workspaces:[{id,name}]}|403 no membership|
|POST /me/workspace • switch|M|{workspaceId} / –|200 same as me, rotated cookie|403 inactive target. Refetch me after uncertain response|
|GET /me/preferences • display options|M|– / –|200 Prefs|Defaults if absent|
|PATCH /me/preferences • save|M|V + changed Prefs fields / –|200 Prefs|409 stale, 422 invalid choice|
|GET /settings/reconciliation • rules|M|– / –|200 Rule|404 unconfigured|
|PUT /settings/reconciliation • new version|A|K,V + complete editable Rule fields / –|201 Rule|409 stale, 422 unsupported policy|
|GET /settings/reconciliation/history • versions|A|– / L|200 Page<Rule>|400 invalid sort|

Prefs = version, motion, dateFormat, collapsed, high, completion, digest (disabled until delivery exists). Rule = id, version, tolerancePaise, windowDays, requireReference, holdDuplicates, policy, createdAt. Only tolerancePaise and windowDays editable. See [dictionary](DATABASE_SCHEMA.md) for enums and bounds. Workspace selection starts with an active provisioned membership, deterministic first by id, no public provisioning.

## Imports and execution

|Method path and purpose|Grant|Body / query|Success|Special failures and replay|
|---|---|---|---|---|
|POST /imports • submit|W|multipart file, kind, statement requires accountId, coverageFrom, coverageTo / –|202 Import or 200 existing|413/415, 409 metadata conflict. Digest dedupe|
|GET /imports • resume intake|W|– / L,kind,status|200 Page<Import>|400 bad status|
|GET /imports/:id • poll|W|– / –|200 Import|404|
|POST /imports/:id/retry • reparse|W|K + {} / –|202 Import|409 unless failed with original available and attempts below three|
|GET /imports/:id/preview • parsed sample|W|– / –|200 {columns,rows:[{rowNo,values}],truncated}|409 not parsed, 410 expired|
|GET /imports/:id/errors • diagnostics|W|– / L,code,rowNo|200 Page<{rowNo,field,code,message}> + truncated,errorCount|400 invalid row|
|POST /imports/:id/confirm • commit|W|{complete:false} for invoices, explicit boolean for statement / –|200 Import|409 changed attestation or wrong stage, 422 invalid rows. Natural import identity|
|POST /reconciliation/runs • enqueue|W|K + {invoiceImportId,statementImportId,ruleId,cutoff} / –|202 Run or 200 existing|409 active different job or unconfirmed, 422 dates. Unique input tuple also dedupes|
|POST /reconciliation/runs/:id/retry • explicit recovery|W|K + {} / –|202 Run|409 unless failed, no active competing job and attempts below three. Same key replays receipt|
|GET /reconciliation/runs • history|M|– / L,status|200 Page<Run>|400 invalid status|
|GET /reconciliation/runs/:id • poll|M|– / –|200 Run|404, failed job is a valid response|
|GET /reconciliation/results • compare|M|– / S,L,q,status,includePending|200 Page<Result> + counts|400 invalid filter. Default 12, absolute delta desc, pending hidden unless explicit|
|GET /reconciliation/results/:id • evidence|M|– / –|200 Result with evidence|404 unpublished|

Import = id, kind, filename, bytes, accountId?, coverageFrom?, coverageTo?, complete, status, rows, errors, confirmedAt?, attempts. Run = id, status, invoiceFile, statementFile, ruleId, cutoff, startedAt?, finishedAt?, durationSec?, runBy, attempts, records?, matched?, pending?, exceptions?, failureCode?. Counts null until published. Result = id, runId, status, invoice?, transaction?, original?, amountDeltaPaise?, dateDelta?, evidence:{reasons,groupKey?,candidateCount,sourceRows,ruleId}. No confidence. q matches invoice, vendor, counterparty, reference and description. Sort record/vendor/invoice/payment/delta/status/createdAt.

## Ledger and investigation

|Method path and purpose|Grant|Body / query|Success|Special failures and replay|
|---|---|---|---|---|
|GET /vendors • options|M|– / L,q|200 Page<{id,code,name,category,terms,descriptor}>|400 bad query|
|GET /accounts • options|M|– / L,q|200 Page<{id,code,label,lastFour,currency}>|400 bad query|
|GET /invoices • ledger|M|– / S,L,q,status,vendorId|200 Page<Invoice> + counts, total/open/paid/overdue Paise sums excluding copies|400 bad status. Default 14, issueDate desc|
|GET /invoices/:id • drawer|M|– / S|200 Invoice + lineItems, linkedTransaction?, original?|404 outside snapshot|
|GET /transactions • ledger|M|– / S,L,q,status,direction,accountId|200 Page<Transaction> + counts,debitsPaise,creditsPaise|400 invalid direction. Default 14, date desc|
|GET /transactions/:id • drawer|M|– / S|200 Transaction + linkedInvoice?|404 outside snapshot|
|GET /search • palette|M|– / S,q!|200 {invoices,transactions,exceptions} capped 5/4/3 display hits {id,label,detail}|400 blank|
|GET /exceptions • queue|M|– / S,L,q,type,severity,state|200 Page<Case> + counts,reviewed,totalCases|400 invalid filter. Default 12, detectedAt desc|
|GET /exceptions/:id • evidence|M|– / –|200 Case + Result, explanation,suggestedAction,signals|404|
|PATCH /exceptions/:id/review • set state|R|K,V + {state} / –|200 Case|409 stale, unchanged state no history event|
|POST /exceptions/bulk-review • visible IDs|R|K + {items:[{id,version}],state} / –|200 {items:Case[]}|1..100 distinct same-run IDs, all or none, 409 stale|
|GET /exceptions/:id/notes • history|M|– / L|200 Page<Note>|404|
|POST /exceptions/:id/notes • append|R|K + {body} / –|201 Note|422 blank or >4000|
|GET /exceptions/:id/history • transitions|M|– / L|200 Page<{actor,beforeState,afterState,version,createdAt}>|404|
|GET /audit • accountable actions|A|– / L,action,targetId,from,to|200 Page<{id,actor,action,targetType,targetId,outcome,createdAt}>|400 invalid UTC interval [from,to)|

Invoice = id, number, vendorId, vendor, category?, issueDate, dueDate, amountPaise, currency, status, terms?, poNumber?, reconStatus, transactionId?, duplicateOf?. Items = description, quantity, unitPricePaise. Transaction = id, reference, date, description, direction, amountPaise, currency, accountId, account, counterparty?, invoiceId?, invoiceNumber?, reconStatus. Shallow links only. Case = id, runId, type, severity, title, exposurePaise?, detectedAt, state, version, invoice?, transaction?, relatedInvoice?. Note = id, author, body, createdAt.

Invoice q searches number/vendor/PO/category, sort number/vendor/issueDate/dueDate/amount/status. Transaction q searches reference/description/counterparty/account, sort reference/date/counterparty/description/direction/amount/status. Exception q searches id/title/vendor/counterparty, sort id/type/severity/amount/detectedAt/state. Result and transaction status use reconciliation enums, invoice status uses business enum. Other L lists sort createdAt or id. All lists include id tie-break.

## Reporting and alerts

|Method path and purpose|Grant|Body / query|Success|Special failures and replay|
|---|---|---|---|---|
|GET /overview • cards|M|– / S|200 {available,runId,metrics,trends}|409 unpublished|
|GET /analytics/activity • chart|M|– / S,weeks=12 or 26 default 26|200 {runId,points:[{week,matched,unmatched,volumePaise,coverage}]}|400 invalid weeks|
|GET /reports/summary • close|M|– / S|200 overview + breakdown:[{type,count,exposurePaise,unknown}],completedRuns|409 unpublished|
|GET /exports/:resource.csv • full filtered download|X|– / corresponding list query except pagination|200 text/csv attachment|404 unknown resource, 409 unpublished, audited per download|
|GET /notifications • inbox|M|– / L,unread|200 Page<{id,title,body,at,to,unread}> + unreadCount|400 invalid flag|
|PATCH /notifications/:id/read • acknowledge|M|– / –|204|404 foreign recipient. Repeat safe|
|POST /notifications/read-all • acknowledge through cutoff|M|{through:UTC instant} / –|204|422 future cutoff. Repeat safe|

Export resources invoices, transactions, reconciliation (results filters), exceptions, runs and summary (S only). Preserve existing column order except replace confidence with evidence reason. Exact decimal rupees, blank nulls. Metrics = totalInvoices, eligible, reconciled, matchRate:{numerator,denominator} or null, outstandingPaise, unmatchedTransactions, discrepancies, discrepancyPaise, duplicates, duplicatePaise, volumePaise, exposurePaise, unknownExposureCount. Trends provide current/prior counts or null. [Definitions](RECONCILIATION_ENGINE.md) govern all projections.

## Examples and synchronization

POST runs with Idempotency-Key header, then poll returned id. Example request:

~~~json
{"invoiceImportId":"d5733448-7ca4-40e5-a216-147171db8520","statementImportId":"e4e64291-f998-4e74-b396-ed155928c637","ruleId":"7e70752b-acce-468c-913a-7419520d37b0","cutoff":"2026-12-16"}
~~~

202 receipt:

~~~json
{"id":"8bb392cd-0392-4767-bf08-19bbfc1ba8bf","status":"queued","invoiceFile":"ap.csv","statementFile":"bank.csv","ruleId":"7e70752b-acce-468c-913a-7419520d37b0","cutoff":"2026-12-16","runBy":"Analyst","attempts":0,"startedAt":null,"finishedAt":null,"durationSec":null,"records":null,"matched":null,"pending":null,"exceptions":null,"failureCode":null}
~~~

422 error envelope:

~~~json
{"error":{"code":"INVALID_DATE","message":"Use a valid calendar date","fields":[{"rowNo":4,"field":"due_date"}],"requestId":"req-17"}}
~~~

Future OpenAPI 3.0.3 document: servers /api/v1, operationId by module and verb, cookie apiKey security plus CSRF header on writes, public overrides, shared Page, Error, Money (string pattern ^-?(0|[1-9][0-9]*)$), nullable fields, binary multipart and CSV responses. Register Swagger before routes. Author trusted Fastify JSON Schemas, normalize draft-07 null unions to OAS nullable and validate emitted document. Generate openapi-typescript types for repository adapters, never expose Prisma objects. CI regenerates, rejects unexplained diff, compiles consumers and exercises examples against response schemas. Version breaking changes separately.
