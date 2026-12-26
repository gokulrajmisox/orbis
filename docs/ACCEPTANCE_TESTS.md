# Synthetic acceptance plan • unexecuted

Use disposable local workspaces A and B, synthetic V01, account A1, analyst and reviewer. Defaults per independent case: invoice I1 ₹100 issued Nov 1 due Nov 30 2026, FT1 debit Nov 30 with I1 and V01, INR, complete attested Nov 1–Dec 16, cutoff Dec 16, exact-v1 zero tolerance ±5 days. Use unrelated controls where needed to keep both files nonempty. Counts below exclude controls. Amount examples in rupees, assert persisted paise. P = atomically publish completed run, evidence, audit and eligible alerts. One exception per flagged result, none for matched/pending. No allocation unless explicitly stated. Check both endpoints and database.

|ID and input|Precondition or variation|Expected output|Database effect|Fail if|
|---|---|---|---|---|
|01 FT1 100|Defaults|matched, deltas 0 and 0|P, one allocation 10000|Any exception or duplicate allocation|
|02 FT1 99.99|Defaults|amount_mismatch, delta -1 paise|P, case exposure 1|Rounded or settled|
|03 FT1 110|Defaults|amount_mismatch +1000 paise|P, exposure 1000|Negative exposure|
|04 No FT1|Complete, unrelated identified debit for another vendor only|missing_payment|P, case 10000, null deltas|Zero delta invented|
|05 No FT1|Due Dec 20|pending|P, pending row only|Exception or included in eligible|
|06 No FT1|Coverage starts Nov 15 or unattested|pending insufficient evidence|P, coverage reason|Missing payment|
|07 Identical I1 twice|One FT1|Original matched, copy duplicate|P, two invoices retained, one allocation and linked case|Double payable|
|08 Same I1 different totals|One FT1|manual_review for both invoices and debit|P, three cases, shared key|Arbitrary winner|
|09 Debit 100 no invoice token|Same vendor, plausible amount|manual_review|P, source-level cases|Matched by amount|
|10 Extra debit other vendor|I1 already matched|unmatched extra|P, original allocation, one orphan case|Extra applied|
|11 Same bytes twice|Same kind and metadata, simultaneous confirms|Same import ID|One import and one row set|Repeated financial rows|
|12 Same bytes different account|Original confirmed|409|Original unchanged|Relabeled provenance|
|13 Amount 1.001, 1e3 or 0|One bad row each|Rejected with row and field|Diagnostics, no ledger writes|Silent rounding or partial import|
|14 Date 2026-02-29|Invalid Gregorian day|Rejected|Import error only beyond receipt|Date rolls forward|
|15 USD statement|INR account|Rejected currency|No confirmed rows|Implicit conversion|
|16 Two I1 debits 60+40|Split references|manual_review|P, three cases|Automatic settlement|
|17 One debit for I1 and I2|100+70, tokens identify both|manual_review|P, three cases|Greedy assignment|
|18 Credit or identified TDS|I1 referenced|manual_review|P, evidence, no allocation|Automatic netting|
|19 Same run twice|Concurrent keys, same tuple|Same run ID|One P, one allocation|Double publish|
|20 Different runs race|Same workspace, first still active|Second 409|Only one active job|Two active jobs|
|21 Inject failure after allocations|Before completion commit|Failed job, prior snapshot visible|Rollback results/cases/alerts, separate failure receipt|Partial publication|
|22 Stale runner resumes|Lease reclaimed|Old attempt rejected|Only current attempt publishes|Outdated worker wins|
|23 Foreign ID in detail, bulk or export|A session, B records|404, no foreign contents|No business writes, redacted denial|Disclosure or partial bulk|
|24 Engine worked example|100 matched, 80 vs 70, 50 absent, 100 copy, 20 future, unrelated 12|5 invoices, rate 1/3, outstanding 150, exposure 172, volume 100|P, 6 results, 4 cases, 1 allocation|Reports, notification or dashboard disagree|
|25 Review, note, sign out/in|Reviewer, open v1|Reviewed v2 and authored note visible|One transition, one note, audit|Balance changes or state lost|
|26 Stale undo or bulk|One ID changed concurrently|409, reload|No partial writes|Newer review overwritten|
|27 Export formula-like counterparty, quote and leading whitespace|Authorized user, multiple pages, synthetic text fixture|Escaped inert text, full filtered rows|Audit only|Formula execution or truncation|
|28 Viewer exports or writes|Viewer role|403|Denial only|Data downloaded or changed|
|29 No eligible invoices|Pending only plus unrelated debit|Null rate, no divide-by-zero|P, no matched allocations|Shows 0% as measured|
|30 Date boundary|FT1 at +5 then +6 days in separate runs|matched then manual_review|P each, first allocation only|Historical result overwritten|
|31 Missing CSRF on confirm|Valid cookie|403|No ledger change|Write accepted|
|32 Earlier rule reused|New policy after publication|Old evidence unchanged|Distinct version and run|Old figures drift|
|33 Preview fidelity|Two different valid files|Actual respective fields|Two digests, no rows until confirm|Same sample shown|
|34 Nonzero tolerance|50 paise short, tolerance 100 paise|manual_review|P, no write-off|Auto-settled|
|36 Replay failed submission|After case 21, attempts below three|Same failed ID until explicit keyed retry returns 202|One new attempt under same ID, single publication|Implicit retry or two publications|
|35 Cross-session note retry|Identical key and actor|Same receipt, changed payload 409|One note|Duplicate or modified note|

Use Vitest table tests for decisions, property checks for exact sums, deterministic grouping and allocation conservation. Use Fastify injection plus real PostgreSQL for transactions, RLS and races. Playwright covers session redirects, actual uploads, status polling, stale requests, drawer deep links, 12/26-week controls, exports, empty/error/retry states and mobile/desktop reduced/full motion. Compare public scene and workspace captures under stable synthetic data. Do not use customer information.
