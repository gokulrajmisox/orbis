BEGIN;
-- Source bytes live only until confirmation or explicit discard.
ALTER TABLE imports ADD COLUMN source_csv bytea,
  ADD CONSTRAINT source_size CHECK (source_csv IS NULL OR
    (octet_length(source_csv)=bytes AND status IN ('ready','rejected')));

-- Existing tenant policies still apply. This further restricts the runtime
-- role to active writers. No owner grants or SECURITY DEFINER additions.
DO $policy$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['imports','import_errors','invoices','transactions','bank_accounts'] LOOP
  EXECUTE format($sql$CREATE POLICY import_writer ON %I AS RESTRICTIVE TO orbis_runtime
    USING (EXISTS (SELECT FROM session_identity(decode(current_setting('orbis.digest',true),'hex')) p
      WHERE p.role_name IN ('admin','analyst') AND p.member::text=current_setting('orbis.member',true)
      AND p.workspace::text=current_setting('orbis.workspace',true)))$sql$, t);
 END LOOP;
END $policy$;
CREATE POLICY invoice_stage ON invoices AS RESTRICTIVE FOR INSERT TO orbis_runtime
 WITH CHECK (EXISTS (SELECT FROM imports i WHERE i.id=import_id AND i.status='ready' AND i.kind='invoices'));
CREATE POLICY statement_stage ON transactions AS RESTRICTIVE FOR INSERT TO orbis_runtime
 WITH CHECK (EXISTS (SELECT FROM imports i WHERE i.id=import_id AND i.status='ready' AND i.kind='statement'));
GRANT SELECT ON bank_accounts,imports,import_errors TO orbis_runtime;
GRANT SELECT (workspace_id,vendor_id,normalized_number) ON invoices TO orbis_runtime;
GRANT SELECT (workspace_id,import_id,reference) ON transactions TO orbis_runtime;
GRANT INSERT ON imports,import_errors,invoices,transactions TO orbis_runtime;
GRANT UPDATE (source_csv,preview,rows,errors,status,confirmed_at,confirmed_by,complete,
              object_key,actor,filename,parser,account_id,coverage_from,coverage_to) ON imports TO orbis_runtime;
GRANT DELETE ON import_errors TO orbis_runtime;
COMMIT;
