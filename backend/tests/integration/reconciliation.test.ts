import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { channel } from "node:diagnostics_channel";
import { harness, form } from "../../scripts/import-client.js";

describe.skipIf(process.env.ORBIS_TEST_APPROVED !== "yes")("disposable reconciliation workflow", () => {
  const measurements = new Map<string,{durationMs:number;retrievalMs:number;computeMs:number;persistMs:number;resultCount:number}>();
  const onTiming=(message:unknown)=>{const x=message as {runId?:string;durationMs:number;retrievalMs:number;computeMs:number;persistMs:number;resultCount:number};if(x.runId)measurements.set(x.runId,x);};
  const timingChannel=channel("orbis.reconciliation");
  let h: Awaited<ReturnType<typeof harness>>;
  let user: Awaited<ReturnType<typeof h.login>>;
  let account: string;
  let invoiceImport: string;
  let statementImport: string;
  let runId: string;
  const number = "INV-" + randomUUID().replaceAll("-", "").slice(0, 14).toUpperCase();

  beforeAll(async () => {
    timingChannel.subscribe(onTiming);
    h = await harness();
    user = await h.login();
    account = (await user.call("imports")).data.accounts[0].id;
  });
  afterAll(async () => { timingChannel.unsubscribe(onTiming); await h?.close(); });

  it("persists a real authenticated reconciliation and its exact allocation", async () => {
    const coverage = (await h.admin.query(
      "SELECT (coalesce(max(coverage_to),date '2027-01-01')+10)::text d FROM imports WHERE status='confirmed' AND account_id=$1", [account])).rows[0].d;
    const invoice = await user.call("imports?kind=invoices", "POST", form(
      `Invoice No,Supplier,Invoice date,Due date,Total,Currency\n${number},Synthetic vendor,${coverage},${coverage},250.00,INR`,
    ));
    expect(invoice.status).toBe(200);
    invoiceImport = invoice.data.id;
    expect((await user.call(`imports/${invoiceImport}/confirm`, "POST", {version:invoice.data.preview.version})).data.status).toBe("confirmed");

    const statement = await user.call(`imports?kind=statement&account=${account}&from=${coverage}&to=${coverage}`, "POST", form(
      `Reference,Date,Description,Amount,Direction,Currency,Invoice Reference,Vendor Reference\nBANK-${number},${coverage},Payment ${number},250.00,debit,INR,${number},DEMO`,
    ));
    expect(statement.status).toBe(200);
    statementImport = statement.data.id;
    expect((await user.call(`imports/${statementImport}/confirm`, "POST", {version:statement.data.preview.version,complete:true})).data.status).toBe("confirmed");

    const requestKey = randomUUID();
    const created = await user.call("reconciliation/runs", "POST", {invoiceImport,statementImport,requestKey});
    expect(created.status).toBe(202);
    runId = created.data.run.id;
    expect(created.data.run.status).toBe("queued");

    let current: {status:string;failureCode:string|null} = {status:"queued",failureCode:null};
    const deadline = Date.now() + 10000;
    while (current.status !== "completed" && current.status !== "failed" && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      current = (await user.call(`reconciliation/runs/${runId}`)).data.run;
    }
    expect(current).toMatchObject({status:"completed",failureCode:null});
    const results = await user.call(`reconciliation/runs/${runId}/results`);
    expect(results.status).toBe(200);
    expect(results.data.items).toHaveLength(1);
    expect(results.data.items[0]).toMatchObject({status:"matched",amount_delta:"0"});
    expect(results.data.items[0].evidence).toMatchObject({rule:"exact-v1.1",reason:"UNIQUE_REFERENCE_EXACT_AMOUNT_DATE"});
    expect(results.data.items[0]).toMatchObject({invoice_number:number,vendor_name:"Synthetic vendor",invoice_amount:"25000",invoice_currency:"INR",transaction_reference:`BANK-${number}`,transaction_amount:"25000",transaction_currency:"INR",transaction_date:coverage});
    expect((await h.admin.query("SELECT count(*)::int n FROM payment_allocations a JOIN reconciliation_results r ON r.id=a.result_id WHERE r.run_id=$1",[runId])).rows[0].n).toBe(1);
    const openapi=await h.app.inject("/docs/json");
    expect(openapi.statusCode).toBe(200);
    expect(openapi.json().paths).toHaveProperty("/api/v1/reconciliation/runs/{id}/results");

    const repeated=await user.call("reconciliation/runs","POST",{invoiceImport,statementImport,requestKey});
    expect(repeated.data.run.id).toBe(runId);
    const racing=await Promise.all(Array.from({length:4},()=>user.call("reconciliation/runs","POST",{invoiceImport,statementImport,requestKey})));
    expect(racing.every(x=>x.data.run.id===runId)).toBe(true);
    expect((await user.call("reconciliation/runs?page=1&limit=10")).data.items.some((x:{id:string})=>x.id===runId)).toBe(true);
  }, 60000);

  it("does not reveal a run across workspaces", async () => {
    const other=await h.login(2);
    expect((await other.call(`reconciliation/runs/${runId}`)).status).toBe(404);
    expect((await other.call(`reconciliation/runs/${runId}/results`)).status).toBe(404);
    expect((await other.call("reconciliation/runs","POST",{invoiceImport,statementImport})).status).toBe(403);
  });

  it("rolls back every result when allocation publication fails", async () => {
    const principal=(await h.admin.query("SELECT m.id AS actor,m.workspace_id,v.id AS vendor FROM memberships m JOIN users u ON u.id=m.user_id JOIN vendors v ON v.workspace_id=m.workspace_id WHERE u.email='fixture1@example.invalid' AND m.workspace_id='00000000-0000-4000-8000-000000000001' AND v.code='DEMO'")).rows[0];
    const date=(await h.admin.query("SELECT (coalesce(max(coverage_to),date '2027-01-01')+30)::text d FROM imports WHERE status='confirmed' AND account_id=$1",[account])).rows[0].d as string;
    const prefix="ROLLBACK-"+randomUUID().slice(0,10).toUpperCase(),number=prefix+"-INV";
    const im=(await h.admin.query("INSERT INTO imports(workspace_id,actor,kind,filename,object_key,digest,bytes,parser,status,confirmed_by,confirmed_at,rows) VALUES($1,$2,'invoices',$3,$4,$5,128,'synthetic-test-v1','confirmed',$2,now(),1) RETURNING id",[principal.workspace_id,principal.actor,prefix+"-invoice.csv",prefix+"/invoice",createHash("sha256").update(prefix+":i").digest()])).rows[0].id as string;
    const sm=(await h.admin.query("INSERT INTO imports(workspace_id,actor,kind,filename,object_key,digest,bytes,parser,status,confirmed_by,confirmed_at,rows,account_id,coverage_from,coverage_to,complete) VALUES($1,$2,'statement',$3,$4,$5,128,'synthetic-test-v1','confirmed',$2,now(),1,$6,$7::date,$7::date,true) RETURNING id",[principal.workspace_id,principal.actor,prefix+"-statement.csv",prefix+"/statement",createHash("sha256").update(prefix+":s").digest(),account,date])).rows[0].id as string;
    await h.admin.query("INSERT INTO invoices(workspace_id,import_id,vendor_id,row_no,number,normalized_number,issue_date,due_date,amount) VALUES($1,$2,$3,2,$4,$4,$5::date,$5::date,25000)",[principal.workspace_id,im,principal.vendor,number,date]);
    await h.admin.query("INSERT INTO transactions(workspace_id,import_id,vendor_id,row_no,reference,posted,direction,amount,description,invoice_reference) VALUES($1,$2,$3,2,$4,$5::date,'debit',25000,'Synthetic rollback payment',$6)",[principal.workspace_id,sm,principal.vendor,"BANK-"+number,date,number]);

    const pool=h.db.pool as any, originalConnect=pool.connect;
    const patchClient=(client:any)=>{
      const originalQuery=client.query, query=originalQuery.bind(client), originalRelease=client.release;
      client.query=(statement:any,...values:any[])=>{
        const sql=typeof statement==="string"?statement:statement?.text;
        if(typeof sql==="string"&&sql.startsWith("INSERT INTO payment_allocations"))return Promise.reject(new Error("TEST_INJECTED_ALLOCATION_FAILURE"));
        return query(statement,...values);
      };
      client.release=(...args:any[])=>{client.query=originalQuery;return originalRelease.apply(client,args);};
      return client;
    };
    pool.connect=(...args:any[])=>{
      if(typeof args[0]==="function"){
        const callback=args[0];
        return originalConnect.call(pool,(err:any,client:any,release:any)=>callback(err,client?patchClient(client):client,release));
      }
      return originalConnect.apply(pool,args).then(patchClient);
    };
    try{
      const created=await user.call("reconciliation/runs","POST",{invoiceImport:im,statementImport:sm,requestKey:randomUUID()});
      expect(created.status).toBe(202);const id=created.data.run.id;
      let current=created.data.run;const deadline=Date.now()+10000;
      while(current.status!=="failed"&&Date.now()<deadline){await new Promise(r=>setTimeout(r,100));current=(await user.call(`reconciliation/runs/${id}`)).data.run;}
      expect(current).toMatchObject({status:"failed",failureCode:"PROCESSING_FAILED"});
      expect((await h.admin.query("SELECT count(*)::int n FROM reconciliation_results WHERE run_id=$1",[id])).rows[0].n).toBe(0);
      expect((await h.admin.query("SELECT count(*)::int n FROM payment_allocations a JOIN reconciliation_results r ON r.id=a.result_id WHERE r.run_id=$1",[id])).rows[0].n).toBe(0);
    }finally{pool.connect=originalConnect;}
  },60000);

  it("processes actual 100 and 1000 record fixtures and survives an application restart", async () => {
    const benchUser=user;
    const benchAccount=account;
    const base=(await h.admin.query("SELECT (coalesce(max(coverage_to),date '2027-01-01')+10)::text d FROM imports WHERE status='confirmed' AND account_id=$1",[benchAccount])).rows[0].d as string;
    const addDays=(s:string,n:number)=>{const d=new Date(s+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
    const measured:Array<{records:number;ackMs:number;totalMs:number;databaseRetrievalMs:number;matchingMs:number;resultPersistenceMs:number;resultReadMs:number;pollRetries:number}> = [];
    let firstRun="";
    const principal=(await h.admin.query("SELECT m.id AS actor,m.workspace_id,v.id AS vendor FROM memberships m JOIN users u ON u.id=m.user_id JOIN vendors v ON v.workspace_id=m.workspace_id WHERE u.email='fixture1@example.invalid' AND m.workspace_id='00000000-0000-4000-8000-000000000001' AND v.code='DEMO'")).rows[0];
    for(const n of [100,1000]){
      const date=addDays(base,n===100?0:20), prefix=`PERF-${n}-${randomUUID().slice(0,7).toUpperCase()}`;
      const invoices=Array.from({length:n},(_,i)=>({row_no:i+2,number:`${prefix}-${i}`,normalized_number:`${prefix}-${i}`,amount:"25000",issue_date:date,due_date:date}));
      const transactions=Array.from({length:n},(_,i)=>({row_no:i+2,reference:`BANK-${prefix}-${i}`,invoice_reference:`${prefix}-${i}`,description:`Payment ${prefix}-${i}`,amount:"25000",posted:date}));
      const invMeta=(await h.admin.query("INSERT INTO imports(workspace_id,actor,kind,filename,object_key,digest,bytes,parser,status,confirmed_by,confirmed_at,rows) VALUES($1,$2,'invoices',$3,$4,$5,128,'synthetic-benchmark-v1','confirmed',$2,now(),$6) RETURNING id",[principal.workspace_id,principal.actor,`${prefix}-invoices.csv`,`${prefix}/invoices`,createHash("sha256").update(`${prefix}:invoices`).digest(),n])).rows[0];
      const stmtMeta=(await h.admin.query("INSERT INTO imports(workspace_id,actor,kind,filename,object_key,digest,bytes,parser,status,confirmed_by,confirmed_at,rows,account_id,coverage_from,coverage_to,complete) VALUES($1,$2,'statement',$3,$4,$5,128,'synthetic-benchmark-v1','confirmed',$2,now(),$6,$7,$8::date,$8::date,true) RETURNING id",[principal.workspace_id,principal.actor,`${prefix}-statement.csv`,`${prefix}/statement`,createHash("sha256").update(`${prefix}:statement`).digest(),n,benchAccount,date])).rows[0];
      invoiceImport=invMeta.id;statementImport=stmtMeta.id;
      await h.admin.query("INSERT INTO invoices(workspace_id,import_id,vendor_id,row_no,number,normalized_number,issue_date,due_date,amount) SELECT $1,$2,$3,x.row_no,x.number,x.normalized_number,x.issue_date::date,x.due_date::date,x.amount::bigint FROM jsonb_to_recordset($4::jsonb) x(row_no int,number text,normalized_number text,amount text,issue_date text,due_date text)",[principal.workspace_id,invoiceImport,principal.vendor,JSON.stringify(invoices)]);
      await h.admin.query("INSERT INTO transactions(workspace_id,import_id,vendor_id,row_no,reference,posted,direction,amount,description,invoice_reference) SELECT $1,$2,$3,x.row_no,x.reference,x.posted::date,'debit',x.amount::bigint,x.description,x.invoice_reference FROM jsonb_to_recordset($4::jsonb) x(row_no int,reference text,invoice_reference text,description text,amount text,posted text)",[principal.workspace_id,statementImport,principal.vendor,JSON.stringify(transactions)]);
      const started=performance.now();
      const ack=await benchUser.call("reconciliation/runs","POST",{invoiceImport,statementImport,requestKey:randomUUID()});
      expect(ack.status).toBe(202);const ackMs=performance.now()-started;const id=ack.data.run.id;
      if(!firstRun)firstRun=id;
      let current=ack.data.run as {status:string;failureCode:string|null},pollRetries=0;const deadline=Date.now()+30000;
      while(current.status!=="completed"&&current.status!=="failed"&&Date.now()<deadline){await new Promise(r=>setTimeout(r,500));const poll=await benchUser.call(`reconciliation/runs/${id}`);if(poll.status!==200||!poll.data?.run){pollRetries++;continue;}current=poll.data.run;}
      expect(current).toMatchObject({status:"completed",failureCode:null});
      const readStart=performance.now();const page=await benchUser.call(`reconciliation/runs/${id}/results?limit=100`);
      expect(page.data.items).toHaveLength(100);
      const phases=measurements.get(id);expect(phases?.resultCount).toBe(n);
      measured.push({records:n,ackMs:Math.round(ackMs),totalMs:Math.round(performance.now()-started),databaseRetrievalMs:phases!.retrievalMs,matchingMs:phases!.computeMs,resultPersistenceMs:phases!.persistMs,resultReadMs:Math.round(performance.now()-readStart),pollRetries});
    }
    process.stdout.write("stage6b-synthetic-performance "+JSON.stringify(measured)+"\n");
    await h.close();h=await harness();
    user=await h.login();
    expect((await user.call(`reconciliation/runs/${firstRun}`)).data.run.status).toBe("completed");
  },180000);
});
