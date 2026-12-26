BEGIN;
-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "email" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "disabled" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspaces" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',

    CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "token_digest" BYTEA NOT NULL,
    "csrf_digest" BYTEA NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "last_seen" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_preferences" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "member_id" UUID NOT NULL,
    "motion" TEXT NOT NULL DEFAULT 'system',
    "date_format" TEXT NOT NULL DEFAULT 'MMM D, YYYY',
    "collapsed" BOOLEAN NOT NULL DEFAULT false,
    "high" BOOLEAN NOT NULL DEFAULT true,
    "completion" BOOLEAN NOT NULL DEFAULT true,
    "digest" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "descriptor" TEXT,
    "category" TEXT,
    "terms" TEXT,

    CONSTRAINT "vendors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "last_four" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',

    CONSTRAINT "bank_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "imports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "actor" UUID NOT NULL,
    "account_id" UUID,
    "filename" TEXT NOT NULL,
    "object_key" TEXT,
    "digest" BYTEA NOT NULL,
    "bytes" BIGINT NOT NULL,
    "parser" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "coverage_from" DATE,
    "coverage_to" DATE,
    "complete" BOOLEAN NOT NULL DEFAULT false,
    "confirmed_by" UUID,
    "confirmed_at" TIMESTAMPTZ(6),
    "preview" JSONB,
    "rows" INTEGER NOT NULL DEFAULT 0,
    "errors" INTEGER NOT NULL DEFAULT 0,
    "lease_until" TIMESTAMPTZ(6),
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_errors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "import_id" UUID NOT NULL,
    "row_no" INTEGER,
    "field" TEXT,
    "code" TEXT NOT NULL,
    "message" TEXT NOT NULL,

    CONSTRAINT "import_errors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "import_id" UUID NOT NULL,
    "row_no" INTEGER NOT NULL,
    "vendor_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "normalized_number" TEXT NOT NULL,
    "issue_date" DATE NOT NULL,
    "due_date" DATE NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "po_number" TEXT,
    "terms" TEXT,
    "category" TEXT,
    "disputed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "source_row" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(18,4) NOT NULL,
    "unit_price" BIGINT NOT NULL,

    CONSTRAINT "invoice_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "import_id" UUID NOT NULL,
    "row_no" INTEGER NOT NULL,
    "reference" TEXT NOT NULL,
    "posted" DATE NOT NULL,
    "direction" TEXT NOT NULL,
    "amount" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "description" TEXT NOT NULL,
    "invoice_reference" TEXT,
    "vendor_id" UUID,
    "counterparty" TEXT,

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matching_rules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "actor" UUID NOT NULL,
    "tolerance" BIGINT NOT NULL DEFAULT 0,
    "window_days" INTEGER NOT NULL DEFAULT 5,
    "require_reference" BOOLEAN NOT NULL DEFAULT true,
    "hold_duplicates" BOOLEAN NOT NULL DEFAULT true,
    "policy" TEXT NOT NULL DEFAULT 'exact-v1',

    CONSTRAINT "matching_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliation_runs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "invoice_import" UUID NOT NULL,
    "statement_import" UUID NOT NULL,
    "rule_id" UUID NOT NULL,
    "actor" UUID NOT NULL,
    "cutoff" DATE NOT NULL,
    "engine" TEXT NOT NULL,
    "request_key" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "started_at" TIMESTAMPTZ(6),
    "finished_at" TIMESTAMPTZ(6),
    "lease_until" TIMESTAMPTZ(6),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "failure_code" TEXT,

    CONSTRAINT "reconciliation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliation_results" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "invoice_id" UUID,
    "transaction_id" UUID,
    "original_id" UUID,
    "status" TEXT NOT NULL,
    "amount_delta" BIGINT,
    "date_delta" INTEGER,
    "evidence" JSONB NOT NULL,

    CONSTRAINT "reconciliation_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_allocations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "result_id" UUID NOT NULL,
    "amount" BIGINT NOT NULL,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exceptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "result_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "exposure" BIGINT,
    "state" TEXT NOT NULL DEFAULT 'open',
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exceptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exception_notes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "exception_id" UUID NOT NULL,
    "author" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "request_key" UUID NOT NULL,

    CONSTRAINT "exception_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exception_reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "exception_id" UUID NOT NULL,
    "actor" UUID NOT NULL,
    "before_state" TEXT NOT NULL,
    "after_state" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "request_key" UUID NOT NULL,

    CONSTRAINT "exception_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "recipient" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "exception_id" UUID,
    "kind" TEXT NOT NULL,
    "read_at" TIMESTAMPTZ(6),

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "workspace_id" UUID NOT NULL,
    "actor" UUID,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" UUID NOT NULL,
    "request_key" UUID,
    "metadata" JSONB NOT NULL,
    "outcome" TEXT NOT NULL,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "memberships_user_id_workspace_id_idx" ON "memberships"("user_id", "workspace_id");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_workspace_id_id_key" ON "memberships"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_workspace_id_user_id_key" ON "memberships"("workspace_id", "user_id");

