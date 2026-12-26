BEGIN;

-- Workspace/date indexes support the measured default ledger ordering and
-- date-range filters. Existing indexes include import_id between workspace
-- and date, so they cannot efficiently seek by date across an entire ledger.
CREATE INDEX invoices_workspace_issue_id_idx
  ON invoices (workspace_id, issue_date, id);
CREATE INDEX transactions_workspace_posted_id_idx
  ON transactions (workspace_id, posted, id);

COMMIT;
