import argon2 from "argon2";
import { options } from "../../src/modules/auth/service.js";
import { required } from "../../src/config/env.js";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHmac, randomUUID } from "node:crypto";

import { harness, form } from "../../scripts/import-client.js";

describe.skipIf(process.env.ORBIS_TEST_APPROVED !== "yes")("guarded financial investigations", () => {
  let h: Awaited<ReturnType<typeof harness>>;
  let user: Awaited<ReturnType<typeof h.login>>;
  let account: string;
  let invoiceImport: string;
  let statementImport: string;
  let runId: string;
  const number = "INV-" + randomUUID().replaceAll("-", "").slice(0, 14).toUpperCase();

  beforeAll(async () => {
    h = await harness();
    user = await h.login();
    account = (await user.call("imports")).data.accounts[0].id;
  });
  afterAll(async () => {
    await h?.close();
  });

  it("creates an actual one-paise discrepancy", async () => {
    const coverage = (
      await h.admin.query(
        "SELECT (coalesce(max(coverage_to),date '2027-01-01')+10)::text d FROM imports WHERE status='confirmed' AND account_id=$1",
        [account],
      )
    ).rows[0].d;
    const invoice = await user.call(
      "imports?kind=invoices",
      "POST",
      form(
        `Invoice No,Supplier,Invoice date,Due date,Total,Currency\n${number},Synthetic vendor,${coverage},${coverage},250.00,INR`,
      ),
    );
    expect(invoice.status).toBe(200);
    invoiceImport = invoice.data.id;
    expect(
      (await user.call(`imports/${invoiceImport}/confirm`, "POST", { version: invoice.data.preview.version })).data
        .status,
    ).toBe("confirmed");

    const statement = await user.call(
      `imports?kind=statement&account=${account}&from=${coverage}&to=${coverage}`,
      "POST",
      form(
        `Reference,Date,Description,Amount,Direction,Currency,Invoice Reference,Vendor Reference\nBANK-${number},${coverage},Payment ${number},249.99,debit,INR,${number},DEMO`,
      ),
    );
    expect(statement.status).toBe(200);
    statementImport = statement.data.id;
    expect(
      (
        await user.call(`imports/${statementImport}/confirm`, "POST", {
          version: statement.data.preview.version,
          complete: true,
        })
      ).data.status,
    ).toBe("confirmed");

    const requestKey = randomUUID();
    const created = await user.call("reconciliation/runs", "POST", { invoiceImport, statementImport, requestKey });
    expect(created.status).toBe(202);
    runId = created.data.run.id;
    expect(created.data.run.status).toBe("queued");

    let current: { status: string; failureCode: string | null } = { status: "queued", failureCode: null };
    const deadline = Date.now() + 10000;
    while (current.status !== "completed" && current.status !== "failed" && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      current = (await user.call(`reconciliation/runs/${runId}`)).data.run;
    }
    expect(current).toMatchObject({ status: "completed", failureCode: null });
    const list = await user.call("exceptions?runId=" + runId + "&type=amount_mismatch&search=" + number);
    expect(list.status).toBe(200);
    expect(list.data.items[0]).toMatchObject({
      invoice_amount: "25000",
      transaction_amount: "24999",
      amount_delta: "-1",
      state: "open",
    });
    issue = list.data.items[0].id;
  });
  let issue: string;
  const change = (version: number, action: string) => ({
    version,
    action,
    requestKey: randomUUID(),
    reason: "Reviewed both source documents. No payment authorized.",
  });
  const review = () => "exceptions/" + issue + "/review";
  const summary = () => "reports/summary?runId=" + runId;
  const csv = async (session: typeof user) =>
    fetch(h.base + "/api/v1/reports/export?runId=" + runId, { headers: { cookie: session.cookie } });
  it("denies anonymous, unauthorized, expired and foreign requests and missing CSRF", async () => {
    const viewer = await h.login(2);
    expect((await fetch(h.base + "/api/v1/reports/export?runId=" + runId)).status).toBe(401);
    expect((await fetch(h.base + "/api/v1/exceptions")).status).toBe(401);
    expect((await viewer.call("exceptions/" + issue + "/history")).status).toBe(404);
    expect((await viewer.call(review(), "POST", change(1, "resolved"))).status).toBe(403);
    expect((await csv(viewer)).status).toBe(403);
    expect((await user.call(review(), "POST", change(1, "under_review"), "bad")).status).toBe(403);
    const expired = await h.login();
    await h.admin.query("UPDATE sessions SET last_seen=now()-interval '31 minutes' WHERE token_digest=$1", [
      createHmac("sha256", h.secret).update(expired.cookie.split("=")[1]!).digest(),
    ]);
    expect((await csv(expired)).status).toBe(401);
    expect((await expired.call(review(), "POST", change(1, "under_review"))).status).toBe(401);
  });
  it("serializes concurrent changes, records one resolution and preserves financial evidence", async () => {
    const before = await user.call(summary());
    expect(before.status).toBe(200);
    expect(before.data).toMatchObject({
      invoices: "25000",
      debits: "24999",
      credits: "0",
      allocated: "0",
      exceptions: 1,
      discrepancies: "1",
      unresolved: "1",
    });
    const changeState = (v: number, a: string) => user.call(review(), "POST", change(v, a));
    expect((await changeState(1, "under_review")).status).toBe(200);
    expect((await changeState(2, "note")).status).toBe(200);
    const responses = await Promise.all([changeState(3, "resolved"), changeState(3, "resolved")]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const history = await user.call("exceptions/" + issue + "/history");
    expect(history.data).toMatchObject({ version: 4, state: "resolved", total: 3 });
    expect(history.data.items[0]).toMatchObject({ before_state: "under_review", after_state: "resolved" });
    const audits = await h.admin.query(
      "SELECT metadata,actor,workspace_id FROM audit_logs WHERE target_id=$1 AND action='investigation_resolved'",
      [issue],
    );
    expect(audits.rowCount).toBe(1);
    expect(audits.rows[0].metadata).toMatchObject({
      before: "under_review",
      after: "resolved",
      version: 4,
      reason: change(3, "resolved").reason,
    });
    expect(audits.rows[0].actor).toBeTruthy();
    expect(audits.rows[0].workspace_id).toBe("00000000-0000-4000-8000-000000000001");
    expect(
      (
        await h.admin.query("SELECT count(*)::int n FROM payment_allocations WHERE result_id=$1", [
          audits.rows[0].metadata.resultId,
        ])
      ).rows[0].n,
    ).toBe(0);
    const report = await user.call(
      summary() + "&type=amount_mismatch&status=resolved&vendor=Synthetic&accountId=" + account,
    );
    expect(report.data).toMatchObject({
      invoices: "25000",
      debits: "24999",
      allocated: "0",
      resolved: 1,
      discrepancies: "1",
      unresolved: "0",
    });
    const download = await csv(user);
    expect(download.status).toBe(200);
    expect(await download.text()).toContain("-0.01");
    expect((await changeState(4, "reopened")).status).toBe(200);
    expect((await user.call(summary())).data.unresolved).toBe("1");
  });
  it("isolates an equally privileged analyst in an empty synthetic workspace", async () => {
    const workspace = "00000000-0000-4000-8000-000000000073";
    const hash = await argon2.hash(required(process.env, "SEED_PASSWORD"), options);
    await h.admin.query("INSERT INTO workspaces(id,name) VALUES($1,'SYNTHETIC empty 7C') ON CONFLICT(id) DO NOTHING", [
      workspace,
    ]);
    await h.admin.query(
      "INSERT INTO users(email,display_name,password_hash) VALUES('fixture73@example.invalid','Synthetic 73',$1) ON CONFLICT(email) DO NOTHING",
      [hash],
    );
    await h.admin.query(
      `INSERT INTO memberships(workspace_id,user_id,role)
      SELECT w.id,u.id,'analyst' FROM workspaces w CROSS JOIN users u
      WHERE w.id=$1 AND w.name='SYNTHETIC empty 7C' AND u.email='fixture73@example.invalid' AND u.display_name='Synthetic 73'
      ON CONFLICT(workspace_id,user_id) DO NOTHING`,
      [workspace],
    );
    const other = await h.login(73, workspace);
    expect((await other.call("reports/summary")).data).toMatchObject({
      total: 0,
      run: null,
      items: [],
      debits: "0",
      credits: "0",
      allocated: "0",
    });
    expect((await other.call("exceptions")).data.total).toBe(0);
    expect((await other.call("exceptions/" + issue + "/history")).status).toBe(404);
    expect((await other.call(review(), "POST", change(5, "under_review"))).status).toBe(404);
    expect((await other.call(summary())).status).toBe(404);
    expect((await csv(other)).status).toBe(404);
  });
  it("restricts directory writes, detects duplicates and records changes", async () => {
    const workspace = "00000000-0000-4000-8000-000000000074";
    await h.admin.query("INSERT INTO workspaces(id,name) VALUES($1,'SYNTHETIC directory') ON CONFLICT DO NOTHING", [
      workspace,
    ]);
    await h.admin.query(
      "INSERT INTO users(email,display_name,password_hash) VALUES('fixture74@example.invalid','Synthetic 74',$1) ON CONFLICT DO NOTHING",
      [await argon2.hash(required(process.env, "SEED_PASSWORD"), options)],
    );
    await h.admin.query(
      "INSERT INTO memberships(workspace_id,user_id,role) SELECT w.id,u.id,'admin' FROM workspaces w CROSS JOIN users u WHERE w.id=$1 AND w.name='SYNTHETIC directory' AND u.email='fixture74@example.invalid' AND u.display_name='Synthetic 74' ON CONFLICT DO NOTHING",
      [workspace],
    );
    const admin = await h.login(74, workspace);
    for (const kind of ["vendors", "accounts"]) {
      const path = "directory/" + kind,
        code = "Z" + randomUUID().slice(0, 16).replace(/[0-9]/g,n=>String.fromCharCode(71+Number(n))),
        body = { code, name: "Sample", ...(kind === "accounts" ? { lastFour: "0032" } : {}) };
      expect((await user.call(path, "POST", body)).status).toBe(403);
      expect((await admin.call(path, "POST", body, "bad")).status).toBe(403);
      const created = await admin.call(path, "POST", body);
      expect(created.status).toBe(200);
      expect((await admin.call(path, "POST", body)).status).toBe(409);
      const patch = { ...created.data, name: "Renamed", active: false };
      expect((await admin.call(path, "PATCH", patch)).status).toBe(200);
      expect((await admin.call(path, "PATCH", patch)).status).toBe(409);
      expect((await admin.call(path + "?search=" + code)).data.items[0]).toMatchObject({
        active: false,
        name: "Renamed",
        version: 2,
      });
      expect((await user.call(path + "?search=" + code)).data.items).toEqual([]);
      expect(
        (await h.admin.query("SELECT 1 FROM audit_logs WHERE workspace_id=$1 AND target_id=$2", [workspace, patch.id]))
          .rowCount,
      ).toBe(2);
    }
  });
  it("returns an empty summary without inventing records", async () => {
    expect((await user.call("reports/summary?to=1900-01-01")).data).toMatchObject({
      run: null,
      total: 0,
      items: [],
      invoices: "0",
      allocated: "0",
    });
  });
});
