import {directoryRoutes} from './directory.js'
import { states, categories, investigationRoutes } from "./investigations.js";
import { reportProjection, reportCsv, type Filters, type Summary } from "./reports.js";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { createHmac } from "node:crypto";
import { Fault, allowed, type Auth } from "../auth/service.js";
import { readSql } from "../auth/read.js";

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const date = /^\d{4}-\d{2}-\d{2}$/;
const statuses = new Set([
  "matched",
  "amount_mismatch",
  "duplicate",
  "missing_payment",
  "unmatched",
  "pending",
  "manual_review",
]);
const pageQuery = {
  type: "object",
  additionalProperties: false,
  properties: {
    page: { type: "string", pattern: "^[1-9][0-9]*$" },
    limit: { type: "string", pattern: "^[1-9][0-9]*$", maxLength: 3 },
    search: { type: "string", maxLength: 120 },
    status: { type: "string" },
    from: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
    to: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
    sort: { type: "string" },
    order: { type: "string", enum: ["asc", "desc"] },
  },
};
type Principal = { workspace: string; member: string; role_name: string };
type Query = Filters & {
  exceptionId?: string;
  page?: string;
  limit?: string;
  search?: string;
  status?: string;
  from?: string;
  to?: string;
  sort?: string;
  order?: string;
  runId?: string;
  type?: string;
  accountId?: string;
  vendorId?: string;
  direction?: string;
};

