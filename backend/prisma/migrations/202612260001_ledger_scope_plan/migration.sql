BEGIN;
-- scope_ok(w) requires w::text = current_setting('orbis.workspace',true).
-- Factor that equality out and evaluate the same STABLE session/membership
-- check for that single workspace in a statement-local InitPlan. No grants,
-- write checks, restrictive writer policies or session locks are changed.
DO $policy$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['invoices','transactions','reconciliation_results','payment_allocations'] LOOP
    EXECUTE format($sql$
      ALTER POLICY tenant ON %I USING (
        workspace_id = (SELECT CASE WHEN scope_ok(nullif(current_setting('orbis.workspace',true),'')::uuid)
          THEN nullif(current_setting('orbis.workspace',true),'')::uuid END)
      ) WITH CHECK (scope_ok(workspace_id))
    $sql$, t);
  END LOOP;
END $policy$;
COMMIT;