-- CreateIndex
CREATE INDEX "sessions_workspace_id_expires_at_idx" ON "sessions"("workspace_id", "expires_at");

-- CreateIndex
CREATE INDEX "sessions_workspace_id_member_id_idx" ON "sessions"("workspace_id", "member_id");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_workspace_id_id_key" ON "sessions"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_digest_key" ON "sessions"("token_digest");

-- CreateIndex
CREATE UNIQUE INDEX "user_preferences_workspace_id_id_key" ON "user_preferences"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "user_preferences_workspace_id_member_id_key" ON "user_preferences"("workspace_id", "member_id");

-- CreateIndex
CREATE UNIQUE INDEX "vendors_workspace_id_id_key" ON "vendors"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "vendors_workspace_id_code_key" ON "vendors"("workspace_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "bank_accounts_workspace_id_id_key" ON "bank_accounts"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "bank_accounts_workspace_id_code_key" ON "bank_accounts"("workspace_id", "code");

-- CreateIndex
CREATE INDEX "imports_workspace_id_status_lease_until_idx" ON "imports"("workspace_id", "status", "lease_until");

-- CreateIndex
CREATE INDEX "imports_workspace_id_actor_idx" ON "imports"("workspace_id", "actor");

-- CreateIndex
CREATE INDEX "imports_workspace_id_account_id_idx" ON "imports"("workspace_id", "account_id");

-- CreateIndex
CREATE INDEX "imports_workspace_id_confirmed_by_idx" ON "imports"("workspace_id", "confirmed_by");

-- CreateIndex
CREATE UNIQUE INDEX "imports_workspace_id_id_key" ON "imports"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "imports_workspace_id_kind_digest_key" ON "imports"("workspace_id", "kind", "digest");

-- CreateIndex
CREATE UNIQUE INDEX "imports_workspace_id_object_key_key" ON "imports"("workspace_id", "object_key");

-- CreateIndex
CREATE INDEX "import_errors_workspace_id_import_id_row_no_idx" ON "import_errors"("workspace_id", "import_id", "row_no");

-- CreateIndex
CREATE UNIQUE INDEX "import_errors_workspace_id_id_key" ON "import_errors"("workspace_id", "id");

-- CreateIndex
CREATE INDEX "invoices_workspace_id_import_id_vendor_id_normalized_number_idx" ON "invoices"("workspace_id", "import_id", "vendor_id", "normalized_number");

-- CreateIndex
CREATE INDEX "invoices_workspace_id_import_id_issue_date_id_idx" ON "invoices"("workspace_id", "import_id", "issue_date", "id");

-- CreateIndex
CREATE INDEX "invoices_workspace_id_import_id_due_date_idx" ON "invoices"("workspace_id", "import_id", "due_date");

-- CreateIndex
CREATE INDEX "invoices_workspace_id_vendor_id_idx" ON "invoices"("workspace_id", "vendor_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_workspace_id_id_key" ON "invoices"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_workspace_id_import_id_row_no_key" ON "invoices"("workspace_id", "import_id", "row_no");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_items_workspace_id_id_key" ON "invoice_items"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_items_workspace_id_invoice_id_position_key" ON "invoice_items"("workspace_id", "invoice_id", "position");

-- CreateIndex
CREATE INDEX "transactions_workspace_id_import_id_reference_idx" ON "transactions"("workspace_id", "import_id", "reference");

-- CreateIndex
CREATE INDEX "transactions_workspace_id_import_id_invoice_reference_idx" ON "transactions"("workspace_id", "import_id", "invoice_reference");

-- CreateIndex
CREATE INDEX "transactions_workspace_id_import_id_posted_id_idx" ON "transactions"("workspace_id", "import_id", "posted", "id");

-- CreateIndex
CREATE INDEX "transactions_workspace_id_vendor_id_idx" ON "transactions"("workspace_id", "vendor_id");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_workspace_id_id_key" ON "transactions"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_workspace_id_import_id_row_no_key" ON "transactions"("workspace_id", "import_id", "row_no");

-- CreateIndex
CREATE INDEX "matching_rules_workspace_id_actor_idx" ON "matching_rules"("workspace_id", "actor");

-- CreateIndex
CREATE UNIQUE INDEX "matching_rules_workspace_id_id_key" ON "matching_rules"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "matching_rules_workspace_id_version_key" ON "matching_rules"("workspace_id", "version");

-- CreateIndex
CREATE INDEX "reconciliation_runs_workspace_id_status_lease_until_idx" ON "reconciliation_runs"("workspace_id", "status", "lease_until");

-- CreateIndex
CREATE INDEX "reconciliation_runs_workspace_id_finished_at_id_idx" ON "reconciliation_runs"("workspace_id", "finished_at", "id");

-- CreateIndex
CREATE INDEX "reconciliation_runs_workspace_id_statement_import_idx" ON "reconciliation_runs"("workspace_id", "statement_import");

-- CreateIndex
CREATE INDEX "reconciliation_runs_workspace_id_rule_id_idx" ON "reconciliation_runs"("workspace_id", "rule_id");

-- CreateIndex
CREATE INDEX "reconciliation_runs_workspace_id_actor_idx" ON "reconciliation_runs"("workspace_id", "actor");

-- CreateIndex
CREATE UNIQUE INDEX "reconciliation_runs_workspace_id_id_key" ON "reconciliation_runs"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "reconciliation_runs_workspace_id_request_key_key" ON "reconciliation_runs"("workspace_id", "request_key");

-- CreateIndex
CREATE UNIQUE INDEX "reconciliation_runs_workspace_id_invoice_import_statement_i_key" ON "reconciliation_runs"("workspace_id", "invoice_import", "statement_import", "rule_id", "cutoff", "engine");

-- CreateIndex
CREATE INDEX "reconciliation_results_workspace_id_run_id_status_id_idx" ON "reconciliation_results"("workspace_id", "run_id", "status", "id");

-- CreateIndex
CREATE INDEX "reconciliation_results_workspace_id_invoice_id_idx" ON "reconciliation_results"("workspace_id", "invoice_id");

-- CreateIndex
CREATE INDEX "reconciliation_results_workspace_id_transaction_id_idx" ON "reconciliation_results"("workspace_id", "transaction_id");

-- CreateIndex
CREATE INDEX "reconciliation_results_workspace_id_original_id_idx" ON "reconciliation_results"("workspace_id", "original_id");

-- CreateIndex
CREATE UNIQUE INDEX "reconciliation_results_workspace_id_id_key" ON "reconciliation_results"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "reconciliation_results_workspace_id_run_id_invoice_id_key" ON "reconciliation_results"("workspace_id", "run_id", "invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "reconciliation_results_workspace_id_run_id_transaction_id_key" ON "reconciliation_results"("workspace_id", "run_id", "transaction_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_allocations_workspace_id_id_key" ON "payment_allocations"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_allocations_workspace_id_result_id_key" ON "payment_allocations"("workspace_id", "result_id");

-- CreateIndex
CREATE INDEX "exceptions_workspace_id_state_severity_created_at_idx" ON "exceptions"("workspace_id", "state", "severity", "created_at");

-- CreateIndex
CREATE INDEX "exceptions_workspace_id_type_created_at_idx" ON "exceptions"("workspace_id", "type", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "exceptions_workspace_id_id_key" ON "exceptions"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "exceptions_workspace_id_result_id_key" ON "exceptions"("workspace_id", "result_id");

-- CreateIndex
CREATE INDEX "exception_notes_workspace_id_exception_id_created_at_id_idx" ON "exception_notes"("workspace_id", "exception_id", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "exception_notes_workspace_id_id_key" ON "exception_notes"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "exception_notes_workspace_id_author_request_key_key" ON "exception_notes"("workspace_id", "author", "request_key");

-- CreateIndex
CREATE UNIQUE INDEX "exception_reviews_workspace_id_id_key" ON "exception_reviews"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "exception_reviews_workspace_id_exception_id_version_key" ON "exception_reviews"("workspace_id", "exception_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "exception_reviews_workspace_id_actor_request_key_exception__key" ON "exception_reviews"("workspace_id", "actor", "request_key", "exception_id");

-- CreateIndex
CREATE INDEX "notifications_workspace_id_recipient_read_at_created_at_idx" ON "notifications"("workspace_id", "recipient", "read_at", "created_at");

-- CreateIndex
CREATE INDEX "notifications_workspace_id_run_id_idx" ON "notifications"("workspace_id", "run_id");

-- CreateIndex
CREATE INDEX "notifications_workspace_id_exception_id_idx" ON "notifications"("workspace_id", "exception_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_workspace_id_id_key" ON "notifications"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_workspace_id_recipient_exception_id_key" ON "notifications"("workspace_id", "recipient", "exception_id");

-- CreateIndex
CREATE INDEX "audit_logs_workspace_id_target_type_target_id_created_at_idx" ON "audit_logs"("workspace_id", "target_type", "target_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_workspace_id_actor_created_at_idx" ON "audit_logs"("workspace_id", "actor", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "audit_logs_workspace_id_id_key" ON "audit_logs"("workspace_id", "id");

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_workspace_id_member_id_fkey" FOREIGN KEY ("workspace_id", "member_id") REFERENCES "memberships"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_workspace_id_member_id_fkey" FOREIGN KEY ("workspace_id", "member_id") REFERENCES "memberships"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "imports" ADD CONSTRAINT "imports_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "imports" ADD CONSTRAINT "imports_workspace_id_actor_fkey" FOREIGN KEY ("workspace_id", "actor") REFERENCES "memberships"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "imports" ADD CONSTRAINT "imports_workspace_id_account_id_fkey" FOREIGN KEY ("workspace_id", "account_id") REFERENCES "bank_accounts"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "imports" ADD CONSTRAINT "imports_workspace_id_confirmed_by_fkey" FOREIGN KEY ("workspace_id", "confirmed_by") REFERENCES "memberships"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "import_errors" ADD CONSTRAINT "import_errors_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "import_errors" ADD CONSTRAINT "import_errors_workspace_id_import_id_fkey" FOREIGN KEY ("workspace_id", "import_id") REFERENCES "imports"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_workspace_id_import_id_fkey" FOREIGN KEY ("workspace_id", "import_id") REFERENCES "imports"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_workspace_id_vendor_id_fkey" FOREIGN KEY ("workspace_id", "vendor_id") REFERENCES "vendors"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_workspace_id_invoice_id_fkey" FOREIGN KEY ("workspace_id", "invoice_id") REFERENCES "invoices"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_workspace_id_import_id_fkey" FOREIGN KEY ("workspace_id", "import_id") REFERENCES "imports"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_workspace_id_vendor_id_fkey" FOREIGN KEY ("workspace_id", "vendor_id") REFERENCES "vendors"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "matching_rules" ADD CONSTRAINT "matching_rules_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "matching_rules" ADD CONSTRAINT "matching_rules_workspace_id_actor_fkey" FOREIGN KEY ("workspace_id", "actor") REFERENCES "memberships"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reconciliation_runs" ADD CONSTRAINT "reconciliation_runs_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reconciliation_runs" ADD CONSTRAINT "reconciliation_runs_workspace_id_invoice_import_fkey" FOREIGN KEY ("workspace_id", "invoice_import") REFERENCES "imports"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reconciliation_runs" ADD CONSTRAINT "reconciliation_runs_workspace_id_statement_import_fkey" FOREIGN KEY ("workspace_id", "statement_import") REFERENCES "imports"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reconciliation_runs" ADD CONSTRAINT "reconciliation_runs_workspace_id_rule_id_fkey" FOREIGN KEY ("workspace_id", "rule_id") REFERENCES "matching_rules"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reconciliation_runs" ADD CONSTRAINT "reconciliation_runs_workspace_id_actor_fkey" FOREIGN KEY ("workspace_id", "actor") REFERENCES "memberships"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reconciliation_results" ADD CONSTRAINT "reconciliation_results_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reconciliation_results" ADD CONSTRAINT "reconciliation_results_workspace_id_run_id_fkey" FOREIGN KEY ("workspace_id", "run_id") REFERENCES "reconciliation_runs"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reconciliation_results" ADD CONSTRAINT "reconciliation_results_workspace_id_invoice_id_fkey" FOREIGN KEY ("workspace_id", "invoice_id") REFERENCES "invoices"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reconciliation_results" ADD CONSTRAINT "reconciliation_results_workspace_id_transaction_id_fkey" FOREIGN KEY ("workspace_id", "transaction_id") REFERENCES "transactions"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reconciliation_results" ADD CONSTRAINT "reconciliation_results_workspace_id_original_id_fkey" FOREIGN KEY ("workspace_id", "original_id") REFERENCES "invoices"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_workspace_id_result_id_fkey" FOREIGN KEY ("workspace_id", "result_id") REFERENCES "reconciliation_results"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "exceptions" ADD CONSTRAINT "exceptions_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "exceptions" ADD CONSTRAINT "exceptions_workspace_id_result_id_fkey" FOREIGN KEY ("workspace_id", "result_id") REFERENCES "reconciliation_results"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "exception_notes" ADD CONSTRAINT "exception_notes_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "exception_notes" ADD CONSTRAINT "exception_notes_workspace_id_exception_id_fkey" FOREIGN KEY ("workspace_id", "exception_id") REFERENCES "exceptions"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "exception_notes" ADD CONSTRAINT "exception_notes_workspace_id_author_fkey" FOREIGN KEY ("workspace_id", "author") REFERENCES "memberships"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "exception_reviews" ADD CONSTRAINT "exception_reviews_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "exception_reviews" ADD CONSTRAINT "exception_reviews_workspace_id_exception_id_fkey" FOREIGN KEY ("workspace_id", "exception_id") REFERENCES "exceptions"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "exception_reviews" ADD CONSTRAINT "exception_reviews_workspace_id_actor_fkey" FOREIGN KEY ("workspace_id", "actor") REFERENCES "memberships"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_workspace_id_recipient_fkey" FOREIGN KEY ("workspace_id", "recipient") REFERENCES "memberships"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_workspace_id_run_id_fkey" FOREIGN KEY ("workspace_id", "run_id") REFERENCES "reconciliation_runs"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_workspace_id_exception_id_fkey" FOREIGN KEY ("workspace_id", "exception_id") REFERENCES "exceptions"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_workspace_id_actor_fkey" FOREIGN KEY ("workspace_id", "actor") REFERENCES "memberships"("workspace_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE users ADD CONSTRAINT users_valid CHECK (email=lower(email) AND length(trim(email))>0 AND password_hash LIKE '$argon2id$%');
ALTER TABLE workspaces ADD CONSTRAINT workspaces_valid CHECK (currency='INR' AND timezone='Asia/Kolkata' AND trim(name)<>'');
ALTER TABLE memberships ADD CONSTRAINT memberships_valid CHECK (role IN ('admin','analyst','reviewer','viewer'));
ALTER TABLE sessions ADD CONSTRAINT sessions_valid CHECK (octet_length(token_digest)=32 AND octet_length(csrf_digest)=32 AND expires_at>created_at);
ALTER TABLE user_preferences ADD CONSTRAINT user_preferences_valid CHECK (motion IN ('system','full','reduced') AND date_format IN ('MMM D, YYYY','YYYY-MM-DD','DD/MM/YYYY') AND version>0 AND NOT digest);
ALTER TABLE vendors ADD CONSTRAINT vendors_valid CHECK (trim(code)<>'' AND trim(name)<>'');
ALTER TABLE bank_accounts ADD CONSTRAINT bank_accounts_valid CHECK (last_four ~ '^[0-9]{4}$' AND currency='INR' AND trim(code)<>'');
ALTER TABLE imports ADD CONSTRAINT imports_valid CHECK (kind IN ('invoices','statement') AND status IN ('uploaded','parsing','ready','rejected','failed','confirmed','expired')
AND bytes BETWEEN 1 AND 10485760 AND octet_length(digest)=32 AND rows BETWEEN 0 AND 25000 AND errors>=0 AND attempts>=0
AND ((kind='invoices' AND account_id IS NULL AND coverage_from IS NULL AND coverage_to IS NULL AND NOT complete) OR
(kind='statement' AND account_id IS NOT NULL AND coverage_from IS NOT NULL AND coverage_to IS NOT NULL AND coverage_to>=coverage_from))
AND ((status='confirmed' AND confirmed_by IS NOT NULL AND confirmed_at IS NOT NULL AND errors=0 AND rows>0)
OR (status<>'confirmed' AND confirmed_by IS NULL AND confirmed_at IS NULL))
AND (status='expired' OR object_key IS NOT NULL));
ALTER TABLE import_errors ADD CONSTRAINT import_errors_valid CHECK (row_no>=1);
ALTER TABLE invoices ADD CONSTRAINT invoices_valid CHECK (row_no>=2 AND due_date>=issue_date AND amount BETWEEN 1 AND 99999999999999 AND currency='INR' AND trim(number)<>'' AND trim(normalized_number)<>'');
ALTER TABLE invoice_items ADD CONSTRAINT invoice_items_valid CHECK (position>0 AND source_row>=2 AND quantity>0 AND quantity<>'NaN'::numeric AND unit_price>=0);
ALTER TABLE transactions ADD CONSTRAINT transactions_valid CHECK (row_no>=2 AND direction IN ('debit','credit') AND amount BETWEEN 1 AND 99999999999999 AND currency='INR' AND trim(reference)<>'');
ALTER TABLE matching_rules ADD CONSTRAINT matching_rules_valid CHECK (version>0 AND tolerance BETWEEN 0 AND 5000000 AND window_days BETWEEN 0 AND 45 AND require_reference AND hold_duplicates AND policy='exact-v1');
ALTER TABLE reconciliation_runs ADD CONSTRAINT reconciliation_runs_valid CHECK (invoice_import<>statement_import AND attempts>=0 AND status IN ('queued','running','completed','failed') AND ((status IN ('completed','failed'))=(finished_at IS NOT NULL)) AND (finished_at IS NULL OR (started_at IS NOT NULL AND finished_at>=started_at)));
ALTER TABLE reconciliation_results ADD CONSTRAINT reconciliation_results_valid CHECK (((status IN ('matched','amount_mismatch') AND invoice_id IS NOT NULL AND transaction_id IS NOT NULL AND amount_delta IS NOT NULL AND date_delta IS NOT NULL AND ((status='matched')=(amount_delta=0)))
OR (amount_delta IS NULL AND date_delta IS NULL AND num_nonnulls(invoice_id,transaction_id)=1 AND
((status IN ('pending','missing_payment','duplicate') AND invoice_id IS NOT NULL) OR (status='unmatched' AND transaction_id IS NOT NULL) OR status='manual_review')))
AND ((status='duplicate')=(original_id IS NOT NULL)) AND (original_id IS NULL OR original_id<>invoice_id));
ALTER TABLE payment_allocations ADD CONSTRAINT payment_allocations_valid CHECK (amount BETWEEN 1 AND 99999999999999);
ALTER TABLE exceptions ADD CONSTRAINT exceptions_valid CHECK (type IN ('duplicate_invoice','missing_payment','amount_mismatch','unmatched_transaction','manual_review') AND severity IN ('high','medium','low') AND state IN ('open','reviewed') AND version>0 AND exposure>=0);
ALTER TABLE exception_notes ADD CONSTRAINT exception_notes_valid CHECK (length(trim(body)) BETWEEN 1 AND 4000);
ALTER TABLE exception_reviews ADD CONSTRAINT exception_reviews_valid CHECK (before_state IN ('open','reviewed') AND after_state IN ('open','reviewed') AND before_state<>after_state AND version>1);
ALTER TABLE notifications ADD CONSTRAINT notifications_valid CHECK (kind IN ('completion','high') AND ((kind='high')=(exception_id IS NOT NULL)));
ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_valid CHECK (outcome IN ('success','failed','denied'));
CREATE UNIQUE INDEX one_active_run ON reconciliation_runs(workspace_id) WHERE status IN ('queued','running');
CREATE UNIQUE INDEX one_completion ON notifications(workspace_id,recipient,run_id) WHERE kind='completion';
CREATE UNIQUE INDEX one_receipt ON audit_logs(workspace_id,actor,action,request_key) WHERE outcome='success' AND request_key IS NOT NULL;
CREATE INDEX vendor_lookup ON vendors(workspace_id,lower(name));

CREATE FUNCTION reject_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Immutable history'; END $$;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW  EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON invoices FOR EACH ROW  EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON invoice_items FOR EACH ROW  EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON transactions FOR EACH ROW  EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON matching_rules FOR EACH ROW  EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON reconciliation_results FOR EACH ROW  EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON payment_allocations FOR EACH ROW  EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON exception_reviews FOR EACH ROW  EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON exception_notes FOR EACH ROW  EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON imports FOR EACH ROW WHEN (OLD.status='confirmed') EXECUTE FUNCTION reject_history_change();
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON reconciliation_runs FOR EACH ROW WHEN (OLD.status='completed') EXECUTE FUNCTION reject_history_change();

CREATE FUNCTION verify_source() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF TG_TABLE_NAME='payment_allocations' THEN
   IF NOT EXISTS (SELECT 1 FROM reconciliation_results r JOIN invoices i ON i.id=r.invoice_id
      JOIN transactions t ON t.id=r.transaction_id JOIN reconciliation_runs j ON j.id=r.run_id
      WHERE r.id=NEW.result_id AND r.status='matched' AND j.status='running'
      AND t.direction='debit' AND NEW.amount=i.amount AND NEW.amount=t.amount)
   THEN RAISE EXCEPTION 'Invalid allocation'; END IF;
 ELSIF TG_TABLE_NAME='reconciliation_results' THEN
   IF NOT EXISTS (SELECT 1 FROM reconciliation_runs j LEFT JOIN invoices i ON i.id=NEW.invoice_id
      LEFT JOIN transactions t ON t.id=NEW.transaction_id
      WHERE j.id=NEW.run_id AND j.status='running'
      AND (NEW.invoice_id IS NULL OR i.import_id=j.invoice_import)
      AND (NEW.transaction_id IS NULL OR t.import_id=j.statement_import)
      AND (NEW.original_id IS NULL OR EXISTS(SELECT FROM invoices WHERE id=NEW.original_id AND import_id=j.invoice_import))
      AND (NEW.amount_delta IS NULL OR (NEW.amount_delta=t.amount-i.amount AND NEW.date_delta=t.posted-i.due_date)))
   THEN RAISE EXCEPTION 'Invalid result provenance'; END IF;
 ELSIF TG_TABLE_NAME='reconciliation_runs' THEN
   IF NOT EXISTS (SELECT FROM imports i, imports s WHERE i.id=NEW.invoice_import AND s.id=NEW.statement_import
     AND i.kind='invoices' AND s.kind='statement' AND i.status='confirmed' AND s.status='confirmed' AND s.coverage_to=NEW.cutoff)
   THEN RAISE EXCEPTION 'Invalid run inputs'; END IF;
 ELSIF TG_TABLE_NAME='transactions' THEN
   IF NOT EXISTS (SELECT FROM imports WHERE id=NEW.import_id AND kind='statement' AND NEW.posted BETWEEN coverage_from AND coverage_to)
   THEN RAISE EXCEPTION 'Invalid statement'; END IF;
 ELSE
   IF NOT EXISTS (SELECT FROM imports WHERE id=NEW.import_id AND kind='invoices') THEN RAISE EXCEPTION 'Invalid ledger'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER source_guard BEFORE INSERT ON invoices FOR EACH ROW EXECUTE FUNCTION verify_source();
CREATE TRIGGER source_guard BEFORE INSERT ON transactions FOR EACH ROW EXECUTE FUNCTION verify_source();
CREATE TRIGGER source_guard BEFORE INSERT OR UPDATE ON reconciliation_runs FOR EACH ROW EXECUTE FUNCTION verify_source();
CREATE TRIGGER source_guard BEFORE INSERT ON reconciliation_results FOR EACH ROW EXECUTE FUNCTION verify_source();
CREATE TRIGGER source_guard BEFORE INSERT ON payment_allocations FOR EACH ROW EXECUTE FUNCTION verify_source();

-- Dedicated database only. orbis_runtime is provisioned out of band.
REVOKE CREATE ON SCHEMA public FROM PUBLIC, orbis_runtime;
GRANT USAGE ON SCHEMA public TO orbis_runtime;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, orbis_runtime;

CREATE FUNCTION login_identity(mail text, chosen uuid)
RETURNS TABLE(uid uuid, member uuid, workspace uuid, hash text)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT u.id,m.id,m.workspace_id,u.password_hash FROM users u JOIN memberships m ON u.id=m.user_id
 WHERE u.email=mail AND NOT u.disabled AND m.active AND (chosen IS NULL OR m.workspace_id=chosen)
 ORDER BY m.id LIMIT 1
$$;
CREATE FUNCTION session_identity(token bytea)
RETURNS TABLE(sid uuid,uid uuid,member uuid,workspace uuid,role_name text,email text,display_name text,csrf bytea,choices jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT s.id,u.id,m.id,m.workspace_id,m.role,u.email,u.display_name,s.csrf_digest,
 (SELECT jsonb_agg(jsonb_build_object('id',w.id,'name',w.name) ORDER BY w.id)
 FROM memberships x JOIN workspaces w ON w.id=x.workspace_id WHERE x.user_id=u.id AND x.active)
 FROM sessions s JOIN memberships m ON s.member_id=m.id JOIN users u ON u.id=m.user_id
 WHERE s.token_digest=token AND s.revoked_at IS NULL AND s.expires_at>now()
 AND s.last_seen>now()-interval '30 minutes' AND m.active AND NOT u.disabled
$$;
CREATE FUNCTION scope_ok(w uuid, m uuid DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT w::text=current_setting('orbis.workspace',true) AND EXISTS (
 SELECT FROM sessions s JOIN memberships a ON a.id=s.member_id JOIN users u ON u.id=a.user_id
 WHERE s.workspace_id=w AND s.member_id::text=current_setting('orbis.member',true)
 AND (m IS NULL OR s.member_id=m) AND s.token_digest=decode(current_setting('orbis.digest',true),'hex')
 AND s.revoked_at IS NULL AND s.expires_at>now() AND s.last_seen>now()-interval '30 minutes'
 AND a.active AND NOT u.disabled)
$$;
REVOKE ALL ON FUNCTION login_identity(text,uuid),session_identity(bytea),scope_ok(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION login_identity(text,uuid),session_identity(bytea),scope_ok(uuid,uuid) TO orbis_runtime;
-- Explicit owner policy for controlled seed and the fixed-search-path identity lookup functions.
DO $policy$
DECLARE t text; predicate text;
BEGIN
 FOREACH t IN ARRAY ARRAY['users','workspaces','memberships','sessions','user_preferences','vendors','bank_accounts','imports','import_errors','invoices','invoice_items','transactions','matching_rules','reconciliation_runs','reconciliation_results','payment_allocations','exceptions','exception_notes','exception_reviews','notifications','audit_logs'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY provision ON %I TO %I USING (true) WITH CHECK (true)',t,current_user);
 IF t='users' THEN CONTINUE; END IF;
 predicate:=CASE t
 WHEN 'workspaces' THEN 'scope_ok(id)'
 WHEN 'sessions' THEN 'workspace_id::text=current_setting(''orbis.workspace'',true) AND member_id::text=current_setting(''orbis.member'',true) AND token_digest=decode(current_setting(''orbis.digest'',true),''hex'')'
 WHEN 'user_preferences' THEN 'scope_ok(workspace_id,member_id)'
 WHEN 'notifications' THEN 'scope_ok(workspace_id,recipient)'
 WHEN 'audit_logs' THEN 'scope_ok(workspace_id,actor) AND actor IS NOT NULL'
 ELSE 'scope_ok(workspace_id)' END;
 EXECUTE format('CREATE POLICY tenant ON %I TO orbis_runtime USING (%s) WITH CHECK (%s)',t,predicate,predicate);
 END LOOP;
END $policy$;
-- Only the credential-verified application creates a session. Bind it to the selected membership.
-- Restrictive insert check also applies alongside the permissive tenant policy.
CREATE POLICY establish ON sessions AS RESTRICTIVE FOR INSERT TO orbis_runtime WITH CHECK (
 workspace_id::text=current_setting('orbis.workspace',true) AND member_id::text=current_setting('orbis.member',true)
 AND token_digest=decode(current_setting('orbis.digest',true),'hex') AND revoked_at IS NULL AND last_seen<=now() AND expires_at<=now()+interval '8 hours 1 minute');
GRANT INSERT ON sessions,audit_logs,user_preferences TO orbis_runtime;
GRANT SELECT ON sessions,user_preferences,vendors TO orbis_runtime;
GRANT UPDATE (last_seen,revoked_at) ON sessions TO orbis_runtime;
GRANT UPDATE (motion,date_format,collapsed,high,completion,version,updated_at) ON user_preferences TO orbis_runtime;

COMMIT;