function pagination(r: FastifyRequest) {
  const q = r.query as Query;
  const page = Number(q.page ?? 1),
    limit = Number(q.limit ?? 50);
  if (!Number.isInteger(page) || page < 1 || page > 100000 || !Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new Fault(400, "INVALID_PAGE");
  for (const value of [q.from, q.to])
    if (
      value &&
      (!date.test(value) ||
        Number.isNaN(Date.parse(value)) ||
        new Date(value + "T00:00:00.000Z").toISOString().slice(0, 10) !== value)
    )
      throw new Fault(400, "INVALID_DATE_RANGE");
  if (q.from && q.to && q.from > q.to) throw new Fault(400, "INVALID_DATE_RANGE");
  return { q, page, limit, offset: (page - 1) * limit };
}

export function financialRoutes(pool: Pool, auth: Auth, secret: string, cookie: string) {
  return async function routes(api: FastifyInstance) {
    const timings = new WeakMap<
      FastifyRequest,
      {
        requestStart: number;
        acquireMs: number;
        queryMs: number;
        serialize?: number;
        identity?: number;
        lock?: number;
        auth?: number;
      }
    >();
    if (
      process.env.NODE_ENV === "development" ||
      (process.env.NODE_ENV === "test" && process.env.ORBIS_TEST_APPROVED === "yes")
    ) {
      api.addHook("onRequest", async (request) =>
        timings.set(request, { requestStart: performance.now(), acquireMs: 0, queryMs: 0 }),
      );
      api.addHook("preSerialization", async (r, _reply, value) => {
        const t = timings.get(r);
        if (t) t.serialize = performance.now();
        return value;
      });
      api.addHook("onSend", async (request, reply, payload) => {
        const timing = timings.get(request);
        if (timing)
          reply.header(
            "server-timing",
            `auth;dur=${timing.auth ?? 0}, identity;dur=${timing.identity ?? 0}, contextLock;dur=${timing.lock ?? 0}, serialize;dur=${timing.serialize ? (performance.now() - timing.serialize).toFixed(3) : 0}, pool;dur=${timing.acquireMs.toFixed(1)}, database;dur=${timing.queryMs.toFixed(1)}, app;dur=${(performance.now() - timing.requestStart).toFixed(1)}`,
          );
        return payload;
      });
    }
    const read = async (r: FastifyRequest, projection: string, args: unknown[] = []) => {
      const authStart = performance.now();
      const token = r.cookies[cookie];
      if (!token || !/^\w{64}$/.test(token)) throw new Fault(401, "UNAUTHENTICATED");
      const digest = createHmac("sha256", secret).update(token).digest();
      const timing = timings.get(r);
      if (timing) timing.auth = performance.now() - authStart;
      const acquireStart = performance.now();
      const client = await pool.connect();
      if (timing) timing.acquireMs += performance.now() - acquireStart;
      let result;
      const queryStart = performance.now();
      try {
        result = await client.query<Principal & Record<string, any>>(readSql(false, false, projection, !!timing), [
          digest,
          ...args,
        ]);
      } finally {
        if (timing) timing.queryMs += performance.now() - queryStart;
        client.release();
      }
      const principal = result.rows[0];
      if (!principal) throw new Fault(401, "UNAUTHENTICATED");
      if (!allowed(principal.role_name, "read")) throw new Fault(403, "READ_PERMISSION_REQUIRED");
      if (timing) {
        timing.identity = Number(principal.identity_ms);
        timing.lock = Number(principal.lock_ms);
      }
      if (timing) timing.auth = Number(timing.auth?.toFixed(3));
      return principal;
    };

    api.get(
      "/overview",
      {
        schema: {
          summary: "Workspace financial overview",
          tags: ["Financial read"],
          security: [{ session: [] }],
          querystring: {
            type: "object",
            additionalProperties: false,
            properties: {
              from: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              to: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
            },
          },
        },
      },
      async (r) => {
        const { q } = pagination(r);
        const p = await read(
          r,
          `(
        WITH latest AS (SELECT id FROM reconciliation_runs WHERE workspace_id=l.workspace AND status='completed' AND ($2::date IS NULL OR cutoff >= $2::date) AND ($3::date IS NULL OR cutoff <= $3::date) ORDER BY finished_at DESC,id DESC LIMIT 1),
        outcomes AS (SELECT rr.status,count(*)::int n,coalesce(sum(abs(rr.amount_delta)),0)::text discrepancy FROM reconciliation_results rr JOIN latest x ON x.id=rr.run_id WHERE rr.workspace_id=l.workspace GROUP BY rr.status),
        matched_invoice_scope AS MATERIALIZED (SELECT rr.invoice_id FROM reconciliation_results rr JOIN latest x ON x.id=rr.run_id WHERE rr.workspace_id=l.workspace AND rr.status='matched' AND rr.invoice_id IS NOT NULL GROUP BY rr.invoice_id),
        current_invoice AS (
          SELECT DISTINCT ON (rr.invoice_id) rr.invoice_id,rr.status
          FROM reconciliation_results rr JOIN reconciliation_runs r ON r.workspace_id=rr.workspace_id AND r.id=rr.run_id
          WHERE rr.workspace_id=l.workspace AND rr.invoice_id IS NOT NULL AND r.status='completed'
          ORDER BY rr.invoice_id,r.finished_at DESC,rr.id DESC
        ),
        bill AS (SELECT count(*) FILTER(WHERE c.status='matched')::int current_n,
          coalesce(sum(i.amount) FILTER(WHERE c.status='matched'),0)::text current_amount,
          coalesce(sum(i.amount) FILTER(WHERE c.status IS DISTINCT FROM 'matched'),0)::text outstanding, count(*)::int n,coalesce(sum(i.amount),0)::text amount,coalesce(sum(i.amount) FILTER(WHERE m.invoice_id IS NOT NULL),0)::text matched_amount,count(*) FILTER(WHERE m.invoice_id IS NULL)::int unresolved_n,coalesce(sum(i.amount) FILTER(WHERE m.invoice_id IS NULL),0)::text unresolved_amount FROM invoices i LEFT JOIN current_invoice c ON c.invoice_id=i.id LEFT JOIN matched_invoice_scope m ON m.invoice_id=i.id WHERE i.workspace_id=l.workspace AND ($2::date IS NULL OR i.issue_date >= $2::date) AND ($3::date IS NULL OR i.issue_date <= $3::date)),
        payments AS (SELECT count(*)::int n,coalesce(sum(t.amount),0)::text amount,coalesce(sum(t.amount) FILTER(WHERE t.direction='debit'),0)::text debit_amount,coalesce(sum(t.amount) FILTER(WHERE t.direction='credit'),0)::text credit_amount FROM transactions t WHERE t.workspace_id=l.workspace AND ($2::date IS NULL OR t.posted >= $2::date) AND ($3::date IS NULL OR t.posted <= $3::date)),
        open_exceptions AS (SELECT count(*)::int n,coalesce(sum(e.exposure),0)::text amount FROM exceptions e WHERE e.workspace_id=l.workspace AND e.state IN ('open','under_review','reopened','reviewed') AND ($2::date IS NULL OR e.created_at >= $2::date) AND ($3::date IS NULL OR e.created_at < ($3::date+1)))
        SELECT json_build_object('ledger',json_build_object('matched',bill.current_n,'matchedAmount',bill.current_amount,'unresolved',bill.n-bill.current_n,'unresolvedAmount',bill.outstanding),'invoiceCount',bill.n,'invoiceAmount',bill.amount,'transactionCount',payments.n,'transactionAmount',payments.amount,'debitAmount',payments.debit_amount,'creditAmount',payments.credit_amount,
          'unresolvedInvoiceCount',bill.unresolved_n,'unresolvedInvoiceAmount',bill.unresolved_amount,
          'matchedInvoices',bill.n-bill.unresolved_n,'matchedInvoiceAmount',bill.matched_amount,'matchedPaymentVolume',coalesce((SELECT coalesce(sum(a.amount),0)::text FROM payment_allocations a JOIN reconciliation_results rr ON rr.workspace_id=a.workspace_id AND rr.id=a.result_id JOIN latest x ON x.id=rr.run_id WHERE a.workspace_id=l.workspace),'0'),
          'amountMismatchCount',coalesce((SELECT n FROM outcomes WHERE status='amount_mismatch'),0),'amountDiscrepancy',coalesce((SELECT discrepancy FROM outcomes WHERE status='amount_mismatch'),'0'),
          'duplicateCount',coalesce((SELECT n FROM outcomes WHERE status='duplicate'),0),'missingPaymentCount',coalesce((SELECT n FROM outcomes WHERE status='missing_payment'),0),
          'unmatchedTransactions',coalesce((SELECT n FROM outcomes WHERE status='unmatched'),0),'pendingCount',coalesce((SELECT n FROM outcomes WHERE status='pending'),0),'manualReviewCount',coalesce((SELECT n FROM outcomes WHERE status='manual_review'),0),
          'openExceptionCount',open_exceptions.n,'openExceptionExposure',open_exceptions.amount,
          'recentImports',(SELECT coalesce(json_agg(z),'[]') FROM (SELECT i.id,i.kind,i.filename,i.status,i.rows,i.created_at,i.coverage_from::text,i.coverage_to::text,i.complete,i.account_id,b.label account_label FROM imports i LEFT JOIN bank_accounts b ON b.workspace_id=i.workspace_id AND b.id=i.account_id WHERE i.workspace_id=l.workspace ORDER BY i.created_at DESC,i.id DESC LIMIT 5) z),
          'recentRuns',(SELECT coalesce(json_agg(z),'[]') FROM (SELECT r.id,r.status,r.created_at,r.started_at,r.finished_at,r.cutoff::text,ii.filename invoice_filename,si.filename statement_filename FROM reconciliation_runs r JOIN imports ii ON ii.workspace_id=r.workspace_id AND ii.id=r.invoice_import JOIN imports si ON si.workspace_id=r.workspace_id AND si.id=r.statement_import WHERE r.workspace_id=l.workspace ORDER BY r.created_at DESC,r.id DESC LIMIT 5) z),
          'latestRun',(SELECT row_to_json(z) FROM (SELECT id,status,created_at,finished_at,cutoff FROM reconciliation_runs WHERE id=(SELECT id FROM latest)) z),'scope',json_build_object('from',$2::text,'to',$3::text,'latestCompletedRunOnly',true)) value
        FROM bill CROSS JOIN payments CROSS JOIN open_exceptions)`,
          [q.from ?? null, q.to ?? null],
        );
        return p.value;
      },
    );

    const list = (kind: "invoices" | "transactions") => async (r: FastifyRequest) => {
      const { q, page, limit, offset } = pagination(r);
      const args: unknown[] = [];
      const clauses = ["x.workspace_id=l.workspace"];
      const sortValues = kind === "invoices" ? ["date", "amount", "number", "vendor"] : ["date", "amount", "reference"];
      if (q.sort && !sortValues.includes(q.sort)) throw new Fault(400, "INVALID_SORT");
      if (q.order && q.order !== "asc" && q.order !== "desc") throw new Fault(400, "INVALID_SORT");
      const bind = (value: unknown) => {
        args.push(value);
        return `$${args.length + 1}`;
      };
      if (q.search?.trim()) {
        const b = bind(
          `%${q.search
            .trim()
            .slice(0, 120)
            .replace(/[\\%_]/g, (c) => "\\" + c)}%`,
        );
        clauses.push(
          kind === "invoices"
            ? `(x.number ILIKE ${b} OR v.name ILIKE ${b} OR v.code ILIKE ${b})`
            : `(x.reference ILIKE ${b} OR x.description ILIKE ${b} OR x.invoice_reference ILIKE ${b} OR x.counterparty ILIKE ${b})`,
        );
      }
      if (kind === "invoices" && q.vendorId) {
        if (!uuid.test(q.vendorId)) throw new Fault(400, "INVALID_VENDOR_ID");
        clauses.push(`x.vendor_id=${bind(q.vendorId)}`);
      }
      if (q.from) clauses.push(`x.${kind === "invoices" ? "issue_date" : "posted"} >= ${bind(q.from)}::date`);
      if (q.to) clauses.push(`x.${kind === "invoices" ? "issue_date" : "posted"} <= ${bind(q.to)}::date`);
      if (kind === "transactions" && q.accountId) {
        if (!uuid.test(q.accountId)) throw new Fault(400, "INVALID_ACCOUNT_ID");
        clauses.push(
          `EXISTS (SELECT 1 FROM imports account_import WHERE account_import.workspace_id=x.workspace_id AND account_import.id=x.import_id AND account_import.account_id=${bind(q.accountId)})`,
        );
      }
      if (kind === "transactions" && q.direction) {
        if (q.direction !== "debit" && q.direction !== "credit") throw new Fault(400, "INVALID_DIRECTION");
        clauses.push(`x.direction=${bind(q.direction)}`);
      }
      const key = kind === "invoices" ? "invoice_id" : "transaction_id";
      const latest = `SELECT rr.id,rr.status,rr.invoice_id FROM reconciliation_results rr
        JOIN reconciliation_runs run ON run.workspace_id=rr.workspace_id AND run.id=rr.run_id
        WHERE rr.workspace_id=x.workspace_id AND rr.${key}=x.id AND run.status='completed'
        ORDER BY run.finished_at DESC,rr.id DESC LIMIT 1`;
      let filterJoin = "";
      if (q.status) {
        if (!statuses.has(q.status)) throw new Fault(400, "INVALID_STATUS");
        // Select the latest result before filtering. An old match must never
        // qualify a record whose newest completed run requires review.
        filterJoin = ` JOIN (
          SELECT DISTINCT ON (rr.${key}) rr.${key} record_id,rr.status
          FROM reconciliation_results rr JOIN reconciliation_runs run
            ON run.workspace_id=rr.workspace_id AND run.id=rr.run_id
          WHERE rr.workspace_id=l.workspace AND rr.${key} IS NOT NULL AND run.status='completed'
          ORDER BY rr.${key},run.finished_at DESC,rr.id DESC
        ) outcome ON outcome.record_id=x.id AND outcome.status=${bind(q.status)}`;
      }
      const where = clauses.join(" AND ");
      const sortMap =
        kind === "invoices"
          ? { date: "x.issue_date", amount: "x.amount", number: "x.normalized_number", vendor: "v.name" }
          : { date: "x.posted", amount: "x.amount", reference: "x.reference" };
      const sort = (sortMap as unknown as Record<string, string>)[q.sort ?? "date"] ?? sortMap.date;
      const direction = q.order === "asc" ? "ASC" : "DESC";
      const lim = bind(limit),
        off = bind(offset);
      const from =
        kind === "invoices"
          ? "invoices x JOIN vendors v ON v.workspace_id=x.workspace_id AND v.id=x.vendor_id"
          : "transactions x JOIN imports im ON im.workspace_id=x.workspace_id AND im.id=x.import_id LEFT JOIN bank_accounts ba ON ba.workspace_id=im.workspace_id AND ba.id=im.account_id LEFT JOIN vendors v ON v.workspace_id=x.workspace_id AND v.id=x.vendor_id";
      const fields =
        kind === "invoices"
          ? `x.id,x.import_id,x.row_no,x.number,x.amount::text,x.currency,x.issue_date::text,x.due_date::text,v.id vendor_id,v.name vendor_name,v.code vendor_code,matched.status reconciliation_status,(SELECT coalesce(sum(pa.amount),0)::text FROM payment_allocations pa WHERE pa.workspace_id=x.workspace_id AND pa.result_id=matched.id AND matched.status='matched') allocated_amount`
          : `x.id,x.import_id,x.row_no,x.reference,x.posted::text,x.direction,x.amount::text,x.currency,x.description,x.invoice_reference,x.vendor_id,v.name vendor_name,v.code vendor_code,im.account_id,ba.label account_label,matched.status reconciliation_status,(SELECT i.number FROM invoices i WHERE i.workspace_id=x.workspace_id AND i.id=matched.invoice_id AND matched.status='matched') linked_invoice_number`;
      const countFrom = (q.search && kind === "invoices" ? from : kind + " x") + filterJoin;
      const pageFrom = q.sort === "vendor" ? from + filterJoin : countFrom;
      const order = `${sort} ${direction},x.id ${direction}`;
      const pageIds = `SELECT x.id FROM ${pageFrom} WHERE ${where} ORDER BY ${order} LIMIT ${lim} OFFSET ${off}`;
      const accounts =
        kind === "transactions"
          ? ",(SELECT coalesce(json_agg(b ORDER BY b.label,b.id),'[]') FROM (SELECT id,label,last_four FROM bank_accounts WHERE workspace_id=l.workspace) b) accounts"
          : "";
      const p = await read(
        r,
        `(SELECT count(*)::int FROM ${countFrom} WHERE ${where}) total, (SELECT coalesce(json_agg(z),'[]') FROM (SELECT ${fields} FROM ${from} JOIN (${pageIds}) page_rows ON page_rows.id=x.id LEFT JOIN LATERAL (${latest}) matched ON true WHERE x.workspace_id=l.workspace ORDER BY ${order}) z) items${accounts}`,
        args,
      );
      return { accounts: p.accounts, items: p.items, total: p.total, page, limit, pages: Math.ceil(p.total / limit) };
    };
    api.get(
      "/invoices",
      {
        schema: {
          summary: "Paginated workspace invoice ledger",
          tags: ["Financial read"],
          security: [{ session: [] }],
          querystring: {
            ...pageQuery,
            properties: {
              ...pageQuery.properties,
              status: { type: "string", enum: [...statuses] },
              vendorId: { type: "string", format: "uuid" },
              sort: { type: "string", enum: ["date", "amount", "number", "vendor"] },
            },
          },
        },
      },
      list("invoices"),
    );
    api.get<{ Params: { id: string } }>(
      "/invoices/:id",
      {
        schema: {
          summary: "Workspace invoice details",
          tags: ["Financial read"],
          security: [{ session: [] }],
          params: { type: "object", required: ["id"], properties: { id: { type: "string", format: "uuid" } } },
        },
      },
      async (r) => {
        const id = r.params.id;
        if (!uuid.test(id)) throw new Fault(404, "INVOICE_NOT_FOUND");
        const p = await read(
          r,
          `(SELECT row_to_json(z) FROM (SELECT i.id,i.import_id,i.row_no,i.number,i.amount::text,(SELECT coalesce(sum(pa.amount),0)::text FROM payment_allocations pa JOIN reconciliation_results rr ON rr.workspace_id=pa.workspace_id AND rr.id=pa.result_id JOIN reconciliation_runs run ON run.workspace_id=rr.workspace_id AND run.id=rr.run_id WHERE pa.workspace_id=i.workspace_id AND rr.invoice_id=i.id AND rr.status='matched' AND run.status='completed' AND NOT EXISTS (SELECT 1 FROM reconciliation_results newer JOIN reconciliation_runs nr ON nr.workspace_id=newer.workspace_id AND nr.id=newer.run_id WHERE newer.workspace_id=i.workspace_id AND newer.invoice_id=i.id AND nr.status='completed' AND (nr.finished_at,newer.id)>(run.finished_at,rr.id))) allocated_amount,i.currency,i.issue_date::text,i.due_date::text,v.id vendor_id,v.name vendor_name,v.code vendor_code,im.filename source_filename,coalesce((SELECT json_agg(row_to_json(a) ORDER BY a.finished_at DESC,a.id DESC) FROM (SELECT rr.id,run.finished_at,rr.created_at,rr.run_id,rr.status,rr.amount_delta::text,rr.date_delta,rr.evidence,rr.transaction_id,t.reference transaction_reference,(SELECT coalesce(sum(pa.amount),0)::text FROM payment_allocations pa WHERE pa.workspace_id=rr.workspace_id AND pa.result_id=rr.id) allocated_amount FROM reconciliation_results rr JOIN reconciliation_runs run ON run.workspace_id=rr.workspace_id AND run.id=rr.run_id LEFT JOIN transactions t ON t.workspace_id=rr.workspace_id AND t.id=rr.transaction_id WHERE rr.workspace_id=i.workspace_id AND rr.invoice_id=i.id AND run.status='completed') a),'[]') reconciliation_results FROM invoices i JOIN vendors v ON v.workspace_id=i.workspace_id AND v.id=i.vendor_id JOIN imports im ON im.workspace_id=i.workspace_id AND im.id=i.import_id WHERE i.workspace_id=l.workspace AND i.id=$2) z) item`,
          [id],
        );
        if (!p.item) throw new Fault(404, "INVOICE_NOT_FOUND");
        return { invoice: p.item };
      },
    );

    api.get(
      "/transactions",
      {
        schema: {
          summary: "Paginated workspace transaction ledger",
          tags: ["Financial read"],
          security: [{ session: [] }],
          querystring: {
            ...pageQuery,
            properties: {
              ...pageQuery.properties,
              status: { type: "string", enum: [...statuses] },
              sort: { type: "string", enum: ["date", "amount", "reference"] },
              accountId: { type: "string", format: "uuid" },
              direction: { type: "string", enum: ["debit", "credit"] },
            },
          },
        },
      },
      list("transactions"),
    );
    api.get<{ Params: { id: string } }>(
      "/transactions/:id",
      {
        schema: {
          summary: "Workspace transaction details",
          tags: ["Financial read"],
          security: [{ session: [] }],
          params: { type: "object", required: ["id"], properties: { id: { type: "string", format: "uuid" } } },
        },
      },
      async (r) => {
        const id = r.params.id;
        if (!uuid.test(id)) throw new Fault(404, "TRANSACTION_NOT_FOUND");
        const p = await read(
          r,
          `(SELECT row_to_json(z) FROM (SELECT t.id,t.import_id,t.row_no,t.reference,t.posted::text,t.direction,t.amount::text,t.currency,t.description,t.invoice_reference,t.vendor_id,v.name vendor_name,v.code vendor_code,im.filename source_filename,im.account_id,ba.label account_label,coalesce((SELECT json_agg(row_to_json(a) ORDER BY a.finished_at DESC,a.id DESC) FROM (SELECT rr.id,run.finished_at,rr.created_at,rr.run_id,rr.status,rr.amount_delta::text,rr.date_delta,rr.evidence,rr.invoice_id,(SELECT i.number FROM invoices i WHERE i.workspace_id=rr.workspace_id AND i.id=rr.invoice_id) invoice_number FROM reconciliation_results rr JOIN reconciliation_runs run ON run.workspace_id=rr.workspace_id AND run.id=rr.run_id WHERE rr.workspace_id=t.workspace_id AND rr.transaction_id=t.id AND run.status='completed') a),'[]') reconciliation_results FROM transactions t JOIN imports im ON im.workspace_id=t.workspace_id AND im.id=t.import_id LEFT JOIN vendors v ON v.workspace_id=t.workspace_id AND v.id=t.vendor_id LEFT JOIN bank_accounts ba ON ba.workspace_id=im.workspace_id AND ba.id=im.account_id WHERE t.workspace_id=l.workspace AND t.id=$2) z) item`,
          [id],
        );
        if (!p.item) throw new Fault(404, "TRANSACTION_NOT_FOUND");
        return { transaction: p.item };
      },
    );

    investigationRoutes(api, pool, auth, secret, cookie);
    directoryRoutes(api,pool,auth,secret,cookie);
    const reportQuery = {
      type: "object",
      additionalProperties: false,
      properties: {
        page: pageQuery.properties.page,
        limit: pageQuery.properties.limit,
        from: pageQuery.properties.from,
        to: pageQuery.properties.to,
        historyPage: { ...pageQuery.properties.page, maxLength: 5 },
        vendor: { type: "string", maxLength: 100 },
        status: { type: "string", enum: states },
        type: { type: "string", enum: categories },
        runId: { type: "string", format: "uuid" },
        accountId: { type: "string", format: "uuid" },
      },
    };
    for (const download of [false, true]) {
      api.get(
        download ? "/reports/export" : "/reports/summary",
        {
          schema: {
            summary: download ? "Download reconciled records" : "Single run financial summary",
            security: [{ session: [] }],
            querystring: reportQuery,
          },
        },
        async (r, reply) => {
          const { q, page, limit } = pagination(r);
          if (download && !q.runId) throw new Fault(400, "SELECT_RUN");
          const { sql, args } = reportProjection(q, page, limit, download);
          const principal = await read(r, sql, args);
          if (!allowed(principal.role_name, download ? "export" : "write"))
            throw new Fault(403, "REPORT_ACCESS_DENIED");
          const summary = principal.summary as Summary;
          if (q.runId && !summary.run) throw new Fault(404, "REPORT_NOT_FOUND");
          const workspace = principal.choices.find((x: { id: string }) => x.id === principal.workspace)?.name;
          if (download) {
            reply
              .type("text/csv; charset=utf-8")
              .header("content-disposition", 'attachment; filename="orbis-reconciliation.csv"');
            return reportCsv(summary, q, workspace);
          }
          return { ...summary, workspace, page, limit, pages: Math.ceil(summary.total / limit) };
        },
      );
    }
    api.get(
      "/exceptions/:id/history",
      {
        schema: {
          summary: "Investigation timeline",
          security: [{ session: [] }],
          params: { type: "object", required: ["id"], properties: { id: { type: "string", format: "uuid" } } },
          querystring: {
            type: "object",
            additionalProperties: false,
            properties: { page: pageQuery.properties.page, limit: pageQuery.properties.limit },
          },
        },
      },
      async (r) => {
        const { page, limit, offset } = pagination(r);
        const p = await read(
          r,
          `(SELECT json_build_object('version',e.version,'state',e.state,
        'total',(SELECT count(*) FROM exception_notes n WHERE n.workspace_id=l.workspace AND n.exception_id=e.id),
        'items',(SELECT coalesce(json_agg(z),'[]') FROM (
          SELECT n.author_name,n.body,n.created_at,h.before_state,h.after_state,h.version
          FROM exception_notes n LEFT JOIN exception_reviews h ON h.workspace_id=n.workspace_id AND h.exception_id=n.exception_id AND h.actor=n.author AND h.request_key=n.request_key
          WHERE n.workspace_id=l.workspace AND n.exception_id=e.id ORDER BY n.created_at DESC,n.id DESC LIMIT $3 OFFSET $4) z))
          FROM exceptions e WHERE e.workspace_id=l.workspace AND e.id=$2) history`,
          [(r.params as { id: string }).id, limit, offset],
        );
        if (!p.history) throw new Fault(404, "EXCEPTION_NOT_FOUND");
        return { ...p.history, page, limit, pages: Math.ceil(p.history.total / limit) };
      },
    );
    api.get(
      "/exceptions",
      {
        schema: {
          summary: "Paginated reconciliation exceptions with evidence",
          tags: ["Financial read"],
          security: [{ session: [] }],
          querystring: {
            ...pageQuery,
            properties: {
              ...pageQuery.properties,
              status: { type: "string", enum: states },
              type: { type: "string", enum: categories },
              exceptionId: { type: "string", format: "uuid" },
              runId: { type: "string", format: "uuid" },
              sort: { type: "string", enum: ["date", "exposure", "severity", "type"] },
            },
          },
        },
      },
      async (r) => {
        const { q, page, limit, offset } = pagination(r);
        const args: unknown[] = [];
        const bind = (v: unknown) => {
          args.push(v);
          return `$${args.length + 1}`;
        };
        const where = ["e.workspace_id=l.workspace", "run.status='completed'"];
        if (q.exceptionId) where.push(`e.id=${bind(q.exceptionId)}`);
        if (q.status) {
          if (!states.includes(q.status)) throw new Fault(400, "INVALID_STATUS");
          where.push(`e.state=${bind(q.status)}`);
        }
        if (q.type) where.push(`e.type=${bind(q.type)}`);
        if (q.runId) {
          if (!uuid.test(q.runId)) throw new Fault(400, "INVALID_RUN_ID");
          where.push(`rr.run_id=${bind(q.runId)}`);
        }
        if (q.from) where.push(`e.created_at >= ${bind(q.from)}::date`);
        if (q.to) where.push(`e.created_at < (${bind(q.to)}::date+1)`);
        if (q.search?.trim()) {
          const b = bind(
            `%${q.search
              .trim()
              .slice(0, 120)
              .replace(/[\\%_]/g, (c) => "\\" + c)}%`,
          );
          where.push(
            `(e.title ILIKE ${b} OR v.name ILIKE ${b} OR i.number ILIKE ${b} OR t.reference ILIKE ${b} OR t.description ILIKE ${b})`,
          );
        }
        const exceptionSort: Record<string, string> = {
          date: "e.created_at",
          exposure: "e.exposure",
          severity: "e.severity",
          type: "e.type",
        };
        if (q.sort && !exceptionSort[q.sort]) throw new Fault(400, "INVALID_SORT");
        if (q.order && q.order !== "asc" && q.order !== "desc") throw new Fault(400, "INVALID_SORT");
        const orderBy = exceptionSort[q.sort ?? "date"]!,
          direction = q.order === "asc" ? "ASC" : "DESC";
        const lim = bind(limit),
          off = bind(offset),
          predicate = where.join(" AND ");
        const joins = `exceptions e JOIN reconciliation_results rr ON rr.workspace_id=e.workspace_id AND rr.id=e.result_id JOIN reconciliation_runs run ON run.workspace_id=rr.workspace_id AND run.id=rr.run_id LEFT JOIN invoices i ON i.workspace_id=rr.workspace_id AND i.id=rr.invoice_id LEFT JOIN transactions t ON t.workspace_id=rr.workspace_id AND t.id=coalesce(rr.transaction_id,(rr.evidence->>'candidateTransactionId')::uuid) LEFT JOIN vendors v ON v.workspace_id=rr.workspace_id AND v.id=coalesce(i.vendor_id,t.vendor_id)`;
        const fields = `e.id,e.type,e.severity,e.title,e.exposure::text,e.state,e.version,e.created_at,e.updated_at,rr.id result_id,rr.run_id,rr.status result_status,rr.amount_delta::text,rr.date_delta,rr.evidence,i.id invoice_id,i.number invoice_number,i.amount::text invoice_amount,i.currency invoice_currency,i.issue_date::text invoice_issue_date,i.due_date::text invoice_due_date,v.name vendor_name,t.id transaction_id,t.reference transaction_reference,t.direction transaction_direction,t.description transaction_description,t.amount::text transaction_amount,t.currency transaction_currency,t.posted::text transaction_date`;
        const p = await read(
          r,
          `(SELECT count(*)::int FROM ${joins} WHERE ${predicate}) total,(SELECT coalesce(json_agg(z),'[]') FROM (SELECT ${fields} FROM ${joins} WHERE ${predicate} ORDER BY ${orderBy} ${direction},e.id ${direction} LIMIT ${lim} OFFSET ${off}) z) items`,
          args,
        );
        return { items: p.items, total: p.total, page, limit, pages: Math.ceil(p.total / limit) };
      },
    );

    api.get(
      "/reports",
      {
        schema: {
          summary: "Persisted reconciliation report summaries",
          tags: ["Financial read"],
          security: [{ session: [] }],
          querystring: {
            type: "object",
            additionalProperties: false,
            properties: {
              page: { type: "string", pattern: "^[1-9][0-9]*$" },
              limit: { type: "string", pattern: "^[1-9][0-9]*$" },
              from: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              to: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
              sort: { type: "string", enum: ["date", "invoiceCount", "matched", "discrepancy"] },
              order: { type: "string", enum: ["asc", "desc"] },
            },
          },
        },
      },
      async (r) => {
        const { q, page, limit, offset } = pagination(r);
        const reportSort: Record<string, string> = {
          date: "s.finished_at",
          invoiceCount: "coalesce(m.invoice_count,0)",
          matched: "coalesce(m.matched,0)",
          discrepancy: "coalesce(m.discrepancy,'0')::numeric",
        };
        if (q.sort && !reportSort[q.sort]) throw new Fault(400, "INVALID_SORT");
        if (q.order && q.order !== "asc" && q.order !== "desc") throw new Fault(400, "INVALID_SORT");
        const orderBy = reportSort[q.sort ?? "date"]!,
          direction = q.order === "asc" ? "ASC" : "DESC";
        const p = await read(
          r,
          `(
        WITH selected AS (SELECT id,invoice_import,statement_import,cutoff,created_at,finished_at,status FROM reconciliation_runs WHERE workspace_id=l.workspace AND status='completed' AND ($2::date IS NULL OR cutoff >= $2::date) AND ($3::date IS NULL OR cutoff <= $3::date)), sums AS (SELECT rr.run_id,count(*) FILTER(WHERE rr.invoice_id IS NOT NULL)::int invoice_count,count(*) FILTER(WHERE rr.transaction_id IS NOT NULL)::int transaction_count,count(*) FILTER(WHERE rr.status='matched')::int matched,count(*) FILTER(WHERE rr.status='amount_mismatch')::int mismatches,count(*) FILTER(WHERE rr.status='duplicate')::int duplicates,count(*) FILTER(WHERE rr.status='missing_payment')::int missing,count(*) FILTER(WHERE rr.status='unmatched')::int unmatched,count(*) FILTER(WHERE rr.status='pending')::int pending,count(*) FILTER(WHERE rr.status='manual_review')::int review,coalesce(sum(abs(rr.amount_delta)) FILTER(WHERE rr.status='amount_mismatch'),0)::text discrepancy FROM reconciliation_results rr JOIN selected s ON s.id=rr.run_id WHERE rr.workspace_id=l.workspace GROUP BY rr.run_id)
        SELECT json_build_object('total',(SELECT count(*)::int FROM selected),'items',(SELECT coalesce(json_agg(z),'[]') FROM (SELECT s.id,s.invoice_import,s.statement_import,s.cutoff::text,s.created_at,s.finished_at,s.status,coalesce(m.invoice_count,0) invoice_count,coalesce(m.transaction_count,0) transaction_count,coalesce(m.matched,0) matched,coalesce(m.mismatches,0) mismatches,coalesce(m.duplicates,0) duplicates,coalesce(m.missing,0) missing,coalesce(m.unmatched,0) unmatched,coalesce(m.pending,0) pending,coalesce(m.review,0) manual_review,coalesce(m.discrepancy,'0') discrepancy FROM selected s LEFT JOIN sums m ON m.run_id=s.id ORDER BY ${orderBy} ${direction},s.id ${direction} LIMIT $4 OFFSET $5) z)) report) report`,
          [q.from ?? null, q.to ?? null, limit, offset],
        );
        const report = p.report ?? { total: 0, items: [] };
        return {
          ...report,
          page,
          limit,
          pages: Math.ceil(report.total / limit),
          scope: { from: q.from ?? null, to: q.to ?? null, eachRunCountedOnce: true },
        };
      },
    );
  };
}
