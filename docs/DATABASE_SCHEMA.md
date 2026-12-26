# PostgreSQL 17 • proposed data dictionary

## Conventions applying to every row below

Each row is a complete table definition by expansion. Every table has id uuid PK default gen_random_uuid(), created_at timestamptz default now(). Except users and workspaces, add workspace_id uuid FK workspaces(id), UNIQUE(workspace_id,id), forced workspace RLS and no cross-workspace reads or writes. All fields NOT NULL with no default unless ? (nullable default NULL) or =default. Ref(T) is uuid with composite FK (workspace_id,field) → T(workspace_id,id), except global users via user_id uuid FK users(id). Actors reference durable memberships. All FKs RESTRICT deletion, index every referencing tuple unless covered by a leading index. U and I denote additional unique and ordinary btree indexes prefixed by workspace_id on scoped tables. No further constraints implied. All listed alternatives are text CHECK sets, all required identifiers nonblank. D = date, T = timestamptz, S = text, B = boolean, N = integer, J = jsonb, M = bigint paise. All JSON versioned and application-validated. Never expose raw rows directly.

|Table and purpose|Additional columns|Constraints and indexes|
|---|---|---|
|users • global identity|issuer S, subject S, email S, display_name S, disabled B=false|U(issuer,subject), I(lower(email)). Identity service only|
|workspaces • AP boundary|name S, currency S='INR', timezone S='Asia/Kolkata'|CHECK fixed currency and timezone in v1. PK lookup through membership only|
|memberships • workspace grant|user_id uuid FK users, role S admin/analyst/reviewer/viewer, active B=true|U(user_id), global I(user_id,workspace_id) for login|
|sessions • one active workspace per token|member_id Ref(memberships), token_digest bytea, csrf_digest bytea, expires_at T, last_seen T=now(), revoked_at T?|global unique token_digest, I(expires_at), expires_at>created_at, both digests 32 bytes|
|user_preferences • member display and alerts|member_id Ref(memberships), motion S system/full/reduced='system', date_format S='MMM D, YYYY', collapsed B=false, high B=true, completion B=true, digest B=false, version N=1|U(member_id), version>0, date_format in MMM D, YYYY / YYYY-MM-DD / DD/MM/YYYY|
|vendors • stable supplier directory|code S, name S, descriptor S?, category S?, terms S?|U(code), I(lower(name)). Immutable codes|
|bank_accounts • payment scope|code S, label S, last_four S, currency S='INR'|U(code), four digits only, INR only|
|imports • original and parse receipt|kind S invoices/statement, actor Ref(memberships), account_id Ref(bank_accounts)?, filename S, object_key S?, digest bytea, bytes bigint, parser S, status S uploaded/parsing/ready/rejected/failed/confirmed/expired, coverage_from D?, coverage_to D?, complete B=false, confirmed_by Ref(memberships)?, confirmed_at T?, preview J?, rows N=0, errors N=0, lease_until T?, attempts N=0|U(kind,digest), U(object_key), I(status,lease_until), digest length 32, bytes 1..10485760, counts nonnegative. Statement iff account and both ordered coverage dates present, invoices require all three null and complete false. Confirmed iff both confirmation fields present, requires errors=0 and rows>0. Object required until expired|
|import_errors • diagnostics|import_id Ref(imports), row_no N?, field S?, code S, message S|I(import_id,row_no), row_no>=1 when known|
|invoices • immutable AP snapshot|import_id Ref(imports), row_no N, vendor_id Ref(vendors), number S, normalized_number S, issue_date D, due_date D, amount M, currency S='INR', po_number S?, terms S?, category S?, disputed B=false|U(import_id,row_no), I(import_id,vendor_id,normalized_number), I(import_id,issue_date,id), I(import_id,due_date), due_date>=issue_date|
|invoice_items • optional sourced detail|invoice_id Ref(invoices), position N, source_row N, description S, quantity numeric(18,4), unit_price M|U(invoice_id,position), position and quantity positive, source_row>=2, unit_price>=0. Defer creation until item import exists|
|transactions • immutable bank snapshot|import_id Ref(imports), row_no N, reference S, posted D, direction S debit/credit, amount M, currency S='INR', description S, invoice_reference S?, vendor_id Ref(vendors)?, counterparty S?|U(import_id,row_no), I(import_id,reference), I(import_id,invoice_reference), I(import_id,posted,id). Account via import only|
|matching_rules • immutable policy|version N, actor Ref(memberships), tolerance M=0, window_days N=5, require_reference B=true, hold_duplicates B=true, policy S='exact-v1'|U(version), version>0, tolerance 0..5000000, window_days 0..45, both flags true and policy exact-v1 for MVP|
|reconciliation_runs • snapshot job|invoice_import Ref(imports), statement_import Ref(imports), rule_id Ref(matching_rules), actor Ref(memberships), cutoff D, engine S, request_key uuid, status S queued/running/completed/failed='queued', started_at T?, finished_at T?, lease_until T?, attempts N=0, failure_code S?|U(request_key), U(invoice_import,statement_import,rule_id,cutoff,engine), I(status,lease_until), I(finished_at,id), imports distinct, attempts>=0, terminal iff finished_at present, finished_at>=started_at. Global partial unique(workspace_id) where queued or running|
|reconciliation_results • one decision|run_id Ref(reconciliation_runs), invoice_id Ref(invoices)?, transaction_id Ref(transactions)?, original_id Ref(invoices)?, status S matched/amount_mismatch/missing_payment/duplicate/unmatched/pending/manual_review, amount_delta M?, date_delta N?, evidence J|U(run_id,invoice_id), U(run_id,transaction_id) with normal NULL semantics, I(run_id,status,id), shape below|
|payment_allocations • accepted settlement|result_id Ref(reconciliation_results), amount M|U(result_id), amount>0. Both parties and run via result. One allocation per match in v1|
|exceptions • review queue|result_id Ref(reconciliation_results), type S duplicate_invoice/missing_payment/amount_mismatch/unmatched_transaction/manual_review, severity S high/medium/low, title S, exposure M?, state S open/reviewed='open', version N=1|U(result_id), I(state,severity,created_at), I(type,created_at), version>0, exposure>=0 if known|
|exception_notes • immutable note revisions|exception_id Ref(exceptions), author Ref(memberships), body S, request_key uuid|U(author,request_key), I(exception_id,created_at,id), trimmed length 1..4000|
|exception_reviews • transition history|exception_id Ref(exceptions), actor Ref(memberships), before_state S open/reviewed, after_state S open/reviewed, version N, request_key uuid|U(exception_id,version), U(actor,request_key,exception_id), before_state<>after_state, version>1|
|notifications • per-recipient events|recipient Ref(memberships), run_id Ref(reconciliation_runs), exception_id Ref(exceptions)?, kind S completion/high, read_at T?|I(recipient,read_at,created_at), partial U(recipient,run_id) for completion, U(recipient,exception_id) for high. High iff exception present|
|audit_logs • immutable event ledger|actor Ref(memberships)?, action S, target_type S, target_id uuid, request_key uuid?, metadata J, outcome S success/denied/failed|I(target_type,target_id,created_at), I(actor,created_at), partial U(actor,action,request_key) for successful keyed commands. Polymorphic target is historical identifier, validated by writer, no target FK. Null actor for system jobs|

