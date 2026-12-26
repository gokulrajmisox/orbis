import { Fault } from "../auth/service.js";

export const exportLimit = 2000;
export interface Filters {
  runId?: string;
  from?: string;
  to?: string;
  accountId?: string;
  vendor?: string;
  status?: string;
  type?: string;
  historyPage?: string;
}
type RecordRow = {
  invoice: string | null;
  vendor: string | null;
  invoice_amount: string | null;
  reference: string | null;
  bank_amount: string | null;
  direction: string | null;
  status: string;
  type: string | null;
  state: string | null;
  difference: string | null;
  allocation: string | null;
  reviewed_at: string | null;
  reviewer: string | null;
};
export type Summary = {
  generated: string;
  run: {
    id: string;
    cutoff: string;
    finished_at: string;
    account: string;
    invoice_file: string;
    statement_file: string;
  } | null;
  total: number;
  invoiceCount: number;
  transactionCount: number;
  invoices: string;
  credits: string;
  debits: string;
  allocated: string;
  discrepancies: string;
  unresolved: string;
  exceptions: number;
  resolved: number;
  matched: number;
  items: RecordRow[];
};

// A single completed run is the unit of reporting. Record-level filters
// apply before aggregation. Entity IDs, never equal amounts, identify duplicates.
export function reportProjection(q: Filters, page: number, limit: number, download: boolean) {
  const args = [
    q.from ?? null,
    q.to ?? null,
    q.accountId ?? null,
    q.runId ?? null,
    q.vendor?.trim() || null,
    q.type ?? null,
    q.status ?? null,
    download ? exportLimit : limit,
    download ? 0 : (page - 1) * limit,
    (Number(q.historyPage ?? 1) - 1) * 10,
  ];
  const sql = `(
 WITH eligible AS MATERIALIZED (
   SELECT r.id,r.cutoff::text cutoff,r.finished_at,b.label account,ii.filename invoice_file,si.filename statement_file
   FROM reconciliation_runs r
   JOIN imports ii ON ii.workspace_id=r.workspace_id AND ii.id=r.invoice_import
   JOIN imports si ON si.workspace_id=r.workspace_id AND si.id=r.statement_import
   LEFT JOIN bank_accounts b ON b.workspace_id=r.workspace_id AND b.id=si.account_id
   WHERE r.workspace_id=l.workspace AND r.status='completed'
    AND ($2::date IS NULL OR r.cutoff >= $2) AND ($3::date IS NULL OR r.cutoff <= $3)
    AND ($4::uuid IS NULL OR si.account_id=$4)
    ${download?'AND r.id=$5::uuid':''}
 ), chosen AS MATERIALIZED (
   SELECT * FROM eligible WHERE $5::uuid IS NULL OR id=$5 ORDER BY finished_at DESC,id DESC LIMIT 1
 ), records AS MATERIALIZED (
   SELECT rr.id,rr.invoice_id,rr.transaction_id,rr.status,rr.amount_delta difference,
     i.number invoice,i.amount invoice_amount,v.name vendor,t.reference,t.direction,t.amount bank_amount,
     e.id exception_id,e.type,e.state,
     (SELECT sum(pa.amount) FROM payment_allocations pa WHERE pa.workspace_id=l.workspace AND pa.result_id=rr.id AND rr.status='matched') allocation
   FROM chosen c JOIN reconciliation_results rr ON rr.run_id=c.id AND rr.workspace_id=l.workspace
   LEFT JOIN invoices i ON i.workspace_id=rr.workspace_id AND i.id=rr.invoice_id
   LEFT JOIN transactions t ON t.workspace_id=rr.workspace_id AND t.id=rr.transaction_id
   LEFT JOIN vendors v ON v.workspace_id=rr.workspace_id AND v.id=coalesce(i.vendor_id,t.vendor_id)
   LEFT JOIN exceptions e ON e.workspace_id=rr.workspace_id AND e.result_id=rr.id
   WHERE ($6::text IS NULL OR strpos(lower(v.name),lower($6))>0 OR strpos(lower(v.code),lower($6))>0)
     AND ($7::text IS NULL OR e.type=$7) AND ($8::text IS NULL OR e.state=$8)
   ${download ? "LIMIT " + (exportLimit + 1) : ""}
 ), bills AS (SELECT DISTINCT invoice_id,invoice_amount FROM records WHERE invoice_id IS NOT NULL),
 bank AS (SELECT DISTINCT transaction_id,bank_amount,direction FROM records WHERE transaction_id IS NOT NULL),
 lines AS (
   SELECT a.id,a.invoice,a.vendor,a.invoice_amount::text,a.reference,a.direction,a.bank_amount::text,
     a.status,a.type,a.state,a.difference::text,a.allocation::text,a.exception_id,
     last_review.created_at reviewed_at,last_review.author_name reviewer
   FROM (SELECT * FROM records ORDER BY id LIMIT $9 OFFSET $10) a
   LEFT JOIN LATERAL (
    SELECT h.created_at,n.author_name FROM exception_reviews h
    LEFT JOIN exception_notes n ON n.workspace_id=h.workspace_id AND n.exception_id=h.exception_id AND n.author=h.actor AND n.request_key=h.request_key
    WHERE h.workspace_id=l.workspace AND h.exception_id=a.exception_id ORDER BY h.version DESC LIMIT 1
   ) last_review ON true
 )
 SELECT json_build_object(
  'generated',statement_timestamp(),'run',(SELECT row_to_json(c) FROM chosen c),
  'historyTotal',(SELECT count(*)::int FROM eligible),
  'runs',(SELECT coalesce(json_agg(h),'[]') FROM (SELECT * FROM eligible ORDER BY finished_at DESC,id DESC LIMIT 10 OFFSET $11) h),
  'accounts',${download ? "'[]'::json" : "(SELECT coalesce(json_agg(b ORDER BY b.label,b.id),'[]') FROM (SELECT id,label FROM bank_accounts WHERE workspace_id=l.workspace) b)"},
  'items',(SELECT coalesce(json_agg(x ORDER BY x.id),'[]') FROM lines x),
  'total',count(*)::int,'invoiceCount',(SELECT count(*)::int FROM bills),'transactionCount',(SELECT count(*)::int FROM bank),
  'invoices',(SELECT coalesce(sum(invoice_amount),0)::text FROM bills),
  'credits',(SELECT coalesce(sum(bank_amount),0)::text FROM bank WHERE direction='credit'),
  'debits',(SELECT coalesce(sum(bank_amount),0)::text FROM bank WHERE direction='debit'),
  'matched',count(DISTINCT invoice_id) FILTER (WHERE status='matched'),
  'allocated',coalesce(sum(allocation),0)::text,
  'exceptions',count(exception_id),'resolved',count(*) FILTER(WHERE state='resolved'),
  'discrepancies',coalesce(sum(abs(difference)) FILTER(WHERE status='amount_mismatch'),0)::text,
  'unresolved',coalesce(sum(abs(difference)) FILTER(WHERE status='amount_mismatch' AND state IS DISTINCT FROM 'resolved'),0)::text
 ) FROM records) summary`;
  return { sql, args };
}

