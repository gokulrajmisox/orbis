BEGIN;
-- Preserve legacy reviewed records. Only the new states can be selected by the API.
ALTER TABLE exceptions DROP CONSTRAINT exceptions_valid,
 ADD CONSTRAINT exceptions_valid CHECK (
   type IN ('duplicate_invoice','missing_payment','amount_mismatch','unmatched_transaction','manual_review','pending')
   AND severity IN ('high','medium','low') AND state IN ('open','reviewed','under_review','resolved','reopened')
   AND version>0 AND exposure>=0);
ALTER TABLE exception_reviews DROP CONSTRAINT exception_reviews_valid,
 ADD CONSTRAINT exception_reviews_valid CHECK (version>1 AND (
   (before_state IN ('open','reopened') AND after_state='under_review') OR
   (before_state='under_review' AND after_state='resolved') OR
   (before_state IN ('resolved','reviewed') AND after_state='reopened') OR
   (before_state='open' AND after_state='reviewed') OR (before_state='reviewed' AND after_state='open')));
ALTER TABLE exception_notes ADD COLUMN author_name text;
-- Existing pending results need an investigation record, never a payment.
INSERT INTO exceptions(workspace_id,result_id,type,severity,title,created_at,updated_at)
 SELECT rr.workspace_id,rr.id,'pending','medium','Pending reconciliation',rr.created_at,rr.created_at
 FROM reconciliation_results rr JOIN reconciliation_runs r ON r.workspace_id=rr.workspace_id AND r.id=rr.run_id
 WHERE rr.status='pending' AND r.status='completed'
 ON CONFLICT (workspace_id,result_id) DO NOTHING;

-- Keep forced tenant RLS and the existing restrictive reconciliation_writer policy.
-- Additional restrictive policies bind each append to the current member.
CREATE POLICY note_access ON exception_notes AS RESTRICTIVE TO orbis_runtime
 USING (EXISTS (SELECT FROM session_identity(decode(current_setting('orbis.digest',true),'hex')) p
   WHERE p.role_name IN ('admin','analyst') AND p.workspace=workspace_id AND p.member::text=current_setting('orbis.member',true)))
 WITH CHECK (EXISTS (SELECT FROM session_identity(decode(current_setting('orbis.digest',true),'hex')) p
   WHERE p.role_name IN ('admin','analyst') AND p.workspace=workspace_id AND p.member=author AND p.display_name=author_name));
CREATE POLICY review_access ON exception_reviews AS RESTRICTIVE TO orbis_runtime
 USING (EXISTS (SELECT FROM session_identity(decode(current_setting('orbis.digest',true),'hex')) p
   WHERE p.role_name IN ('admin','analyst') AND p.workspace=workspace_id AND p.member::text=current_setting('orbis.member',true)))
 WITH CHECK (EXISTS (SELECT FROM session_identity(decode(current_setting('orbis.digest',true),'hex')) p
   WHERE p.role_name IN ('admin','analyst') AND p.workspace=workspace_id AND p.member=actor));
GRANT SELECT ON exception_notes,exception_reviews TO orbis_runtime;
GRANT INSERT (workspace_id,exception_id,author,author_name,body,request_key) ON exception_notes TO orbis_runtime;
GRANT INSERT (workspace_id,exception_id,actor,before_state,after_state,version,request_key) ON exception_reviews TO orbis_runtime;
GRANT UPDATE (state,version,updated_at) ON exceptions TO orbis_runtime;
COMMIT;
