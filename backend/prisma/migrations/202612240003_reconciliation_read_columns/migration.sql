BEGIN;
-- Reconciliation reads only confirmed imported rows under the caller's RLS
-- workspace context. Grant the exact financial columns required by the engine.
GRANT SELECT (id,workspace_id,import_id,vendor_id,number,normalized_number,amount,currency,issue_date,due_date,row_no)
  ON invoices TO orbis_runtime;
GRANT SELECT (id,workspace_id,import_id,reference,posted,direction,amount,currency,description,invoice_reference,vendor_id,counterparty,row_no)
  ON transactions TO orbis_runtime;
COMMIT;