export function csvText(value: unknown) {
  const text = String(value ?? "").replace(/\p{Cc}/gu, " ");
  // Quoting alone does not prevent spreadsheet evaluation.
  const safe = /^[\s\p{Cf}]*[=+@\-＝＋－＠]/u.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}
export function inr(paise: string | null) {
  if (paise === null) return "";
  const v = BigInt(paise),
    a = v < 0n ? -v : v;
  return (v < 0n ? "-" : "") + (a / 100n).toString() + "." + String(a % 100n).padStart(2, "0");
}
export function reportCsv(s: Summary, q: Filters, workspace: string) {
  if (!s.run) throw new Fault(404, "REPORT_NOT_FOUND");
  if (s.total > exportLimit) throw new Fault(422, "NARROW_REPORT");
  const names = (value: string | null | undefined) => value?.replaceAll("_", " ") ?? "";
  const rows = [
    ["ORBIS reconciliation summary", "INR"],
    ["Workspace", workspace],
    ["Generated", s.generated],
    ["Cutoff period", q.from || "Any start", q.to || "Any end"],
    ["Run cutoff", s.run.cutoff],
    ["Completed", s.run.finished_at],
    ["Invoice file", s.run.invoice_file],
    ["Statement", s.run.statement_file],
    ["Bank account", s.run.account],
    ["Vendor filter", q.vendor || "All"],
    ["Category filter", names(q.type) || "All"],
    ["Investigation filter", names(q.status) || "All"],
    ["Invoices", s.invoiceCount, inr(s.invoices)],
    ["Transactions", s.transactionCount],
    ["Debits", inr(s.debits)],
    ["Credits", inr(s.credits)],
    ["Matched invoices", s.matched],
    ["Confirmed allocations", inr(s.allocated)],
    ["Exceptions", s.exceptions],
    ["Resolved", s.resolved],
    ["Absolute mismatches", inr(s.discrepancies)],
    ["Unresolved mismatch investigations", inr(s.unresolved)],
    [
      "Invoice",
      "Vendor",
      "Invoice INR",
      "Bank reference",
      "Direction",
      "Bank INR",
      "Classification",
      "Exception",
      "Investigation",
      "Bank minus invoice INR",
      "Allocated INR",
      "Latest review",
      "Reviewed by",
    ],
  ];
  const output = rows.map((row) => row.map(csvText).join(","));
  for (const x of s.items) {
    // Only verified integer paise are emitted as numeric cells.
    output.push(
      [
        csvText(x.invoice),
        csvText(x.vendor),
        inr(x.invoice_amount),
        csvText(x.reference),
        csvText(x.direction),
        inr(x.bank_amount),
        csvText(names(x.status)),
        csvText(names(x.type)),
        csvText(names(x.state)),
        inr(x.difference),
        inr(x.allocation),
        csvText(x.reviewed_at),
        csvText(x.reviewer),
      ].join(","),
    );
  }
  return "\uFEFF" + output.join("\r\n") + "\r\n";
}
