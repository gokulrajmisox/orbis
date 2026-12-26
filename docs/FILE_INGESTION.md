# CSV ingestion • Phase 5

This section is the implemented contract. The original planning notes below remain for historical context. Use the [import endpoints](API_CONTRACT.md) and the [synthetic files](../tests/fixtures/) to test.

Choose **Import CSV** in the demo workspace. Sign in as a provisioned analyst or administrator. Choose invoices or a bank statement, select a file or drop it onto the picker, and choose **Upload and preview**. For a statement, select the account and declare the actual inclusive coverage dates. Inspect the preview, correct any ambiguous columns and choose **Apply mapping**. Correct invalid values in the original file and upload the corrected copy. Confirm only after review. A preview alone creates no ledger entries.

## Current input rules

- One UTF-8 CSV, optional BOM, comma separated, LF or CRLF, doubled quotes inside quoted fields. No XLSX, PDF, OCR or fallback decoding. Simple filename ending in .csv without directory components. Maximum 10 MiB, 10,000 data records, 32 columns, parser record limit 16,384 and field limit 2,048 JS string units. Nonempty headers up to 128 units. No inconsistent widths or blank records. Source record numbers start at 2 regardless of quoted line breaks.
- Trim surrounding cell whitespace. Keep identifiers as strings. Invoice and bank line IDs are 1–128 characters and cannot begin with formula operators. Dates must be real YYYY-MM-DD calendar dates. INR only. Positive decimal rupees with 1–12 whole digits and zero to two fractional digits, no grouping, rounding or exponents. The server converts via bigint, sends paise as strings and inserts BIGINT.
- Invoices need invoice_number, issue_date, due_date, amount, currency and a preconfigured vendor identified by vendor_code or an exact unambiguous vendor_name. Both must agree if present. Due date cannot precede issue date. Optional po_number, category, terms and disputed (true/false, default false). No line-item inference, vendor creation or merging.
- Statements need reference, date, description and currency plus one amount mode. Map positive amount and direction (debit or credit), or debit/credit columns with exactly one populated per row, or explicitly map signed_amount (minus means debit, plus or unsigned means credit). Zero is invalid even as a second populated cell. Optional invoice_reference, vendor_code, counterparty and account code. Supplied account code must match the selected workspace account. All dates must fall inside the declared period. The separate completeness attestation defaults to false.
- Headers ignore case, spaces, dots, underscores, slashes, # and hyphens. Invoice No, Invoice ID, Supplier, Vendor, Invoice Date, Total, Invoice Amount, Reference, Transaction ID, Date, Narration, Withdrawal and Deposit are examples. See [alias registry](../backend/src/modules/imports/csv.ts). Ambiguous suggestions require manual review. Extra unmapped fields do not enter the ledger. The first 50 parsed source rows remain visible, including unmapped cells. Never include unnecessary personal information.

## Evidence, conflicts and recovery

Parsing and validation occur before staging. Structurally invalid files receive errors immediately. Ready or rejected drafts persist private original bytes in PostgreSQL. The preview pins a version, mapping, normalized record signature and SHA-256 source checksum. Remapping revalidates every row and replaces the diagnostics. Up to 1,000 errors are stored with a full count. No partial acceptance. The first 50 duplicate invoice warnings are shown with a total. Identical vendor and normalized invoice numbers inside a file require explicit acknowledgement and remain separate evidence. Existing ledger conflicts block publication. Repeated bank references on one account and overlapping statement intervals block confirmation even when completeness is false. No matching or settlement is attempted.

Reopening identical bytes, including renamed files, returns the existing receipt within the workspace. A conflicting file type, account or period requires review. Discarding an unconfirmed draft expires it and removes its source, preview and errors. Reupload can reuse the expired identity with a fresh version. Confirmed history is immutable. A transaction rechecks identity and permissions, serializes workspace publication and inserts batches of at most 1,000. A failed transaction leaves the draft available. Over 1,000 rows, the process runs one background transaction per accepted job with bounded concurrency. Poll the receipt. If the service restarts before commit, reopen the ready draft and retry. Check history after a timeout.

On confirmation raw bytes are removed. The immutable header, checksum, first 50 source rows, accepted mapping, actor, receipt, audit events and normalized ledger rows persist. Unconfirmed drafts currently remain until discarded or confirmed. No scheduled purge or external storage. Establish retention, backup and deletion policy before production.

---

## Historical Phase 3 proposal • superseded

All limits, headers and retention periods require approval. One import is one workspace, kind and immutable byte stream. One run compares two full snapshots of the same AP population and one account. No external file processing or AI.

## v1 wire templates

