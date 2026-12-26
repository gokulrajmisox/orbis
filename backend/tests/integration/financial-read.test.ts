import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { harness } from "../../scripts/import-client.js";

describe.skipIf(process.env.ORBIS_TEST_APPROVED !== "yes")("workspace financial read APIs", () => {
  let h: Awaited<ReturnType<typeof harness>>;
  let user: Awaited<ReturnType<typeof h.login>>;
  let other: Awaited<ReturnType<typeof h.login>>;
  let invoice: Record<string, any>;
  let transaction: Record<string, any>;
  let accountId: string;
  let persistedException: Record<string, any> | undefined;
  beforeAll(async () => {
    h = await harness(); user = await h.login(1); other = await h.login(2);
    invoice = (await h.admin.query("SELECT i.id,i.number,i.amount::text amount,i.issue_date::text issue_date,i.due_date::text due_date,i.currency,v.name vendor_name FROM invoices i JOIN vendors v ON v.workspace_id=i.workspace_id AND v.id=i.vendor_id WHERE i.workspace_id='00000000-0000-4000-8000-000000000001' ORDER BY i.id DESC LIMIT 1")).rows[0];
    transaction = (await h.admin.query("SELECT t.id,t.reference,t.amount::text amount,t.posted::text posted,t.direction,t.currency,im.account_id FROM transactions t JOIN imports im ON im.workspace_id=t.workspace_id AND im.id=t.import_id WHERE t.workspace_id='00000000-0000-4000-8000-000000000001' ORDER BY t.id DESC LIMIT 1")).rows[0];
    accountId = transaction.account_id;
    persistedException = (await h.admin.query("SELECT e.id,e.type,e.title,e.exposure::text exposure,e.state,rr.run_id,rr.evidence FROM exceptions e JOIN reconciliation_results rr ON rr.workspace_id=e.workspace_id AND rr.id=e.result_id WHERE e.workspace_id='00000000-0000-4000-8000-000000000001' ORDER BY e.created_at DESC,e.id DESC LIMIT 1")).rows[0];
  });
  afterAll(async () => { await h?.close(); });

  it("requires authentication and hides workspace records", async () => {
    expect((await fetch(h.base + "/api/v1/invoices")).status).toBe(401);
    expect((await other.call(`invoices?search=${encodeURIComponent(invoice.number)}`)).data.total).toBe(0);
    expect((await other.call(`invoices/${invoice.id}`)).status).toBe(404);
    expect((await other.call(`transactions/${transaction.id}`)).status).toBe(404);
    if (persistedException) expect((await other.call(`exceptions?runId=${persistedException.run_id}`)).data.total).toBe(0);
    else expect((await other.call("exceptions?search=phase7a-cross-workspace-probe")).data.total).toBe(0);
  });

  it("paginates and filters with exact BIGINT strings and scoped details", async () => {
    const list = await user.call(`invoices?search=${encodeURIComponent(invoice.number)}&page=1&limit=1&sort=amount&order=desc`);
    const expectedMatches = await h.admin.query("SELECT count(*)::int n FROM invoices i JOIN vendors v ON v.workspace_id=i.workspace_id AND v.id=i.vendor_id WHERE i.workspace_id='00000000-0000-4000-8000-000000000001' AND (i.number ILIKE $1 OR v.name ILIKE $1 OR v.code ILIKE $1)", [`%${invoice.number}%`]);
    expect(list.status).toBe(200); expect(list.data).toMatchObject({ total: expectedMatches.rows[0].n, page: 1, limit: 1 });
    expect(typeof list.data.items[0].amount).toBe("string");
    expect(list.data.items[0]).toMatchObject({ amount: expect.any(String), vendor_name: expect.any(String) });
    const detail = await user.call(`invoices/${invoice.id}`);
    expect(detail.data.invoice).toMatchObject({ id: invoice.id, amount: invoice.amount, issue_date: invoice.issue_date, due_date: invoice.due_date });
    expect(typeof detail.data.invoice.allocated_amount).toBe("string");
    expect(Array.isArray(detail.data.invoice.reconciliation_results)).toBe(true);
    // A reference ending in -1 can also match -10 through -19. Compare
    // literal search populations and deterministic page order with PostgreSQL.
    const expectedTx = (await h.admin.query(`
      SELECT t.id,t.amount::text amount,t.direction,t.posted::text posted,im.account_id
      FROM transactions t JOIN imports im ON im.workspace_id=t.workspace_id AND im.id=t.import_id
      WHERE t.workspace_id='00000000-0000-4000-8000-000000000001'
        AND (strpos(lower(t.reference),lower($1))>0 OR strpos(lower(t.description),lower($1))>0
          OR strpos(lower(t.invoice_reference),lower($1))>0 OR strpos(lower(t.counterparty),lower($1))>0)
      ORDER BY t.posted DESC,t.id DESC`,[transaction.reference])).rows;
    const sameDay = expectedTx.filter(row => row.posted === transaction.posted);
    expect(sameDay.some(row => row.id === transaction.id)).toBe(true);
    const search = encodeURIComponent(transaction.reference);
    const tx = await user.call(`transactions?search=${search}&from=${transaction.posted}&to=${transaction.posted}`);
    expect(tx.data.total).toBe(sameDay.length);
    expect(tx.data.items).toMatchObject(sameDay.slice(0,50));
    expect(typeof tx.data.items[0].account_label === "string" || tx.data.items[0].account_label === null).toBe(true);
    expect((await user.call(`transactions?direction=${transaction.direction}&search=${search}`)).data.total).toBe(expectedTx.filter(row => row.direction===transaction.direction).length);
    expect((await user.call(`transactions?accountId=${accountId}&search=${search}`)).data.total).toBe(expectedTx.filter(row => row.account_id===accountId).length);
    const txDetail = await user.call(`transactions/${transaction.id}`);
    expect(txDetail.status).toBe(200);
    expect(txDetail.data.transaction).toMatchObject({ id: transaction.id, amount: transaction.amount, direction: transaction.direction, source_filename: expect.any(String) });
    expect(Array.isArray(txDetail.data.transaction.reconciliation_results)).toBe(true);
    if (persistedException) {
      const exception = await user.call(`exceptions?runId=${persistedException.run_id}&sort=exposure&order=desc`);
      expect(exception.status).toBe(200); expect(exception.data.total).toBeGreaterThan(0);
      const evidence = exception.data.items.find((item: Record<string, any>) => item.id === persistedException!.id);
      expect(evidence).toMatchObject({ id: persistedException.id, type: persistedException.type, exposure: persistedException.exposure, evidence: persistedException.evidence });
    } else {
      const exception = await user.call("exceptions?search=phase7a-empty-result-probe&status=open&sort=exposure&order=desc");
      expect(exception.status).toBe(200); expect(exception.data).toMatchObject({ total: 0, items: [] });
    }
    expect((await user.call("invoices?status=invalid")).status).toBe(400);
  });

  it("counts each invoice once using its latest completed classification", async () => {
    const response = await user.call("overview");
    expect(response.status).toBe(200);
    const {ledger, invoiceCount, invoiceAmount} = response.data;
    expect(ledger.matched + ledger.unresolved).toBe(invoiceCount);
    expect(BigInt(ledger.matchedAmount) + BigInt(ledger.unresolvedAmount)).toBe(BigInt(invoiceAmount));
    const list = await user.call("invoices?status=matched&sort=amount&limit=10");
    expect(list.status).toBe(200);
    expect(list.data.total).toBe(ledger.matched);
    for (const item of list.data.items) expect(item.reconciliation_status).toBe("matched");
    const next = await user.call("invoices?status=matched&sort=amount&limit=10&page=2");
    const ids = [...list.data.items,...next.data.items].map(item => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("returns exact persisted aggregates, stable empty pages and documented routes", async () => {
    const expected = await h.admin.query("SELECT (SELECT count(*)::int FROM invoices WHERE workspace_id='00000000-0000-4000-8000-000000000001' AND issue_date BETWEEN '1900-01-01' AND '2100-01-01') invoice_count,(SELECT coalesce(sum(amount),0)::text FROM invoices WHERE workspace_id='00000000-0000-4000-8000-000000000001' AND issue_date BETWEEN '1900-01-01' AND '2100-01-01') invoice_amount,(SELECT count(*)::int FROM transactions WHERE workspace_id='00000000-0000-4000-8000-000000000001' AND posted BETWEEN '1900-01-01' AND '2100-01-01') transaction_count,(SELECT coalesce(sum(amount),0)::text FROM transactions WHERE workspace_id='00000000-0000-4000-8000-000000000001' AND posted BETWEEN '1900-01-01' AND '2100-01-01') transaction_amount,(SELECT coalesce(sum(amount),0)::text FROM transactions WHERE workspace_id='00000000-0000-4000-8000-000000000001' AND direction='debit' AND posted BETWEEN '1900-01-01' AND '2100-01-01') debit_amount,(SELECT coalesce(sum(amount),0)::text FROM transactions WHERE workspace_id='00000000-0000-4000-8000-000000000001' AND direction='credit' AND posted BETWEEN '1900-01-01' AND '2100-01-01') credit_amount");
    const overview = await user.call("overview?from=1900-01-01&to=2100-01-01");
    expect(overview.status).toBe(200);
    expect(overview.data).toMatchObject({ invoiceCount: expected.rows[0].invoice_count, invoiceAmount: expected.rows[0].invoice_amount, transactionCount: expected.rows[0].transaction_count, transactionAmount: expected.rows[0].transaction_amount });
    expect(overview.data).toMatchObject({ debitAmount: expected.rows[0].debit_amount, creditAmount: expected.rows[0].credit_amount });
    const latestMetrics = await h.admin.query("WITH latest AS (SELECT id FROM reconciliation_runs WHERE workspace_id='00000000-0000-4000-8000-000000000001' AND status='completed' AND cutoff BETWEEN '1900-01-01' AND '2100-01-01' ORDER BY finished_at DESC,id DESC LIMIT 1) SELECT (SELECT count(*)::int FROM invoices i WHERE i.workspace_id='00000000-0000-4000-8000-000000000001' AND i.issue_date BETWEEN '1900-01-01' AND '2100-01-01' AND NOT EXISTS(SELECT FROM reconciliation_results rr JOIN latest x ON x.id=rr.run_id WHERE rr.workspace_id=i.workspace_id AND rr.invoice_id=i.id AND rr.status='matched')) unresolved_count,(SELECT coalesce(sum(i.amount),0)::text FROM invoices i WHERE i.workspace_id='00000000-0000-4000-8000-000000000001' AND i.issue_date BETWEEN '1900-01-01' AND '2100-01-01' AND NOT EXISTS(SELECT FROM reconciliation_results rr JOIN latest x ON x.id=rr.run_id WHERE rr.workspace_id=i.workspace_id AND rr.invoice_id=i.id AND rr.status='matched')) unresolved_amount,(SELECT coalesce(sum(pa.amount),0)::text FROM payment_allocations pa JOIN reconciliation_results rr ON rr.workspace_id=pa.workspace_id AND rr.id=pa.result_id JOIN latest x ON x.id=rr.run_id WHERE pa.workspace_id='00000000-0000-4000-8000-000000000001') matched_volume");
    expect(overview.data).toMatchObject({ unresolvedInvoiceCount: latestMetrics.rows[0].unresolved_count, unresolvedInvoiceAmount: latestMetrics.rows[0].unresolved_amount, matchedPaymentVolume: latestMetrics.rows[0].matched_volume });
    expect(typeof overview.data.invoiceAmount).toBe("string"); expect(typeof overview.data.transactionAmount).toBe("string");
    expect(typeof overview.data.unresolvedInvoiceAmount).toBe("string"); expect(typeof overview.data.matchedPaymentVolume).toBe("string");
    expect(Array.isArray(overview.data.recentImports)).toBe(true); expect(Array.isArray(overview.data.recentRuns)).toBe(true);
    const empty = await other.call("exceptions?search=phase7a-absence-no-record");
    expect(empty.status).toBe(200); expect(empty.data).toMatchObject({ items: [], total: 0, page: 1 });
    const report = await user.call("reports?from=1900-01-01&to=1900-01-02");
    expect(report.status).toBe(200); expect(report.data).toMatchObject({ items: [], total: 0, page: 1, scope: { eachRunCountedOnce: true } });
    const docs = await h.app.inject("/docs/json");
    for (const path of ["/api/v1/overview", "/api/v1/invoices", "/api/v1/invoices/{id}", "/api/v1/transactions", "/api/v1/transactions/{id}", "/api/v1/exceptions", "/api/v1/reports"]) expect(docs.json().paths).toHaveProperty(path);
  });
});
