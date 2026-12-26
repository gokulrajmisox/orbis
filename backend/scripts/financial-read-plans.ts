import { createHmac } from "node:crypto";
import { harness } from "./import-client.js";
import { readSql } from "../src/modules/auth/read.js";

async function main() {
  const h = await harness(); let client: import("pg").PoolClient | undefined;
  try {
    const user = await h.login();
    client = await h.db.pool.connect();
    const token = user.cookie.split("=")[1]!;
    const digest = createHmac("sha256", h.secret).update(token).digest();
    await client.query("BEGIN");
    const identity = (await client.query(readSql(false), [digest])).rows[0] as { workspace: string } | undefined;
    if (!identity) throw new Error("No authenticated runtime identity");
    const targets = [
      ...["invoices","transactions"].map(table => ({name:table+"_count",sql:"EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT count(*) FROM "+table+" WHERE workspace_id=$1"})),
      { name: "invoice_date_page", sql: "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT id,amount FROM invoices WHERE workspace_id=$1 AND issue_date BETWEEN date '2026-01-01' AND date '2027-12-31' ORDER BY issue_date DESC,id DESC LIMIT 50" },
      { name: "transaction_date_page", sql: "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT id,amount FROM transactions WHERE workspace_id=$1 AND posted BETWEEN date '2026-01-01' AND date '2027-12-31' ORDER BY posted DESC,id DESC LIMIT 50" },
      { name: "exception_page", sql: "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT id,type,state FROM exceptions WHERE workspace_id=$1 ORDER BY created_at DESC,id LIMIT 50" },
    ];
    const plans = [];
    for (const target of targets) {
      const result = await client.query(target.sql, [identity.workspace]);
      const root = result.rows[0]["QUERY PLAN"][0].Plan;
      const nodes: Array<{ type: string; index: string | null; rows: number }> = [];
      const walk = (node: any) => { nodes.push({ type: node["Node Type"], index: node["Index Name"] ?? null, rows: node["Plan Rows"] }); for (const child of node.Plans ?? []) walk(child); };
      walk(root);
      plans.push({ name: target.name, executionMs: root["Actual Total Time"], rows: root["Actual Rows"], nodes });
    }
    process.stdout.write("PHASE7B_RUNTIME_QUERY_PLANS " + JSON.stringify(plans) + "\n");
  } finally {
    if (client) { await client.query("ROLLBACK").catch(() => {}); client.release(); }
    await h.close();
  }
}
main().catch((e) => { process.stderr.write("Financial read plan inspection failed: " + (e instanceof Error ? e.name : "unknown") + "\n"); process.exitCode = 1; });