UTF-8 (optional initial BOM), comma, double-quoted fields with doubled embedded quotes, LF or CRLF. First logical record is the header. Trim surrounding header spaces, require exact case and unique names in any order. Reject unknown, absent required or repeated columns, uneven widths, invalid encoding, NUL, embedded controls and empty datasets. Ignore trailing blank lines only. Preserve raw bytes and identifiers including leading zeros. Logical row 2 is the first data record, even with quoted fields. Limits per file: 10 MiB streamed, 25,000 data rows, 16 columns, 16 KiB per record, 2,048 characters per field. Stop on limit breach.

### invoices

Required invoice_number, vendor_code, issue_date, due_date, amount, currency. Optional po_number, terms, category, disputed (true/false, default false). One row per invoice, no inferred items. Resolve vendor_code against a preconfigured workspace directory. Unknown vendor blocks confirmation. Require due_date >= issue_date. No imported paid flag in v1.

~~~csv
invoice_number,vendor_code,issue_date,due_date,amount,currency
INV-001,V01,2026-11-01,2026-11-30,10000.00,INR
~~~

### statement

Required reference (bank line identifier), date, direction (debit or credit), amount, currency, description. Optional invoice_reference, vendor_code, counterparty. Unknown supplied code is an error. Missing vendor evidence prevents automatic matching. Account supplied by upload metadata. Require each date inside the declared inclusive coverage. Repeated bank identifiers require investigation, never drop or auto-allocate those rows.

~~~csv
reference,date,direction,amount,currency,description,invoice_reference,vendor_code
FT01,2026-11-30,debit,10000.00,INR,NEFT INV-001,INV-001,V01
~~~

Both templates use strict real Gregorian YYYY-MM-DD dates and literal INR. Positive ASCII decimal rupees, digits and optional decimal point followed by one or two digits, max 999999999999.99. Split and right-pad fraction before integer conversion. Reject signs, currency symbols, grouping, exponents, zero and rounding. Required strings nonblank, codes and references 1–128 printable characters. Blank optional values become null. Preserve source text separately from comparison keys. Reject spreadsheet formulas in structured identifiers. Untrusted descriptions remain plain text.

## Intake and confirmation

1. Authenticate and authorize before streaming. Random private object key, checksum while streaming, quarantine outside public assets. Enforce size while reading even without Content-Length. Check extension, type and actual decoding/structure. Reject archives, binary or mislabeled content. Clean abandoned temporary objects.
2. Serialize by workspace, kind and digest. Same bytes and metadata return existing import and status. Conflicting account or coverage returns 409 for investigation. Retrying a failed parse resumes the same immutable bytes under a lease. Never duplicate ledger rows. A changed file is a new snapshot. Flag semantically repeated rows in matching.
3. uploaded → parsing → ready or rejected. Infrastructure failures → failed → parsing on bounded retry. Pin parser version. Save up to 20 actual normalized preview rows, counts and row/field/error codes, e.g. row 24, amount, INVALID_SCALE. Never echo sensitive raw lines in logs. Cap stored errors at 1,000 and report total plus truncation. Structural failures may have no row. One invalid row blocks the entire import.
4. Ready → confirmed only on explicit confirmation. Recheck digest and parser version, reparse under identical rules, validate references, lock import and insert in batches in one transaction with counts and audit. Roll back entirely on failure. Concurrent confirms return the same receipt. Statement confirmation records who attested complete coverage for the stated account and interval, including absence of gaps and other payment channels. Default false. Min/max observed dates alone prove nothing.
5. Rejected or unconfirmed objects expire after proposed 7 days, with audited tombstone and preview removal. Proposed 90-day minimum private retention for confirmed bytes, then review under approved legal hold and retention policy. No automatic confirmed deletion. Retain provenance and ledger history. Encrypt originals, restrict worker access and verify restoration with database backups.

## Integration and extensions

UploadZone currently drops File, substitutes sample rows and advances a timer. Pass the actual File, account and coverage metadata, show transfer then processing state, reuse preview and replace/remove controls. Remove only detaches local selection. Restrict picker and server to CSV. Reuse Run for explicit confirm-both then submit, disclose attestation separately. Disable simulation and workspace sample shortcuts.

Next: ExcelJS behind the same normalized contract after compatibility review. Require one named sheet, explicit date system, bounded decompressed size, cells and sheets. Reject formulas, macros, external links, ambiguous numeric identifiers and hidden data. Preserve sheet and row provenance. PDF needs approved bank-specific layouts, page/line provenance, totals reconciliation and human verification. Scans require a separately approved local OCR path. Reject encrypted, unrecognized or uncertain documents. No generic PDF promise.
