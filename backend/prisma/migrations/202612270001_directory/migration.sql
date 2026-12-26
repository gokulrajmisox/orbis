BEGIN;
ALTER TABLE vendors ADD COLUMN active boolean NOT NULL DEFAULT true, ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK(version>0);
ALTER TABLE bank_accounts ADD COLUMN active boolean NOT NULL DEFAULT true, ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK(version>0);
DO $migration$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['vendors','bank_accounts'] LOOP
 EXECUTE format($sql$CREATE POLICY directory_create ON %I AS RESTRICTIVE FOR INSERT TO orbis_runtime
 WITH CHECK (EXISTS (SELECT FROM session_identity(decode(current_setting('orbis.digest',true),'hex')) p
 WHERE p.role_name='admin' AND p.workspace=workspace_id AND p.member::text=current_setting('orbis.member',true)))$sql$,t);
 EXECUTE format($sql$CREATE POLICY directory_edit ON %I AS RESTRICTIVE FOR UPDATE TO orbis_runtime
 USING (EXISTS (SELECT FROM session_identity(decode(current_setting('orbis.digest',true),'hex')) p
 WHERE p.role_name='admin' AND p.workspace=workspace_id AND p.member::text=current_setting('orbis.member',true)))$sql$,t);
 END LOOP;
END $migration$;
GRANT INSERT(workspace_id,code,name), UPDATE(name,active,version) ON vendors TO orbis_runtime;
GRANT INSERT(workspace_id,code,label,last_four), UPDATE(label,active,version) ON bank_accounts TO orbis_runtime;
COMMIT;
