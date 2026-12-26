import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Pool, PoolClient, QueryConfig } from "pg";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { channel } from "node:diagnostics_channel";
import { Fault, allowed, type Auth } from "../auth/service.js";
import { readSql } from "../auth/read.js";
import { reconcile, type Invoice, type Transaction, type Result } from "./engine.js";

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const RULE = "exact-v1.1";
const leaseSeconds = 120;
const metrics = channel("orbis.reconciliation");
const bulkInsert = (c: PoolClient, text: string, values: unknown[]) =>
  c.query({ text, values, query_timeout: 30000 } as unknown as QueryConfig);

type Principal = { workspace: string; member: string; role_name: string; recent: boolean };
type Run = {
  id: string; workspace_id: string; invoice_import: string; statement_import: string;
  actor: string; cutoff: string; engine: string; request_key: string; status: string;
  created_at: string; started_at: string | null; finished_at: string | null;
  attempts: number; failure_code: string | null;
};
type StoredResult = {
  id: string; invoice_id: string | null; transaction_id: string | null;
  original_id: string | null; status: string; amount_delta: string | null;
  date_delta: number | null; evidence: Record<string, unknown>;
};

function page(r: FastifyRequest) {
  const q = r.query as { page?: string; limit?: string; status?: string };
  const n = Number(q.page ?? 1), limit = Number(q.limit ?? 50);
  if (!Number.isInteger(n) || n < 1 || n > 100000 || !Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new Fault(400, "INVALID_PAGE");
  return { offset: (n - 1) * limit, limit, status: q.status };
}

export function reconciliationRoutes(pool: Pool, auth: Auth, secret: string, cookie: string) {
  return async function routes(api: FastifyInstance) {
    const token = (r: FastifyRequest) => r.cookies[cookie];
    const digest = (r: FastifyRequest) => {
      const t = token(r);
      if (!t || !/^\w{64}$/.test(t)) throw new Fault(401, "UNAUTHENTICATED");
      return createHmac("sha256", secret).update(t).digest();
    };
    async function read(r: FastifyRequest, projection: string, args: unknown[] = []) {
      const d = digest(r);
      const result = await pool.query<Principal & Record<string, any>>(readSql(false, false, projection), [d, ...args]);
      const p = result.rows[0];
      if (!p) throw new Fault(401, "UNAUTHENTICATED");
      if (!allowed(p.role_name, "read")) throw new Fault(403, "READ_PERMISSION_REQUIRED");
      return p;
    }
    api.addHook("preHandler", async (r) => {
      if (r.method === "GET" || r.method === "HEAD") return;
      const p = await auth.execute(token(r), "me");
      if (!p || !("permissions" in p) || !p.permissions?.includes("write"))
        throw new Fault(403, "RECONCILIATION_PERMISSION_REQUIRED");
      const csrf = r.headers["x-csrf-token"];
      if (typeof csrf !== "string" || !/^[a-f0-9]{64}$/.test(csrf) || !timingSafeEqual(Buffer.from(p.csrfToken), Buffer.from(csrf)))
        throw new Fault(403, "REFRESH_SESSION_AND_RETRY");
    });

    async function scoped<T>(d: Buffer, fn: (c: PoolClient, p: Principal) => Promise<T>, queryTimeout=5000) {
      const c = await pool.connect();
      const connectionParameters=(c as unknown as {connectionParameters:{query_timeout:number}}).connectionParameters;
      const previousTimeout=connectionParameters.query_timeout;
      connectionParameters.query_timeout=queryTimeout;
      let broken = false;
      try {
        await c.query("BEGIN");
        const p = (await c.query<Principal & { member: string }>(readSql(false, false, "true AS writer"), [d])).rows[0];
        if (!p) throw new Fault(401, "UNAUTHENTICATED");
        if (!allowed(p.role_name, "write")) throw new Fault(403, "RECONCILIATION_PERMISSION_REQUIRED");
        const value = await fn(c, p);
        await c.query("COMMIT");
        return value;
      } catch (e) {
        try { await c.query("ROLLBACK"); } catch { broken = true; }
        throw e;
      } finally { connectionParameters.query_timeout=previousTimeout;c.release(broken); }
    }

    const inFlight = new Map<string, Promise<void>>();
    async function launchJob(id: string, d: Buffer) {
      if (inFlight.has(id)) return inFlight.get(id);
      const job = runJob(id, d).finally(() => inFlight.delete(id));
      inFlight.set(id, job);
      return job;
    }
    async function runJob(id: string, d: Buffer) {
      const started = performance.now();
      let stage="claim";
      let retrievalMs=0,computeMs=0,persistMs=0,resultCount=0;
      let run: Run | undefined;
      try {
        run = await scoped(d, async (c, p) => {
          await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,6))", [p.workspace]);
          const row = (await c.query<Run>("SELECT * FROM reconciliation_runs WHERE id=$1 FOR UPDATE", [id])).rows[0];
          if (!row || row.workspace_id !== p.workspace) throw new Fault(404, "RUN_NOT_FOUND");
          if (row.status === "completed" || row.status === "failed") return undefined;
          const claimed = await c.query<Run>(
            `UPDATE reconciliation_runs SET status='running',started_at=coalesce(started_at,now()),
             lease_until=now()+($2::text||' seconds')::interval,attempts=attempts+1,failure_code=NULL
             WHERE id=$1 AND (status='queued' OR (status='running' AND lease_until<now())) RETURNING *`,
            [id, leaseSeconds],
          );
          if (!claimed.rowCount) return undefined;
          await c.query("INSERT INTO audit_logs(workspace_id,actor,action,target_type,target_id,metadata,outcome) VALUES($1,$2,'reconciliation_started','run',$3,'{}','success')", [p.workspace, p.member, id]);
          return claimed.rows[0];
        },30000);
        if (!run) return;

        stage="retrieve";
        const retrieveStarted=performance.now();
        const input = await scoped(d, async (c, p) => {
          const header = (await c.query<{ coverage_complete: boolean; coverage_from: string; coverage_to: string; cutoff: string; window_days: number }>(
            `SELECT s.complete AS coverage_complete,s.coverage_from::text,s.coverage_to::text,r.cutoff::text,rule.window_days
             FROM reconciliation_runs r JOIN imports s ON s.id=r.statement_import AND s.workspace_id=r.workspace_id
             JOIN matching_rules rule ON rule.id=r.rule_id AND rule.workspace_id=r.workspace_id
             WHERE r.id=$1`, [id])).rows[0];
          if (!header) throw new Fault(409, "RUN_INPUTS_UNAVAILABLE");
          const inv = (await c.query<any>(
            `SELECT id,vendor_id,number,normalized_number,amount::text,currency,due_date::text AS due
             FROM invoices WHERE workspace_id=$1 AND import_id=$2 ORDER BY id`, [p.workspace, run!.invoice_import])).rows;
          const tx = (await c.query<any>(
            `SELECT id,reference,invoice_reference,description,vendor_id,amount::text,currency,direction,posted::text
             FROM transactions WHERE workspace_id=$1 AND import_id=$2 ORDER BY id`, [p.workspace, run!.statement_import])).rows;
          return {
            header,
            invoices: inv.map((x): Invoice => ({ id:x.id,vendorId:x.vendor_id,number:x.number,normalizedNumber:x.normalized_number,amount:BigInt(x.amount),currency:x.currency,due:x.due })),
            transactions: tx.map((x): Transaction => ({ id:x.id,reference:x.reference,invoiceReference:x.invoice_reference,description:x.description,vendorId:x.vendor_id,amount:BigInt(x.amount),currency:x.currency,direction:x.direction,posted:x.posted })),
          };
        },30000);
        retrievalMs=performance.now()-retrieveStarted;
        stage="compute"; const computeStarted=performance.now();
        const decisions = reconcile({ invoices: input.invoices, transactions: input.transactions,
          coverageComplete: input.header.coverage_complete, coverageFrom:input.header.coverage_from, cutoff: input.header.cutoff, windowDays: input.header.window_days });
        computeMs=performance.now()-computeStarted;resultCount=decisions.length;

        stage="persist"; const persistStarted=performance.now();
        await scoped(d, async (c, p) => {
          await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,7))", [p.workspace]);
          const current = (await c.query<{ status: string }>("SELECT status FROM reconciliation_runs WHERE id=$1 FOR UPDATE", [id])).rows[0];
          if (!current || current.status !== "running") throw new Fault(409, "RUN_STATE_CHANGED");
          const allocations = (await c.query<{ invoice_id: string | null; transaction_id: string | null }>(
            `SELECT DISTINCT rr.invoice_id,rr.transaction_id FROM reconciliation_results rr
             WHERE rr.workspace_id=$1 AND rr.status='matched' AND rr.run_id<>$2
             AND (rr.invoice_id=ANY($3::uuid[]) OR rr.transaction_id=ANY($4::uuid[]))`,
            [p.workspace, id, input.invoices.map(x=>x.id), input.transactions.map(x=>x.id)])).rows;
          const blockedInvoices = new Set(allocations.map(x=>x.invoice_id).filter(Boolean));
          const blockedTransactions = new Set(allocations.map(x=>x.transaction_id).filter(Boolean));
          const safe = decisions.map((x) => {
            if (x.status !== "matched" || (!blockedInvoices.has(x.invoiceId) && !blockedTransactions.has(x.transactionId))) return x;
            return { ...x, status: "manual_review" as const, delta: null, dateDelta: null,
              evidence: { ...x.evidence, reason: "EXISTING_ACTIVE_ALLOCATION", rule: RULE } };
          });
          const duplicateGroups = new Map<string,string[]>();
          for (const i of input.invoices) { const k=(i.vendorId??"")+"|"+i.normalizedNumber.toUpperCase(); const xs=duplicateGroups.get(k)??[]; xs.push(i.id);duplicateGroups.set(k,xs); }
          const values: StoredResult[] = safe.map((x: Result) => {
            let originalId=x.originalId;
            if (x.status === "duplicate" && x.invoiceId) {
              const inv=input.invoices.find(q=>q.id===x.invoiceId)!;
              const ids=duplicateGroups.get((inv.vendorId??"")+"|"+inv.normalizedNumber.toUpperCase())??[];
              originalId=ids.find(v=>v!==x.invoiceId)??null;
            }
            // The persisted duplicate schema describes an invoice candidate,
            // not an allocation. Preserve any associated payment as evidence
            // while keeping it out of the relational allocation columns.
            const duplicateCandidate = x.status === "duplicate" && x.invoiceId !== null && x.transactionId !== null;
            return { id:randomUUID(),invoice_id:x.invoiceId,transaction_id:duplicateCandidate?null:x.transactionId,original_id:originalId,
              status:x.status,amount_delta:x.delta?.toString()??null,date_delta:x.dateDelta,evidence:{...x.evidence,...(duplicateCandidate?{candidateTransactionId:x.transactionId}:{}),rule:RULE} };
          });
          for (let i=0;i<values.length;i+=1000) {
            const batch=values.slice(i,i+1000);
            await bulkInsert(c,
              `INSERT INTO reconciliation_results(id,workspace_id,run_id,invoice_id,transaction_id,original_id,status,amount_delta,date_delta,evidence)
               SELECT x.id,$1,$2,x.invoice_id,x.transaction_id,x.original_id,x.status,x.amount_delta::bigint,x.date_delta,x.evidence
               FROM jsonb_to_recordset($3::jsonb) x(id uuid,invoice_id uuid,transaction_id uuid,original_id uuid,status text,amount_delta text,date_delta integer,evidence jsonb)`,
              [p.workspace,id,JSON.stringify(batch)]);
          }
          const matched=values.filter(x=>x.status==="matched");
          if(matched.length) await bulkInsert(c,
            `INSERT INTO payment_allocations(workspace_id,result_id,amount)
             SELECT $1,x.id::uuid,x.amount::bigint FROM jsonb_to_recordset($2::jsonb) x(id text,amount text)`,
            [p.workspace,JSON.stringify(matched.map(x=>({id:x.id,amount:input.invoices.find(i=>i.id===x.invoice_id)!.amount.toString()})))]);
          const exceptionTypes: Record<string,string>={pending:"pending",duplicate:"duplicate_invoice",missing_payment:"missing_payment",amount_mismatch:"amount_mismatch",unmatched:"unmatched_transaction",manual_review:"manual_review"};
          const issues=values.filter(x=>x.status!=="matched").map(x=>({result_id:x.id,type:exceptionTypes[x.status],severity:x.status==="missing_payment"||x.status==="amount_mismatch"?"high":"medium",title:String(x.evidence.reason??x.status).replaceAll("_"," "),exposure:x.status==="amount_mismatch"&&x.amount_delta?String(BigInt(x.amount_delta)<0n?-BigInt(x.amount_delta):BigInt(x.amount_delta)):null}));
          if(issues.length) await bulkInsert(c,
            `INSERT INTO exceptions(workspace_id,result_id,type,severity,title,exposure)
             SELECT $1,x.result_id::uuid,x.type,x.severity,x.title,x.exposure::bigint FROM jsonb_to_recordset($2::jsonb) x(result_id text,type text,severity text,title text,exposure text)`,
            [p.workspace,JSON.stringify(issues)]);
          await c.query("UPDATE reconciliation_runs SET status='completed',finished_at=now(),lease_until=NULL WHERE id=$1",[id]);
          await c.query("INSERT INTO audit_logs(workspace_id,actor,action,target_type,target_id,metadata,outcome) VALUES($1,$2,'reconciliation_completed','run',$3,jsonb_build_object('results',$4::int),'success')",[p.workspace,run!.actor,id,values.length]);
        },30000);
        persistMs=performance.now()-persistStarted;
      } catch (e) {
        const pg = e as { code?: unknown; constraint?: unknown };
        const code=e instanceof Fault?e.code:typeof pg.code==="string"&&/^[0-9A-Z]{5}$/.test(pg.code)?"DATABASE_"+pg.code:e instanceof Error&&/timeout/i.test(e.message)?"DATABASE_TIMEOUT":e instanceof TypeError?"PROCESSING_TYPE_ERROR":"PROCESSING_FAILED";
        const safeMessage=e instanceof Error?e.message.replace(/[\r\n\t]/g," ").replace(/(?:postgres(?:ql)?:\/\/|[\w.+-]+@[\w.-]+|\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b|\b\d{6,}\b)/gi,"[redacted]").slice(0,160):"non-error exception";
        try { api.log.error({event:"reconciliation_job_failed",runId:id,stage,code,exceptionName:e instanceof Error?e.name:"unknown",safeMessage,attempts:run?.attempts,workerOwner:globalThis.process.pid,leaseSeconds,leaseState:run?"claimed":"unclaimed",constraint:typeof pg.constraint==="string"&&/^[a-zA-Z0-9_]{1,80}$/.test(pg.constraint)?pg.constraint:undefined}); } catch { /* diagnostics must not interfere with state persistence */ }
        if(globalThis.process?.env.ORBIS_TEST_APPROVED==="yes") { try { console.error("RECONCILIATION_DIAGNOSTIC",JSON.stringify({runId:id,stage,code,exceptionName:e instanceof Error?e.name:"unknown",safeMessage,attempts:run?.attempts,workerOwner:globalThis.process.pid,leaseState:run?"claimed":"unclaimed"})); } catch { /* test diagnostics are best effort */ } }
        if (run) await scoped(d, async(c,p)=>{
          await c.query("UPDATE reconciliation_runs SET status='failed',finished_at=now(),lease_until=NULL,failure_code=$2 WHERE id=$1 AND status='running'",[id,code]);
          await c.query("INSERT INTO audit_logs(workspace_id,actor,action,target_type,target_id,metadata,outcome) VALUES($1,$2,'reconciliation_failed','run',$3,jsonb_build_object('code',$4::text),'failed')",[p.workspace,run!.actor,id,code]);
        },30000).catch(()=>{});
      } finally {
        if(metrics.hasSubscribers) metrics.publish({runId:id,durationMs:Math.round(performance.now()-started),retrievalMs:Math.round(retrievalMs),computeMs:Math.round(computeMs),persistMs:Math.round(persistMs),resultCount});
        api.log.info({event:"reconciliation_job_finished",runId:id,durationMs:Math.round(performance.now()-started),retrievalMs:Math.round(retrievalMs),computeMs:Math.round(computeMs),persistMs:Math.round(persistMs),resultCount});
      }
    }

    api.post<{Body:{invoiceImport:string;statementImport:string;requestKey?:string}}>("/runs", {schema:{
      summary:"Create or retrieve an idempotent reconciliation run",tags:["Reconciliation"],security:[{session:[],csrf:[]}],
      body:{type:"object",additionalProperties:false,required:["invoiceImport","statementImport"],properties:{invoiceImport:{type:"string",format:"uuid"},statementImport:{type:"string",format:"uuid"},requestKey:{type:"string",format:"uuid"}}},
      response:{202:{type:"object",properties:{run:{type:"object",additionalProperties:true}}}},
    }}, async (r,res) => {
      const body=r.body as {invoiceImport:string;statementImport:string;requestKey?:string};
      if(!body||!uuid.test(body.invoiceImport)||!uuid.test(body.statementImport)||body.invoiceImport===body.statementImport|| (body.requestKey!==undefined&&!uuid.test(body.requestKey))) throw new Fault(400,"INVALID_RUN_SCOPE");
      const d=digest(r),requestKey=body.requestKey??randomUUID();
      const run=await scoped(d,async(c,p)=>{
        await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,6))",[p.workspace]);
        const files=(await c.query<any>("SELECT id,kind,status,coverage_to::text,complete FROM imports WHERE workspace_id=$1 AND id=ANY($2::uuid[])",[p.workspace,[body.invoiceImport,body.statementImport]])).rows;
        const invoice=files.find(x=>x.id===body.invoiceImport), statement=files.find(x=>x.id===body.statementImport);
        if(!invoice||!statement) throw new Fault(404,"IMPORT_NOT_FOUND");
        if(invoice.kind!=="invoices"||statement.kind!=="statement"||invoice.status!=="confirmed"||statement.status!=="confirmed") throw new Fault(409,"CONFIRMED_COMPATIBLE_IMPORTS_REQUIRED");
        let rule=(await c.query<any>("SELECT id,window_days FROM matching_rules WHERE workspace_id=$1 AND policy='exact-v1' ORDER BY version DESC LIMIT 1",[p.workspace])).rows[0];
        if(!rule){
          rule=(await c.query<any>("INSERT INTO matching_rules(workspace_id,version,actor,tolerance,window_days,require_reference,hold_duplicates,policy) VALUES($1,1,$2,0,5,true,true,'exact-v1') RETURNING id,window_days",[p.workspace,p.member])).rows[0];
        }
        const old=(await c.query<Run>("SELECT * FROM reconciliation_runs WHERE workspace_id=$1 AND request_key=$2",[p.workspace,requestKey])).rows[0];
        if(old){if(old.invoice_import!==body.invoiceImport||old.statement_import!==body.statementImport)throw new Fault(409,"IDEMPOTENCY_KEY_CONFLICT");return old;}
        const same=(await c.query<Run>("SELECT * FROM reconciliation_runs WHERE workspace_id=$1 AND invoice_import=$2 AND statement_import=$3 AND rule_id=$4 AND cutoff=$5::date AND engine=$6",[p.workspace,body.invoiceImport,body.statementImport,rule.id,statement.coverage_to,RULE])).rows[0];
        if(same) return same;
        const active=(await c.query<{id:string;status:string;stale:boolean}>(
          "SELECT id,status,(status='running' AND lease_until<now()) AS stale FROM reconciliation_runs WHERE workspace_id=$1 AND status IN ('queued','running') FOR UPDATE",
          [p.workspace])).rows[0];
        if(active?.stale){
          await c.query("UPDATE reconciliation_runs SET status='failed',finished_at=now(),lease_until=NULL,failure_code='WORKER_LEASE_EXPIRED' WHERE id=$1 AND status='running'",[active.id]);
          await c.query("INSERT INTO audit_logs(workspace_id,actor,action,target_type,target_id,metadata,outcome) VALUES($1,$2,'reconciliation_failed','run',$3,jsonb_build_object('code','WORKER_LEASE_EXPIRED'),'failed')",[p.workspace,p.member,active.id]);
        }else if(active){
          throw new Fault(409,"RECONCILIATION_ALREADY_ACTIVE");
        }
        const created=(await c.query<Run>("INSERT INTO reconciliation_runs(workspace_id,invoice_import,statement_import,rule_id,actor,cutoff,engine,request_key) VALUES($1,$2,$3,$4,$5,$6::date,$7,$8) RETURNING *",[p.workspace,body.invoiceImport,body.statementImport,rule.id,p.member,statement.coverage_to,RULE,requestKey])).rows[0]!;
        await c.query("INSERT INTO audit_logs(workspace_id,actor,action,target_type,target_id,request_key,metadata,outcome) VALUES($1,$2,'reconciliation_requested','run',$3,$4,'{}','success')",[p.workspace,p.member,created.id,requestKey]);
        return created;
      });
      if(run.status==="queued") { void launchJob(run.id,d); res.code(202); }
      return {run:publicRun(run)};
    });

    api.get("/runs", {
      schema: {
        summary: "List workspace reconciliation runs",
        tags: ["Reconciliation"],
        security: [{ session: [] }],
        querystring: { type: "object", additionalProperties: false, properties: {
          page: { type: "string", pattern: "^[1-9][0-9]*$" }, limit: { type: "string", pattern: "^[1-9][0-9]*$" },
          status: { type: "string", enum: ["queued", "running", "completed", "failed"] },
        } },
      },
    }, async (r) => {
      const pg=page(r); if(pg.status&&!['queued','running','completed','failed'].includes(pg.status))throw new Fault(400,"INVALID_STATUS");
      const p=await read(r,`(SELECT coalesce(json_agg(x),'[]') FROM (SELECT id,invoice_import,statement_import,engine,request_key,status,created_at,started_at,finished_at,attempts,failure_code FROM reconciliation_runs WHERE workspace_id=l.workspace AND ($2::text IS NULL OR status=$2) ORDER BY created_at DESC,id LIMIT $3 OFFSET $4) x) items`,[pg.status??null,pg.limit,pg.offset]);
      return {items:(p.items as Run[]).map(publicRun),page:Number((r.query as any).page??1),limit:pg.limit};
    });
    api.get<{Params:{id:string}}>("/runs/:id", {
      schema: { summary: "Retrieve reconciliation run status", tags: ["Reconciliation"], security: [{ session: [] }],
        params: { type: "object", required: ["id"], properties: { id: { type: "string", format: "uuid" } } } },
    }, async (r) => {
      const id=(r.params as {id:string}).id;if(!uuid.test(id))throw new Fault(404,"RUN_NOT_FOUND");
      const p=await read(r,"(SELECT row_to_json(x) FROM (SELECT id,invoice_import,statement_import,engine,request_key,status,created_at,started_at,finished_at,attempts,failure_code FROM reconciliation_runs WHERE workspace_id=l.workspace AND id=$2) x) item",[id]);
      if(!p.item)throw new Fault(404,"RUN_NOT_FOUND");
      if(p.item.status==="queued"||p.item.status==="running")void launchJob(id,digest(r));
      return {run:publicRun(p.item)};
    });
    api.get<{Params:{id:string}}>("/runs/:id/results", {
      schema: { summary: "List persisted reconciliation results and evidence", tags: ["Reconciliation"], security: [{ session: [] }],
        params: { type: "object", required: ["id"], properties: { id: { type: "string", format: "uuid" } } },
        querystring: { type: "object", additionalProperties: false, properties: { page: { type: "string", pattern: "^[1-9][0-9]*$" }, limit: { type: "string", pattern: "^[1-9][0-9]*$" } } } },
    }, async (r) => {
      const id=(r.params as {id:string}).id;if(!uuid.test(id))throw new Fault(404,"RUN_NOT_FOUND");
      const pg=page(r); const p=await read(r,`(SELECT row_to_json(x) FROM (SELECT status FROM reconciliation_runs WHERE workspace_id=l.workspace AND id=$2) x) item,
        (SELECT coalesce(json_agg(x),'[]') FROM (SELECT rr.id,rr.invoice_id,rr.transaction_id,rr.original_id,rr.status,rr.amount_delta::text,rr.date_delta,rr.evidence,rr.created_at,
          i.number invoice_number,i.amount::text invoice_amount,i.currency invoice_currency,i.issue_date::text invoice_issue_date,i.due_date::text invoice_due_date,v.name vendor_name,
          t.reference transaction_reference,t.description transaction_description,t.amount::text transaction_amount,t.currency transaction_currency,t.direction transaction_direction,t.posted::text transaction_date
          FROM reconciliation_results rr LEFT JOIN invoices i ON i.id=rr.invoice_id AND i.workspace_id=rr.workspace_id
          LEFT JOIN vendors v ON v.id=i.vendor_id AND v.workspace_id=i.workspace_id
          LEFT JOIN transactions t ON t.id=rr.transaction_id AND t.workspace_id=rr.workspace_id
          WHERE rr.workspace_id=l.workspace AND rr.run_id=$2 ORDER BY rr.id LIMIT $3 OFFSET $4) x) items`,[id,pg.limit,pg.offset]);
      if(!p.item)throw new Fault(404,"RUN_NOT_FOUND");
      return {status:p.item.status,items:p.items,page:Number((r.query as any).page??1),limit:pg.limit};
    });
    api.addHook("onClose",async()=>{await Promise.allSettled(inFlight.values());});
  };
}

function publicRun(r: Run) { return {id:r.id,invoiceImport:r.invoice_import,statementImport:r.statement_import,engine:r.engine,requestKey:r.request_key,status:r.status,createdAt:r.created_at,startedAt:r.started_at,finishedAt:r.finished_at,attempts:r.attempts,failureCode:r.failure_code}; }
