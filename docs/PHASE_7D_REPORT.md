# Phase 7D · Client experience

## Audit and scope

Reviewed the workspace router, shared shell, navigation, hooks, financial repository and API clients, import and reconciliation panels, ledgers, investigation and report forms, account service, PostgreSQL policies, worker lifecycle and administration scripts. Review combined source inspection with the scenarios in the [acceptance report](FINAL_ACCEPTANCE_REPORT.md). Individual combinations of every control and filter have not been exhaustively exercised.

| Area | Finding and change |
|---|---|
| Overview, Invoices, Transactions | Retained the persisted read models, search, evidence links, filters and exact paise formatting. A failed read offers retry. |
| Sign-in and workspace | Preserved explicit reauthentication for workspace changes and cross-tab session invalidation. The sign-in link carries a validated internal destination. Account links lead to the existing session controls. |
| Settings | Removed routing to the preview shell. Added a versioned personal motion setting and directory search for active and inactive entries. Unsupported notifications, mock profiles and local review controls are absent from the live routes. |
| Directory | Admins can create, rename, deactivate and reactivate vendors and accounts. Analysts can search. Codes stay fixed and unique per table and workspace. Bank records store a label, code and last four digits only. No delete action. |
| Import CSV | Removed example records from downloads. Added blank templates, required columns, direct directory access, transaction date suggestions and explicit coverage selection. Corrected the preview amount display to INR. Existing automatic suggestions, manual mapping, row feedback, duplicate checks, preview and receipts remain. |
| Reconciliation | Distinguished bank amounts from payments. Bounded polling, ignored superseded result pages, provided error recovery and used a native modal for keyboard focus and Escape. Reopening a completed import pair loads existing results. |
| Exceptions and Reports | Retained versioned decisions, linked evidence, history, separate allocation totals, bounded CSV and printable summaries. Closing a case preserves its signed mismatch. |
| Access and unsupported pages | The original landing route remains intact. Financial UI is limited to administrators and analysts. Earlier mock repository code remains in the source tree for preservation and is disconnected from active workspace routes. |

## Data controls

Migration 202612270001_directory adds active and version to both directory tables. Restricted column grants and restrictive role policies cover creation and edits. The API revalidates session context, role and CSRF, serializes with import publication using the same workspace advisory lock, checks versions and appends the actor and before/after state to audit_logs in the same transaction. Only active directory entries qualify for new imports. Confirmation checks vendor versions and bank status inside the write transaction. The original foreign keys and forced row-level security remain.

Application administrators manage the directory. Account provisioning and password recovery are restricted to an authorized identity operator. See [operator instructions](DEPLOYMENT_GUIDE.md) and the [client guide](CLIENT_USER_GUIDE.md). No public registration, self-service password reset, XLSX, PDF ingestion or automatic accounting adjustments are offered.

## Verification notes

An initial directory write was rolled back when the audit insert lacked the selected membership ID. The corrected query returns the authenticated membership. Regression tests check both audit entries, duplicate codes, unauthorized attempts, CSRF, inactive state, stale version and foreign reads. A frontend test originally subscribed after typing and missed a request. Registering the listener before typing retained the original timeout and assertions.

Lint went from 19 warnings to two in the public Preloader component. Its code was left untouched. The build still reports the Vite config loader compatibility notice. No warning was suppressed.
