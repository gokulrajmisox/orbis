import { profile, reset, finish } from "./profile.js";
import { parse } from "csv-parse/sync";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { harness } from "./import-client.js";
import { readFileSync, mkdirSync } from "node:fs";
import { randomUUID, createHmac } from "node:crypto";
import { required } from "../src/config/env.js";
import assert from "node:assert/strict";
async function main() {
  process.env.ORBIS_TEST_APPROVED = "yes";
  const origin = "http://127.0.0.1:5196";
  process.env.FRONTEND_ORIGIN = origin;
  const h = await harness();
  profile(h.db.pool);
  reset();
  const server = await preview({
    root: "..",
    configFile: false,
    preview: {
      host: "127.0.0.1",
      port: 5196,
      strictPort: true,
      proxy: { "/api": h.base },
    },
    logLevel: "silent",
  });
  let browser;
  let step = "launch";
  try {
    browser = await chromium.launch({
      channel: "chrome",
      headless: true,
      args: ["--disable-extensions", "--disable-gpu", "--disable-background-networking", "--renderer-process-limit=2"],
    });
    const page = await browser.newPage({
      viewport: { width: 1344, height: 880 },
      reducedMotion: "reduce",
    });
    const errors: string[] = [];
    const apiStarts = new WeakMap<object, number>();
    const apiDurations = new Map<string, number[]>();
    page.on("request", (request) => {
      if (request.url().includes("/api/v1/")) apiStarts.set(request, performance.now());
    });
    page.on("requestfinished", (request) => {
      const startedAt = apiStarts.get(request);
      if (startedAt === undefined) return;
      const route = new URL(request.url()).pathname.replace(/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}/gi, ":id");
      const values = apiDurations.get(route) ?? [];
      values.push(performance.now() - startedAt);
      apiDurations.set(route, values);
    });
    page.on("pageerror", (e) => errors.push(e.name));
    page.setDefaultTimeout(22000);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const text = async (t: string) => {
      try {
        await page.getByText(t, { exact: false }).filter({ visible: true }).first().waitFor();
      } catch (e) {
        console.error("Missing", t, errors);
        await shot("failure");
        throw e;
      }
    };
    const path = "../docs/performance/final";
    mkdirSync(path, { recursive: true });
    const shot = async (name: string) => {
      await page.screenshot({
        path: path + "/" + name + ".png",
        animations: "disabled",
      });
    };
    const file = (name: string) => readFileSync("../tests/fixtures/" + name + ".csv", "utf8");
    const upload = async (csv: string, name: string, drop = false) => {
      if (drop) {
        const files = await page.evaluateHandle(
          ({ csv, name }) => {
            const data = new DataTransfer();
            data.items.add(new File([csv], name, { type: "text/csv" }));
            return data;
          },
          { csv, name },
        );
        await button("Choose or drop a CSV file UTF-8 · 10 MiB · 10,000 rows").dispatchEvent("drop", {
          dataTransfer: files,
        });
      } else
        await page.locator("input[type=file]").setInputFiles({
          name,
          mimeType: "text/csv",
          buffer: Buffer.from(csv),
        });
      if (name === "coverage-bank.csv") {
        const suggestion = page.getByRole("button", { name: /Use transaction dates/ });
        await suggestion.click();
        assert.equal(await page.locator("input[name=from]").inputValue(), csv.split("\n")[1]!.split(",")[1]);
      }
      const res = page.waitForResponse((r) => r.url().includes("/imports?kind=") && r.request().method() === "POST");
      await button("Upload and preview").click();
      const response = await res;
      if (!response.ok()) console.error("Upload HTTP", response.status(), (await response.json()).error?.code);
      assert.equal(response.status(), 200);
      await text("Source preview");
      return (await response.json()).id;
    };
    const confirm = async () => {
      const res = page.waitForResponse((r) => r.url().endsWith("/confirm"));
      await button("Confirm import").click();
      assert.equal((await res).status(), 200);
      await text("Import confirmed");
    };
    step = "landing";
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    await button("Enter Workspace").click();
    await page.getByRole("link", { name: "Import CSV" }).click();
    step = "login";
    await page.getByLabel("Work email").fill("fixture1@example.invalid");
    await page.getByLabel("Password").fill(randomUUID());
    await button("Sign in").click();
    await text("Check your email and password");
    await page.getByLabel("Work email").fill("fixture1@example.invalid");
    await page.keyboard.press("Tab");
    await page.getByLabel("Password").fill(required(process.env, "SEED_PASSWORD"));
    await page.keyboard.press("Enter");
    await text("Import history");
    if (process.argv.includes("--capture-results")) {
      // Reopen completed evidence without creating additional ledger entries.
      const ids = (
        await h.admin.query(
          "SELECT DISTINCT ON (i.filename) i.filename, r.id FROM reconciliation_runs r JOIN imports i ON i.id=r.invoice_import AND i.workspace_id=r.workspace_id WHERE r.workspace_id='00000000-0000-4000-8000-000000000001' AND r.status='completed' AND i.filename IN ('coverage-invoices.csv','invoices.csv') ORDER BY i.filename,r.finished_at DESC",
        )
      ).rows;
      assert.equal(ids.length, 2);
      for (const record of ids) {
        await page.goto(origin + "/app/reconciliation?runId=" + record.id);
        const coverage = record.filename === "coverage-invoices.csv";
        await text(coverage ? "Missing payment" : "Amount mismatch");
        await text("Run " + record.id.slice(0, 8) + " · Completed");
        await page
          .getByRole("region", { name: "Reconciliation runs" })
          .evaluate((el) => el.scrollIntoView({ block: "start" }));
        await shot(coverage ? "coverage" : "reconciliation-results");
      }
      await button("Sign out").click();
      await page.getByLabel("Work email").waitFor();
      assert.equal(errors.length, 0);
      console.log("Persisted result screenshots verified");
      return;
    }
    const prefix = randomUUID().slice(0, 8);
    const accountId = (
      await h.admin.query(
        "SELECT id FROM bank_accounts WHERE workspace_id='00000000-0000-4000-8000-000000000001' ORDER BY code LIMIT 1",
      )
    ).rows[0].id as string;
    const date = (
      await h.admin.query(
        "SELECT (greatest(max(coverage_to),date '2027-02-01')+3)::text d FROM imports WHERE status='confirmed' AND account_id=$1",
        [accountId],
      )
    ).rows[0].d as string;
    step = "settings and templates";
    await page.getByRole("link", { name: "Check vendors and bank accounts" }).click();
    await page.getByRole("searchbox").fill("DEMO");
    await text("Synthetic vendor");
    await shot("directory");
    await button("Bank accounts").click();
    await text("••••");
    await page.getByRole("link", { name: "Import CSV" }).click();
    for (const kind of ["invoice", "statement"]) {
      if (kind === "statement") await button("Bank statement").click();
      const event = page.waitForEvent("download");
      await page.getByRole("link", { name: "Download " + kind + " template" }).click();
      const content = readFileSync(await (await event).path(), "utf8").trim();
      assert.equal(content.split("\n").length, 1);
      assert.ok(content.includes("Vendor Code"));
    }
    await button("Invoices").click();
    step = "invalid";
    await upload(file("invalid-invoices"), "invalid.csv", true);
    await text("Use INR only");
    await shot("validation");
    step = "mapping";
    const valid = file("valid-invoices")
      .replaceAll("DEMO", prefix)
      .replace(/2027-\d\d-\d\d/g, date);
    const mapped = valid
      .trim()
      .split(/\r?\n/)
      .map((s, i) => s + (i ? "," : " ,Amount"))
      .join("\n");
    const a = await upload(mapped, "invoices.csv");
    await text("Choose the correct source column");
    await page
      .getByRole("region", { name: "Import review" })
      .locator("label")
      .filter({ hasText: /^amount/ })
      .locator("select")
      .selectOption("4");
    await button("Apply mapping").click();
    await text("2 rows · ready");
    await text("₹1,250.50");
    await shot("preview");
    step = "confirm invoices";
    await confirm();
    step = "duplicate";
    assert.equal(await upload(mapped, "renamed.csv"), a);
    await text("already exists");
    step = "statement";
    await button("Bank statement").click();
    const account = page.locator("select[name=account]");
    await account.selectOption({ index: 1 });
    assert.equal(await account.inputValue(), accountId);
    await page.locator("input[name=from]").fill(date);
    await page.locator("input[name=to]").fill(date);
    const statementLines = file("valid-bank-statement").trim().split(/\r?\n/);
    statementLines[0] += ",Invoice Reference,Vendor Reference";
    statementLines[1] += `,INV-${prefix}-501,DEMO`;
    statementLines[2] += ",,";
    statementLines.push(`BANK-${prefix}-503,${date},Supplier transfer,94104.75,,INR,INV-${prefix}-502,DEMO`);
    const b = await upload(
      statementLines
        .join("\n")
        .replaceAll("BANK-DEMO-", `BANK-${prefix}-`)
        .replace(/2027-01-\d\d/g, date),
      "statement.csv",
    );
    await text('NEFT, invoice "501"');
    await page.getByLabel(/Statement coverage/).selectOption("false");
    await confirm();
    assert.equal((await h.admin.query("SELECT FROM invoices WHERE import_id=$1", [a])).rowCount, 2);
    assert.equal((await h.admin.query("SELECT FROM transactions WHERE import_id=$1", [b])).rowCount, 3);
    step = "reconciliation run";
    await page.getByLabel("Confirmed invoice import").selectOption(a);
    await page.getByLabel("Confirmed bank statement").selectOption(b);
    const runResponse = page.waitForResponse(
      (r) => r.url().endsWith("/reconciliation/runs") && r.request().method() === "POST",
    );
    await button("Run reconciliation").click();
    const started = await runResponse;
    assert.equal(started.status(), 202);
    const runId = (await started.json()).run.id as string;
    step = "wait for reconciliation completion";
    await text("Run " + runId.slice(0, 8) + " · Completed");
    step = "verify expected reconciliation labels";
    await text("Matched");
    await text("Amount mismatch");
    await shot("reconciliation-results");
    step = "persisted evidence";
    await page
      .getByRole("row")
      .filter({ hasText: "Matched" })
      .getByRole("button", { name: "Evidence", exact: true })
      .click();
    await text("Matching evidence");
    await text("Synthetic vendor");
    await shot("reconciliation-evidence");
    await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
    step = "reload";
    await page.reload();
    step = "reload import history";
    await text("Run history");
    step = "reload selected run status";
    await text("Run " + runId.slice(0, 8) + " · Completed");
    step = "reload results";
    const persistedPage = await page.evaluate(async (id) => {
      const r = await fetch(`/api/v1/reconciliation/runs/${id}/results?limit=50`);
      const x = await r.json();
      return { status: r.status, runStatus: x.status, count: x.items?.length ?? 0 };
    }, runId);
    assert.equal(persistedPage.status, 200);
    assert.equal(persistedPage.runStatus, "completed");
    assert.ok(persistedPage.count >= 1);
    await page
      .getByRole("row")
      .filter({ hasText: "Matched" })
      .getByRole("button", { name: "Evidence", exact: true })
      .click();
    await text("Matching evidence");
    await text("Synthetic vendor");
    await shot("reconciliation-refresh-recovery");
    await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
    step = "live overview dashboard";
    await page.goto(origin + "/app", { waitUntil: "domcontentloaded" });
    await text("Financial overview");
    await text("Invoices");
    await text("Gross bank activity");
    await text("Recent imports");
    const overview = await page.evaluate(async () => (await fetch("/api/v1/overview")).json());
    assert.equal(overview.latestRun.id, runId);
    assert.equal(overview.matchedInvoices, 1);
    assert.equal(overview.matchedInvoiceAmount, "125050");
    assert.equal(overview.matchedPaymentVolume, "125050");
    assert.equal(
      BigInt(overview.invoiceAmount),
      BigInt(overview.ledger.matchedAmount) + BigInt(overview.ledger.unresolvedAmount),
    );
    assert.equal(overview.invoiceCount, overview.ledger.matched + overview.ledger.unresolved);
    assert.equal(BigInt(overview.transactionAmount), BigInt(overview.debitAmount) + BigInt(overview.creditAmount));
    const total = BigInt(overview.invoiceAmount);
    await text("₹" + (total / 100n).toLocaleString("en-IN") + "." + String(total % 100n).padStart(2, "0"));
    await shot("overview-live");
    const render = async () =>
      console.log(
        "Render to frame",
        await page.evaluate(() =>
          performance
            .getEntriesByType("measure")
            .filter((e) => e.name.startsWith("orbis:render"))
            .map((e) => [e.name, Math.round(e.duration)]),
        ),
      );
    await render();
    step = "live invoice ledger";
    await page.goto(origin + "/app/invoices", { waitUntil: "domcontentloaded" });
    await text("Invoice ledger");
    const invoiceSearch = page.getByLabel("Search invoices and vendors");
    await button("Next page").click();
    await page.locator('nav[aria-label="Pagination"] [aria-current="page"]').filter({ hasText: "2 /" }).waitFor();
    await page.getByRole("columnheader", { name: "Invoice value" }).getByRole("button").click();
    await page.waitForURL(/sort=amount/);
    await invoiceSearch.fill(`INV-${prefix}-501`);
    await text(`INV-${prefix}-501`);
    await page.getByLabel("Reconciliation status").selectOption("matched");
    await page.getByLabel("Issued from").fill(date);
    await page.getByRole("row").filter({ hasText: prefix }).filter({ hasText: "Matched" }).waitFor();
    await shot("invoices-live");
    await render();
    await page
      .getByRole("row")
      .filter({ hasText: `INV-${prefix}-501` })
      .getByRole("button", { name: "Details", exact: true })
      .click();
    await text("Reconciliation evidence");
    await page.getByRole("dialog").getByText("Matched", { exact: true }).first().waitFor();
    await shot("invoice-details-live");
    await render();
    await page.reload();
    await text("Reconciliation evidence");
    await page.getByRole("link", { name: "Open run" }).click();
    await text("Run " + runId.slice(0, 8) + " · Completed");
    step = "live transaction ledger";
    await page.goto(origin + "/app/transactions", { waitUntil: "domcontentloaded" });
    await text("Bank transaction ledger");
    const transactionSearch = page.getByLabel("Search bank transactions");
    await button("Next page").click();
    await page.locator('nav[aria-label="Pagination"] [aria-current="page"]').filter({ hasText: "2 /" }).waitFor();
    await transactionSearch.fill(`BANK-${prefix}-501`);
    await text(`BANK-${prefix}-501`);
    await page.getByLabel("Direction").selectOption("debit");
    await page.getByLabel("Posted from").fill(date);
    await page.getByRole("row").filter({ hasText: prefix }).filter({ hasText: "Matched" }).waitFor();
    await shot("transactions-live");
    await page
      .getByRole("row")
      .filter({ hasText: `BANK-${prefix}-501` })
      .getByRole("button", { name: "Details", exact: true })
      .click();
    await text("Reconciliation evidence");
    await page.getByRole("dialog").getByText("Matched", { exact: true }).first().waitFor();
    await shot("transaction-details-live");
    await text("Invoice INV-" + prefix + "-501");
    await render();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    step = "review mismatch";
    await page.getByRole("link", { name: "Exceptions", exact: true }).click();
    await page.getByLabel("Search exceptions").fill(prefix);
    await page.getByLabel("Category").selectOption("amount_mismatch");
    const mismatch = page.getByRole("row").filter({ hasText: "INV-" + prefix + "-502" });
    await mismatch.waitFor();
    await shot("exceptions");
    await mismatch.getByRole("button", { name: "Inspect" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("BANK-" + prefix + "-503").waitFor();
    await dialog.getByText("−₹1.00").waitFor();
    const findings = page.getByLabel("Investigation findings");
    await findings.fill("Checked the invoice and bank source.");
    await shot("investigation");
    await button("Start review").click();
    await button("Confirm decision").click();
    await text("Open → Under review");
    await findings.fill("Supplier transfer is one rupee below the invoice.");
    await button("Save note").click();
    await dialog.getByText("Supplier transfer is one rupee below the invoice.", { exact: true }).waitFor();
    await findings.fill("Documented the shortfall and referred it to accounts. No payment adjustment.");
    await button("Resolve investigation").click();
    await button("Confirm decision").click();
    await text("Under review → Resolved");
    await page.reload();
    await text("Under review → Resolved");
    await shot("resolution");
    const persisted = (
      await h.admin.query(
        `SELECT i.amount::text invoice,t.amount::text bank,rr.amount_delta::text delta,
    e.state,(select count(*)::int from audit_logs a where a.target_id=e.id and a.action='investigation_resolved') audits,
    (select count(*)::int from payment_allocations p where p.result_id=rr.id) allocations
    FROM exceptions e join reconciliation_results rr ON rr.id=e.result_id join invoices i on i.id=rr.invoice_id join transactions t on t.id=rr.transaction_id
    where rr.run_id=$1 and rr.status='amount_mismatch'`,
        [runId],
      )
    ).rows[0];
    assert.deepEqual(persisted, {
      invoice: "9410575",
      bank: "9410475",
      delta: "-100",
      state: "resolved",
      audits: 1,
      allocations: 0,
    });
    await page.keyboard.press("Escape");
    step = "report download";
    await page.getByRole("link", { name: "Reports", exact: true }).click();
    await text("₹95,356.25");
    await text("₹95,355.25");
    await shot("report");
    const event = page.waitForEvent("download");
    await button("Download CSV").click();
    const download = await event;
    const rows = parse(readFileSync(await download.path()), { bom: true, relax_column_count: true }) as string[][];
    const exported = rows.find((row) => row[0] === "INV-" + prefix + "-502")!;
    assert.equal(exported[8], "resolved");
    assert.equal(exported[9], "-1.00");
    assert.equal(exported[10], "");
    assert.equal(exported[3], "BANK-" + prefix + "-503");
    assert.equal(BigInt(exported[2]!.replace(".", "")), BigInt(persisted.invoice));
    assert.equal(BigInt(exported[5]!.replace(".", "")), BigInt(persisted.bank));
    for (const [key, value] of Object.entries({
      "Confirmed allocations": "1250.50",
      "Absolute mismatches": "1.00",
      "Unresolved mismatch investigations": "0.00",
      Debits: "95355.25",
      Credits: "100.00",
    }))
      assert.equal(rows.find((row) => row[0] === key)?.[1], value);
    await page.evaluate(() =>
      window.addEventListener("beforeprint", () => (document.documentElement.dataset.printed = "true"), { once: true }),
    );
    await button("Print summary").click();
    await page.locator("html[data-printed=true]").waitFor();
    await page.emulateMedia({ media: "print" });
    assert.equal(await button("Download CSV").count(), 0);
    await shot("print-summary");
    await page.emulateMedia({ media: "screen" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/api/v1/reports/summary?*", (route) => route.abort(), { times: 2 });
    await page.reload();
    await text("Cannot reach");
    await button("Try again").click();
    await text("₹95,356.25");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot("report-mobile");
    await page.goto(origin + "/app/transactions?search=BANK-" + prefix + "-501");
    await text("BANK-" + prefix + "-501");
    step = "mobile ledger and retry";
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/api/v1/transactions?*", (route) => route.abort(), { times: 2 });
    await page.reload();
    await text("Cannot reach");
    await shot("network-recovery");
    await button("Try again").click();
    await text("BANK-" + prefix + "-501");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot("transactions-mobile");
    await page.goto(origin + "/app/reconciliation", { waitUntil: "domcontentloaded" });
    await page.setViewportSize({ width: 390, height: 844 });
    await button("Bank statement").click();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot("mobile");
    step = "coverage, duplicates and unmatched records";
    const day = (n: number) => new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
    await button("Invoices").click();
    const invoiceRows = [
      "Invoice Number,Vendor Code,Issue Date,Due Date,Amount,Currency",
      ...["LATE", "FUTURE", "REPEAT", "REPEAT"].map(
        (tag, i) => prefix + "-" + tag + ",DEMO," + day(1) + "," + day(i === 1 ? 5 : 1) + "," + (70 + i) + ".01,INR",
      ),
    ];
    const moreBills = await upload(invoiceRows.join("\n"), "coverage-invoices.csv");
    await page.getByLabel(/I reviewed the/).check();
    await confirm();
    await button("Bank statement").click();
    await account.selectOption(accountId);
    await page.locator("input[name=from]").fill(day(1));
    await page.locator("input[name=to]").fill(day(3));
    const moreBank = await upload(
      "Reference,Date,Description,Debit,Credit,Currency\n" +
        prefix +
        "-DB," +
        day(1) +
        ",Other transfer,9.11,,INR\n" +
        prefix +
        "-CR," +
        day(3) +
        ",Refund,,8.22,INR",
      "coverage-bank.csv",
    );
    await page.getByLabel(/Statement coverage/).selectOption("true");
    await confirm();
    await page.getByLabel("Confirmed invoice import").selectOption(moreBills);
    await page.getByLabel("Confirmed bank statement").selectOption(moreBank);
    const moreRun = page.waitForResponse(
      (r) => r.url().endsWith("/reconciliation/runs") && r.request().method() === "POST",
    );
    await button("Run reconciliation").click();
    const second = (await (await moreRun).json()).run.id;
    await page.reload();
    await text("Run " + second.slice(0, 8) + " · Completed");
    for (const label of [
      "Missing payment",
      "Pending reconciliation",
      "Duplicate candidate",
      "Unmatched transaction",
      "Manual review",
    ])
      await text(label);
    const outcomes = (
      await h.admin.query(
        "SELECT rr.status,pa.id payment FROM reconciliation_results rr LEFT JOIN payment_allocations pa ON pa.result_id=rr.id WHERE rr.run_id=$1",
        [second],
      )
    ).rows;
    assert.deepEqual(outcomes.map((x) => x.status).sort(), [
      "duplicate",
      "duplicate",
      "manual_review",
      "missing_payment",
      "pending",
      "unmatched",
    ]);
    assert.ok(outcomes.every((x) => !x.payment));
    await page
      .getByRole("region", { name: "Reconciliation runs" })
      .evaluate((el) => el.scrollIntoView({ block: "start" }));
    await shot("coverage");
    step = "offline recovery";
    await page.route("**/api/v1/imports?page=*", (route) => route.abort());
    await button("Refresh").click();
    await text("Cannot reach");
    await page.unrouteAll();
    await button("Retry").click();
    await page.waitForSelector("progress", { state: "detached" });
    step = "session expiry";
    const token = (await page.context().cookies()).find((c) => c.name === "orbis")!.value;
    await h.admin.query("UPDATE sessions SET last_seen=now()-interval '31 minutes' WHERE token_digest=$1", [
      createHmac("sha256", h.secret).update(token).digest(),
    ]);
    await button("Refresh").click();
    await text("Session expired");
    step = "second workspace";
    await page.getByLabel("Work email").fill("fixture2@example.invalid");
    await page.getByLabel("Password").fill(required(process.env, "SEED_PASSWORD"));
    await button("Sign in").click();
    await text("SYNTHETIC 2");
    const targetWorkspace = "00000000-0000-4000-8000-000000000002";
    const current = await page.evaluate(async () => (await (await fetch("/api/v1/me")).json()).workspaceId);
    if (current !== targetWorkspace) {
      await page.getByLabel("Choose workspace").selectOption(targetWorkspace);
      await button("Switch and sign in").click();
      await page.getByLabel("Work email").fill("fixture2@example.invalid");
      await page.getByLabel("Password").fill(required(process.env, "SEED_PASSWORD"));
      await button("Sign in").click();
    }
    await text("Contact your workspace administrator");
    await page.getByRole("link", { name: "Workspace overview" }).click();
    await text("Financial records require");
    assert.equal(
      await page.evaluate(async () => (await (await fetch("/api/v1/me")).json()).workspaceId),
      targetWorkspace,
    );
    assert.ok(!(await page.locator("body").innerText()).includes(prefix));
    assert.equal(
      await page.evaluate(async (q) => (await (await fetch("/api/v1/invoices?search=" + q)).json()).total, prefix),
      0,
    );
    await shot("isolation");
    step = "sign out and return";
    await page.goto(origin + "/app/reconciliation");
    await button("Sign out").click();
    await page.getByLabel("Work email").waitFor();
    await page.goto(origin + "/app/settings");
    await page.getByRole("link", { name: "Sign in", exact: true }).click();
    await page.getByLabel("Work email").fill("fixture74@example.invalid");
    await page.getByLabel("Password").fill(required(process.env, "SEED_PASSWORD"));
    await button("Sign in").click();
    await page.waitForURL("**/app/settings");
    page.on("dialog", (d) => d.accept());
    for (const bank of [false, true]) {
      if (bank) await button("Bank accounts").click();
      await button(bank ? "Add bank account" : "Add vendor").click();
      await page.getByLabel("Display name").fill(bank ? "Synthetic current" : "Synthetic supplies");
      const code = (bank ? "B" : "V") + prefix.replace(/\d/g, "A").toUpperCase() + String(Date.now()).slice(-3);
      await page.getByLabel("Unique code").fill(code);
      if (bank) await page.getByLabel("Last four digits only").fill("0012");
      await button("Save entry").click();
      await text("Saved " + code);
      await button("Edit " + code).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await shot(bank ? "account-mobile" : "vendor-mobile");
    }
    const pref = page.getByLabel("Workspace motion");
    const choice = (await pref.inputValue()) === "reduced" ? "system" : "reduced";
    await pref.selectOption(choice);
    const saved = page.waitForResponse((r) => r.url().endsWith("/me/preferences") && r.request().method() === "PATCH");
    await button("Save preference").click();
    assert.equal((await saved).status(), 200);
    await page.locator("[data-motion=" + choice + "]").waitFor();
    assert.equal(await pref.inputValue(), choice);
    const metrics = finish();
    console.log(
      "Runtime transaction metrics",
      JSON.stringify({
        transaction: metrics.transaction,
        begin: metrics.begin,
        commit: metrics.commit,
        acquire: metrics.acquire,
        roundTrip: metrics.roundTrip,
      }),
    );
    assert.equal(errors.length, 0);
    const network = [...apiDurations.entries()].map(([route, values]) => {
      values.sort((a, b) => a - b);
      return {
        route,
        requests: values.length,
        p50Ms: Math.round(values[Math.floor((values.length - 1) * 0.5)]!),
        maxMs: Math.round(values.at(-1)!),
      };
    });
    console.log("Browser workflow passed. Zero uncaught page errors. API network timings " + JSON.stringify(network));
  } catch (e) {
    console.error(
      "Browser check failed at",
      step,
      e instanceof Error ? e.name : "unknown",
      e instanceof assert.AssertionError
        ? [e.actual, e.expected].map((v) => (typeof v === "number" ? v : typeof v))
        : "",
      (e as Error).stack?.match(/import-browser.ts:\d+/)?.[0],
    );
    process.exitCode = 1;
  } finally {
    await browser?.close();
    await server.close();
    await h.close();
  }
}
main().catch(() => {
  console.error("Browser harness unavailable");
  process.exitCode = 1;
});
