BEGIN;

-- The foundational result check could not represent a manual review that
-- preserves both sides of a disputed comparison, nor a duplicate candidate
-- without asserting a canonical invoice. Keep the original evidence intact.
ALTER TABLE reconciliation_results DROP CONSTRAINT reconciliation_results_valid;
ALTER TABLE reconciliation_results ADD CONSTRAINT reconciliation_results_valid CHECK (
  (
    (status IN ('matched','amount_mismatch') AND invoice_id IS NOT NULL AND transaction_id IS NOT NULL
      AND amount_delta IS NOT NULL AND date_delta IS NOT NULL
      AND ((status='matched')=(amount_delta=0)))
    OR (status IN ('pending','missing_payment') AND invoice_id IS NOT NULL AND transaction_id IS NULL
      AND amount_delta IS NULL AND date_delta IS NULL AND original_id IS NULL)
    OR (status='duplicate' AND invoice_id IS NOT NULL AND transaction_id IS NULL
      AND amount_delta IS NULL AND date_delta IS NULL
      AND (original_id IS NULL OR original_id<>invoice_id))
    OR (status='unmatched' AND invoice_id IS NULL AND transaction_id IS NOT NULL
      AND amount_delta IS NULL AND date_delta IS NULL AND original_id IS NULL)
    OR (status='manual_review' AND num_nonnulls(invoice_id,transaction_id)>=1
      AND ((amount_delta IS NULL AND date_delta IS NULL) OR (amount_delta IS NOT NULL AND date_delta IS NOT NULL))
      AND original_id IS NULL)
  )
);

-- A financial record may have at most one automatic settlement across all
-- historical runs. Review-only and discrepancy outcomes are not allocations.
CREATE UNIQUE INDEX reconciliation_one_settled_invoice
  ON reconciliation_results(workspace_id, invoice_id)
  WHERE status='matched' AND invoice_id IS NOT NULL;
CREATE UNIQUE INDEX reconciliation_one_settled_transaction
  ON reconciliation_results(workspace_id, transaction_id)
  WHERE status='matched' AND transaction_id IS NOT NULL;

DO $policy$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['matching_rules','reconciliation_runs','reconciliation_results','payment_allocations','exceptions'] LOOP
  EXECUTE format($sql$CREATE POLICY reconciliation_writer ON %I AS RESTRICTIVE TO orbis_runtime
    USING (EXISTS (SELECT FROM session_identity(decode(current_setting('orbis.digest',true),'hex')) p
      WHERE p.role_name IN ('admin','analyst') AND p.member::text=current_setting('orbis.member',true)
      AND p.workspace::text=current_setting('orbis.workspace',true)))
    WITH CHECK (EXISTS (SELECT FROM session_identity(decode(current_setting('orbis.digest',true),'hex')) p
      WHERE p.role_name IN ('admin','analyst') AND p.member::text=current_setting('orbis.member',true)
      AND p.workspace::text=current_setting('orbis.workspace',true)))$sql$, t);
 END LOOP;
END $policy$;

GRANT SELECT,INSERT ON matching_rules TO orbis_runtime;
GRANT SELECT ON reconciliation_runs,reconciliation_results,payment_allocations,exceptions TO orbis_runtime;
GRANT INSERT ON reconciliation_runs,reconciliation_results,payment_allocations,exceptions,audit_logs TO orbis_runtime;
GRANT UPDATE (status,started_at,finished_at,lease_until,attempts,failure_code) ON reconciliation_runs TO orbis_runtime;

COMMIT;