Invoice and transaction checks: amount 1..99999999999999, currency INR, row_no>=2. No unique invoice number or bank reference. Preserve repeated submissions. Source locator is import digest + parser + logical row. No staging rows needed because immutable originals are reparsed. Two import FKs replace a join table for one pair. No mutable invoice payment flag or confidence field.

## Integrity beyond single-row checks

- Trigger validation on imported rows requires correct import kind, matching account currency and in-range dates. Freeze confirmed payloads, directory identities and rule versions. Runs reference confirmed imports of correct kind, cutoff equals statement end and all issues <= cutoff. Lock workspace before allocating next rules version.
- Require both sides for matched and amount_mismatch, invoice alone for pending/missing_payment/duplicate, transaction alone for unmatched, exactly one side for manual_review. Both deltas present only for pairs. original_id required only for duplicate, distinct and in same snapshot. Evidence contains reason codes and candidate locators. Trigger verifies parties belong to the run's imports. No cross-run consumption: each run is an alternative analytical snapshot. Never sum allocations across runs.
- Deferred publication checks: each source row appears once, only matched pairs have exactly one allocation equal to both amounts and debit direction. All other nonpending outcomes have exactly one corresponding exception. Validate exception type, notification run and actor membership. Require equal currency, verified reference and vendor, and zero delta for matched. Unique party indexes plus these constraints prevent overapplication. Before future splits, replace uniqueness with locked per-party sum checks in stable ID order.
- Claim jobs with short FOR UPDATE SKIP LOCKED leases and increment attempts as fencing token. Compute outside write transaction. Publish under workspace and run locks after verifying running status and attempt, insert batches, audit, notifications and completion together. On failure roll back and record failed separately under same fence. Requeue expired leases up to three attempts. Serializable retries bounded with jitter. Identical submissions only look up the existing job. Explicit keyed retry can reclaim a failed job under lock before three attempts, clearing failure and timing fields and recording prior attempt in audit. Never overwrite completed runs.
- Review commands lock cases in ID order, compare versions, append history and audit, update projections atomically. Store normalized request fingerprint and receipt in successful keyed audit metadata, reject changed payloads. Restrict runtime DELETE, use deactivation, superseding snapshots and audited retention jobs only. Use reviewed SQL migrations for RLS, checks, partial indexes and triggers beyond Prisma representation.

## Money boundary

PostgreSQL bigint → Prisma BigInt → TypeScript bigint → signed base-10 JSON string in paise. SQL SUM(bigint) returns numeric, transfer as exact integer text. Quantities use Prisma Decimal with explicit rounding policy before any future item posting. Never cast money to Number. Format by integer division and padded remainder. Null means unavailable, "0" is measured zero. Bound aggregate conversions and reject overflow.

~~~mermaid
erDiagram
  users ||--o{ memberships : joins
  workspaces ||--o{ memberships : grants
  memberships ||--o{ sessions : starts
  memberships ||--o| user_preferences : chooses
  memberships ||--o{ imports : uploads
  bank_accounts o|--o{ imports : scopes
  imports ||--o{ import_errors : records
  imports ||--o{ invoices : sources
  imports ||--o{ transactions : sources
  vendors ||--o{ invoices : supplies
  vendors o|--o{ transactions : identifies
  invoices ||--o{ invoice_items : details
  imports ||--o{ reconciliation_runs : inputs
  matching_rules ||--o{ reconciliation_runs : governs
  reconciliation_runs ||--o{ reconciliation_results : classifies
  invoices o|--o{ reconciliation_results : evaluated
  transactions o|--o{ reconciliation_results : compared
  reconciliation_results ||--o| payment_allocations : settles
  reconciliation_results ||--o| exceptions : flags
  exceptions ||--o{ exception_notes : annotates
  exceptions ||--o{ exception_reviews : tracks
  memberships ||--o{ notifications : receives
  reconciliation_runs ||--o{ notifications : generates
  memberships o|--o{ audit_logs : acts
~~~

The two import roles each have one required parent per run. Repeated workspace edges and secondary actor links are implicit per dictionary.
