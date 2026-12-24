# INR accounts payable • exact-v1 proposal

No Flowgrid rules are approved. This design assumes complete replacement snapshots, a single account and currency, no opening partial balances, and one invoice per debit. A run is analysis only. No ERP posting, payment block or money movement.

## Decision procedure

1. Verify authorization, confirmed pair, immutable policy, dates, parser versions and checksum provenance. Reject other currencies at intake. Cutoff is statement end in Asia/Kolkata, no future cutoff. Record coverage attestation.
2. Normalize IDs by trimming and ASCII case folding. Keep punctuation and leading zeros. Use full explicit invoice_reference or unique bounded full invoice token from description. Never substring-match suffixes. Disagreement, multiple tokens or unreliable parsing means review.
3. Group by vendor code and normalized invoice number. Among identical financial copies retain lowest logical row as comparison original, mark later copies duplicate with original link. Conflicting amount, dates or dispute flags route the entire group to review. Same amount and date alone never prove duplication. Repeated bank identifiers are ambiguous, preserve all rows.
4. Index invoices by reference and vendor, bank records by reference. Gather candidates before deciding any pair. Exact reference is mandatory. For unreferenced lines use vendor and amount indexes only to detect possible unresolved relationships. Never auto-match by equal amounts.
5. Verify same workspace, authenticated account scope, INR, debit and same stable vendor code. Missing code or conflicting identity on a referenced line blocks matching. Disputes route to review. Counterparty text alone cannot establish identity.
6. Compute signed delta = debit paise minus invoice paise. Zero qualifies. Nonzero outside tolerance with otherwise unique evidence becomes amount_mismatch. A nonzero amount within tolerance goes to manual_review with variance reason, never silently settle. Default tolerance zero. No percentage or confidence threshold.
7. Compute dateDelta = posted minus due in calendar days. Inclusive absolute window, proposed ±5, and posted >= issue. Out-of-window references require review even at equal amount.
8. Ambiguity overrides provisional decisions. Multiple eligible payments, references to several bills, competing invoices, possible splits, contradictory evidence or weak plausible alternatives without a clear unique pair cause one manual_review result per affected unconsumed source with shared group key. Respect verified exact pairs over unrelated weak amount-only collisions. A bare single short payment is a variance, never infer a partial settlement. Credits, refunds, identified fees, discount or TDS deductions need review. Unknown charge causes remain unknown. No automatic FX, tax, write-off or subset-sum inference.
9. Unrelated debit with no plausible candidate → unmatched. Remaining invoice → missing_payment only when undisputed, uniquely identified, cutoff strictly after due + window, coverage attested complete for all relevant payment channels from issue through cutoff, and no unresolved plausible payment. Unidentified debits that could cover an invoice block absence findings. Where attribution cannot be bounded safely, suppress missing findings for the affected scope. Otherwise pending with explicit reason such as not_due, grace_period or incomplete_coverage.
10. Persist rule ID, engine, source IDs and rows, comparison keys, candidate counts, bounded sample of candidate IDs, group key, coverage, reasons, exact deltas and decision. Generate factual copy from evidence. No probabilities. Proposed severity high for duplicates, medium for other exceptions until approved.
11. Publish atomically per [schema](DATABASE_SCHEMA.md). Stable row order is for display and identical-copy selection only. Never choose a payment winner by order.

|Decision|UI status / exception|Allocation|
|---|---|---|
|Exact|matched / none|Full amount|
|Variance|amount_mismatch / amount_mismatch|None|
|Absent|missing_payment / missing_payment|None|
|Repeat|duplicate / duplicate_invoice|None|
|Orphan|unmatched / unmatched_transaction|None|
|Waiting|pending / none|None|
|Ambiguous|manual_review / manual_review|None|

Extend the existing unions, filter tabs and badge metadata with neutral review treatment. Pending belongs to invoice status and an explicit result filter, excluded from the default completed-results list. Retain invoice business states independently: disputed first, then paid if allocated, then overdue if past due, otherwise open. Duplicate rows remain visible with duplicate badge, excluded from payable sums. Review acknowledges evidence, never settles a bill.

## Complexity and execution

Read indexed import slices in stable batches of 500, no query per row. Build maps of grouped references, vendor keys and debit identities. With n invoices, m transactions and L input characters, expected grouping time O(n+m+L), stable ordering O((n+m) log(n+m)), space O(n+m+L). Cap expanded candidate evidence at 10 per source. Represent large ambiguous buckets once by key and count, propagate blocked flags by group, avoid quadratic joins and unrestricted regex. Excessively complex input fails closed. Future grouped settlement requires a revised allocation schema and sum locks.

~~~mermaid
sequenceDiagram
  participant UI
  participant API
  participant DB
  participant Worker
  UI->>API: Confirm each real import
  API->>DB: Lock, validate, commit source rows
  UI->>API: Submit pair and policy with key
  API->>DB: Deduplicate and enqueue
  API-->>UI: 202 runId
  Worker->>DB: Claim lease, read pinned inputs
  Worker->>Worker: Group, classify, verify conservation
  Worker->>DB: Publish results, allocations, cases, alerts atomically
  UI->>API: Poll run
  API-->>UI: Completed snapshot and counts
~~~

## Metric contract

Resolve one completed run per workspace (default latest finished_at, then id descending). Pin runId across responses. No completed run → empty datasets and unavailable metrics. History lists each run independently. All counts below are before UI filters. No adding snapshots together. Reporting period is that input snapshot through cutoff. Reviews leave original detection figures unchanged.

|Metric|Formula|
|---|---|
|Total invoices|All invoice source rows including flagged copies. Also expose distinct eligible count|
|Eligible|Invoice-bearing results excluding duplicate and pending, including manual review|
|Reconciled|Count matched pairs|
|Rate|matched / eligible. Return numerator and denominator, null rate when denominator zero. Display percent rounded half-up to 2 decimals via integer arithmetic|
|Outstanding|Sum invoice amount minus accepted allocations across nonduplicate invoices including pending and disputed. Label provisional where variances or ambiguities exist. This is unallocated invoice value, not certified AP|
|Unmatched transactions|Count unmatched only, exclude review credits|
|Discrepancies|Count amount_mismatch and sum absolute deltas|
|Duplicates|Count duplicate and sum flagged copy amounts only|
|Volume|Sum accepted allocations once|
|Exposure|Sum known per-case amounts: absolute variance, missing invoice face, duplicate copy face, orphan debit face. Manual review unknown null, report unknown count separately. Gross flagged value, not loss or net exposure|
|Run counts|records = result rows including pending. matched + pending + exception count = records. Also report input row counts independently|

Weekly points: 12 or 26 Monday-start weeks ending in cutoff week, truncate current week at cutoff. Group matched and unmatched by posting date, volume by matched posting date. Unmatched means orphan debits only. Return null for weeks outside supplied coverage and mark partial weeks. Summary volume covers the full snapshot, label chart range separately. Trends compare adjacent 30-day windows ending cutoff, invoice issue dates and transaction posting dates respectively. Return null for incomplete windows or zero prior count. Derive summaries, reports, run receipts and notification bodies from one grouped result query with allocations preaggregated, separate note joins and explicit zero handling.

Example in rupees: matched 100, variance 80 paid 70, missing 50, duplicate 100, pending 20, orphan 12. Five invoice rows, eligible three, matched one (33.33%), outstanding 150, volume 100, four exceptions, exposure 172. Six result rows, no double counting.
