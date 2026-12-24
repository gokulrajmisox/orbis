import { chromium } from "playwright-core";
import { preview } from "vite";
import { harness } from "./import-client.js";
import { readFileSync, mkdirSync } from "node:fs";
import { randomUUID, createHmac } from "node:crypto";
import { required } from "../src/config/env.js";
import assert from "node:assert/strict";
async function main() {
  const origin = "http://127.0.0.1:5196";
  process.env.FRONTEND_ORIGIN = origin;
  const h = await harness();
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
    browser = await chromium.launch({ channel: "chrome", headless: true });
    const page = await browser.newPage({
      viewport: { width: 1344, height: 880 },
      reducedMotion: "reduce",
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.name));
    page.setDefaultTimeout(22000);
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const text = (t: string) =>
      page.getByText(t, { exact: false }).first().waitFor();
    const path = "../docs/performance/screenshots";
    mkdirSync(path, { recursive: true });
    const shot = async (name: string) => {
      await page.screenshot({
        path: path + "/" + name + ".png",
        animations: "disabled",
      });
    };
    const file = (name: string) =>
      readFileSync("../tests/fixtures/" + name + ".csv", "utf8");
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
        await button(
          "Choose or drop a CSV file UTF-8 · 10 MiB · 10,000 rows",
        ).dispatchEvent("drop", { dataTransfer: files });
      } else
        await page
          .locator("input[type=file]")
          .setInputFiles({
            name,
            mimeType: "text/csv",
            buffer: Buffer.from(csv),
          });
      const res = page.waitForResponse(
        (r) =>
          r.url().includes("/imports?kind=") && r.request().method() === "POST",
      );
      await button("Upload and preview").click();
      const response = await res;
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
    await page.keyboard.press("Tab");
    await page
      .getByLabel("Password")
      .fill(required(process.env, "SEED_PASSWORD"));
    await page.keyboard.press("Enter");
    await text("Import history");
    const prefix = randomUUID().slice(0, 8);
    step = "invalid";
    await upload(file("invalid-invoices"), "invalid.csv", true);
    await text("Use INR only");
    await shot("validation");
    step = "mapping";
    const valid = file("valid-invoices").replaceAll("DEMO", prefix);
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
    await text("125050");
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
    const date = (
      await h.admin.query(
        "SELECT (greatest(max(coverage_to),date '2027-02-01')+3)::text d FROM imports WHERE status='confirmed' AND account_id=$1",
        [await account.inputValue()],
      )
    ).rows[0].d;
    await page.locator("input[name=from]").fill(date);
    await page.locator("input[name=to]").fill(date);
    const b = await upload(
      file("valid-bank-statement")
        .replaceAll("DEMO", prefix)
        .replace(/2027-01-\d\d/g, date),
      "statement.csv",
    );
    await text('NEFT, invoice "501"');
    await confirm();
    assert.equal(
      (await h.admin.query("SELECT FROM invoices WHERE import_id=$1", [a]))
        .rowCount,
      2,
    );
    assert.equal(
      (await h.admin.query("SELECT FROM transactions WHERE import_id=$1", [b]))
        .rowCount,
      2,
    );
    step = "reload";
    await page.reload();
    await text("statement.csv");
    await text("invoices.csv");
    await page.setViewportSize({ width: 390, height: 844 });
    await button("Bank statement").click();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await shot("mobile");
    step = "offline recovery";
    await page.route("**/api/v1/imports?page=*", (route) => route.abort());
    await button("Refresh").click();
    await text("Cannot reach");
    await page.unrouteAll();
    await button("Retry").click();
    await page.waitForSelector("progress", { state: "detached" });
    step = "session expiry";
    const token = (await page.context().cookies()).find(
      (c) => c.name === "orbis",
    )!.value;
    await h.admin.query(
      "UPDATE sessions SET last_seen=now()-interval '31 minutes' WHERE token_digest=$1",
      [createHmac("sha256", h.secret).update(token).digest()],
    );
    await button("Refresh").click();
    await text("Session expired");
    assert.equal(errors.length, 0);
    console.log("Browser workflow passed. Zero uncaught page errors.");
  } catch (e) {
    console.error(
      "Browser check failed at",
      step,
      e instanceof Error ? e.name : "unknown",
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
