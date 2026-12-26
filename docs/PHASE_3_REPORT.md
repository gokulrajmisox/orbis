# ORBIS • Phase 3 technical design report

**Decision requested:** approve the proposed foundation scope only after resolving the gates below. No implementation authorized by this report.

## Deliverables

|Design|Use|
|---|---|
|[Backend architecture](BACKEND_ARCHITECTURE.md)|Compatibility evidence, module boundaries, diagram and tree|
|[PostgreSQL dictionary](DATABASE_SCHEMA.md)|Shared column conventions, keys, isolation, ER and transaction controls|
|[REST contract](API_CONTRACT.md)|Operations, grants, payloads, errors, JSON examples and OpenAPI generation plan|
|[Reconciliation](RECONCILIATION_ENGINE.md)|Decision order, sequence, metric definitions and worked example|
|[Ingestion](FILE_INGESTION.md)|CSV templates, lifecycle, preview and retention|
|[Security](SECURITY_DESIGN.md)|Sessions, role policy, uploads, exports and recovery|
|[Frontend map](FRONTEND_INTEGRATION.md)|File-specific dependencies, states and refresh|
|[Acceptance plan](ACCEPTANCE_TESTS.md)|36 synthetic cases with expected database effects|
|[Roadmap](IMPLEMENTATION_ROADMAP.md)|Phase gates and unmeasured local performance targets|
|This report|Decision register, risks and review record|

## Verified repository facts

Local feature/backend-integration at 84262ab. Node 24.19.0, TypeScript installed and locked 7.0.2. The actual lockfile pins Motion 15.0.3. No backend, database or automated test scripts in the inspected project. Source anchors: [routes](../src/App.tsx), [types](../src/data/types.ts), [repository](../src/services/repository.ts), [upload](../src/app/components/UploadZone.tsx), [mock generator](../src/data/mock/dataset.ts), [reviews](../src/state/review.ts).

The public scene and workspace share seeded demo data. Workspace reads bypass the repository through shell, topbar, drawers and pages. Upload progress and sample preview ignore file contents. Run reloads fixtures. Browser-local reviews are unauthenticated. The demo has 356 invoices, 294 transactions, 336 results and 79 exceptions. Pending invoices are absent from demo results. Weekly unmatched counts all exception types. Historical RUN-212 has eight exceptions while its alert claims 21. These are observations, not targets.

## Proposed technical decisions

One TypeScript/Fastify application with an internal database-backed worker, PostgreSQL 17, Prisma 7, trusted JSON schemas, generated OpenAPI clients, private CSV storage and OIDC sessions. Use exact bigint paise and string transport. Version rules, pin completed snapshots, preserve row lineage, publish atomically and never let review state move money. Keep landing fixtures isolated. Preserve route hierarchy and visual components. Changes to data wiring and functional labels only after approval.

## Unconfirmed business assumptions and Flowgrid questions

|Assumption for design|Approval needed|
|---|---|
|Single-account INR AP replacement snapshots, one pair per run|Are files complete snapshots or incremental? How do opening balances, multiple accounts, overlapping periods and late corrections work?|
|CSV templates and provisioned stable codes|Supply anonymized layouts and expected answers. Who maintains vendors/accounts? Are XLSX or PDF mandatory at submission?|
|Unique full reference plus vendor, zero variance, inclusive ±5 calendar days|Which date basis, tolerance combinations, grace period, duplicate key and identity evidence are valid?|
|Coverage attested from issue through cutoff|Who may certify completeness and how are missing channels or statement gaps detected?|
|Provisional unallocated AP, gross flagged exposure, pending and duplicate exclusions|Approve metric denominators, dispute handling, severity, notification triggers and reporting period.|
|Reviewed means acknowledged, review history per run|Should cases carry across reruns? Who can approve overrides, adjustments or final resolution?|
|Approved OIDC provider, four roles, explicit export grants|Confirm identity provider, provisioning, workspace model, note visibility and deployment requirements.|
|Proposed size, retention, recovery and benchmark targets|Confirm volume, jurisdiction, legal holds, deletion authority, timeline, hosting, required stack and evaluation rubric.|

## Risks and deferred work

Incomplete coverage can create false missing cases. Suppress uncertain findings. Snapshot scope can hide previous open items, so require sign-off before use. Manual-review groups can generate several evidence rows, so disclose unknown exposure. Unallocated mismatches can inflate provisional outstanding. Require finance validation. Toolchain and older ExcelJS support need an isolated compatibility check. RLS and deferred constraints require real database integration tests. Large files need measured limits. Public fixture leakage requires bundle and browser regression checks.

Defer automatic split/group settlement, discounts, fees, TDS, refunds, FX, manual posting, scheduled digests, bank/ERP connectivity, OCR and AI. XLSX follows verified CSV, PDF depends on representative layouts. No external financial processing.

## Review record and Phase 4 gates

1. Architecture and interface review: traced SPA inputs, direct fixture imports, URL drawers, filters and exports against routes, schema and projections. Added counterparty sorting, nullable comparison handling and snapshot-bound deep links. Combined summaries with paged lists. Verified directory, personal preferences and workflow grants.
2. Financial and security review: checked the 1/3 rate, 150 outstanding and 172 gross exposure example, nullable deltas, duplicates, pending coverage, roles, publication fence and retries. Separated explicit failed-job retry from duplicate submission. Included cross-workspace, stale-write, rollback and export tests.

These are design checks. No dependencies installed, migrations run, services provisioned, source edits, commits or pushes. No benchmark, browser test, database execution or generated OpenAPI artifact is claimed. Phase 4 requires explicit approval, agreed sample contracts and definitions, identity and provisioning decision, isolated development environment and successful dependency compatibility spike. Start with foundation only per roadmap.
