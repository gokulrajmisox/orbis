import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";

let server, browser;
before(async () => {
  server = await preview({
    root: "..",
    configFile: false,
    preview: { host: "127.0.0.1", port: 5197, strictPort: true },
    logLevel: "silent",
  });
  browser = await chromium.launch({ channel: "chrome", headless: true });
});
after(async () => {
  await browser?.close();
  await server?.close();
});

const origin = "http://127.0.0.1:5197";
const invoice = (number) => ({
  id: number,
  number,
  amount: "900719925474099301",
  currency: "INR",
  allocated_amount: "0",
  vendor_name: "Synthetic supplier",
  issue_date: "2026-01-01",
  due_date: "2026-01-07",
  reconciliation_status: null,
});
const ledger = (...items) => ({ items, total: items.length, page: 1, pages: items.length ? 1 : 0, limit: 25 });
async function open(t, handle) {
  const page = await browser.newPage({ viewport: { width: 820, height: 960 }, reducedMotion: "reduce" });
  t.after(() => page.context().close());
  let workspace = "A";
  page.setDefaultTimeout(8000);
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/me"))
      return route.fulfill({
        json: {
          id: workspace,
          workspaceId: workspace,
          workspaces: [{ id: workspace, name: "Team " + workspace }],
          permissions: ["write"],
        },
      });
    return handle(route, url.searchParams, workspace);
  });
  await page.goto(origin + "/app/invoices");
  return {
    page,
    switchTo: async (id) => {
      workspace = id;
      await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", { key: "orbis.session-change" })));
    },
  };
}

test("empty, service error, retry and exact paise above Number precision", async (t) => {
  let n = 0;
  const { page } = await open(t, (route) => {
    n++;
    if (n === 2) return route.fulfill({ status: 503, json: { error: {} } });
    return route.fulfill({ json: n === 1 ? ledger() : ledger(invoice("PRECISE")) });
  });
  await page.getByText("No invoices found").filter({ visible: true }).waitFor();
  await page.getByRole("searchbox").fill("precise");
  await page
    .getByText(/Service unavailable. Check your connection and try again/)
    .filter({ visible: true })
    .waitFor();
  await page.getByText("Records unavailable").filter({ visible: true }).waitFor();
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByText("₹9,00,71,99,25,47,40,993.01").filter({ visible: true }).waitFor();
  await page.getByText("Not reconciled").filter({ visible: true }).waitFor();
  assert.equal(n, 3);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test("debounces search, discards superseded results and isolates a rapid session switch", async (t) => {
  const calls = [];
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  const { page, switchTo } = await open(t, async (route, q, workspace) => {
    const search = q.get("search") ?? "";
    calls.push(workspace + search);
    if (search === "old" && workspace === "A") await held;
    return route.fulfill({ json: ledger(invoice(workspace + "-" + search)) });
  });
  await page.getByText("A-", { exact: true }).filter({ visible: true }).waitFor();
  const search = page.getByRole("searchbox");
  const pending = page.waitForRequest(/search=old/);
  await search.pressSequentially("old");
  await pending;
  await search.fill("current");
  await page.getByText("A-current").filter({ visible: true }).waitFor();
  await switchTo("B");
  await switchTo("C");
  await page.getByText("C-current").filter({ visible: true }).waitFor();
  release();
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))),
  );
  assert.doesNotMatch(await page.locator("body").innerText(), /A-old|A-current|B-current/);
  assert.deepEqual(
    calls.filter((x) => x.startsWith("A")),
    ["A", "Aold", "Acurrent"],
  );
});

test("opening and closing a detail page keeps pagination and avoids repeat table reads", async (t) => {
  const calls = [];
  const { page } = await open(t, (route, q) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/SECOND")) {
      calls.push("details");
      return route.fulfill({
        json: {
          invoice: {
            ...invoice("SECOND"),
            row_no: 2,
            vendor_code: "S",
            source_filename: "demo.csv",
            reconciliation_results: [],
          },
        },
      });
    }
    const current = Number(q.get("page"));
    calls.push(current);
    return route.fulfill({
      json: { ...ledger(invoice(current === 1 ? "FIRST" : "SECOND")), total: 26, pages: 2, page: current },
    });
  });
  await page.getByRole("button", { name: "Next page" }).click();
  const details = page.getByRole("row").filter({ hasText: "SECOND" }).getByRole("button", { name: "Details" });
  await details.focus();
  await page.keyboard.press("Enter");
  await page
    .getByRole("dialog")
    .getByText(/No completed reconciliation/)
    .waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal(new URL(page.url()).searchParams.get("page"), "2");
  assert.deepEqual(calls, [1, 2, "details"]);
});

test("session expiry clears the table and offers sign-in", async (t) => {
  const { page } = await open(t, (route, q) =>
    q.get("search")
      ? route.fulfill({ status: 401, json: { error: { code: "UNAUTHENTICATED" } } })
      : route.fulfill({ json: ledger(invoice("PRIVATE")) }),
  );
  await page.getByRole("row").filter({ hasText: "PRIVATE" }).waitFor();
  await page.route("**/api/v1/me", (route) =>
    route.fulfill({ status: 401, json: { error: { code: "UNAUTHENTICATED" } } }),
  );
  await page.getByRole("searchbox").fill("expired");
  await page.getByRole("link", { name: "Sign in" }).waitFor();
  assert.doesNotMatch(await page.locator("body").innerText(), /PRIVATE/);
});

test("a mismatch stays distinct from a confirmed allocation", async (t) => {
  const record = { ...invoice("REVIEW"), reconciliation_status: "amount_mismatch" };
  const { page } = await open(t, (route) =>
    route.fulfill({
      json: route.request().url().endsWith("/REVIEW")
        ? {
            invoice: {
              ...record,
              vendor_code: "S",
              row_no: 1,
              source_filename: "fixture.csv",
              reconciliation_results: [
                {
                  id: "result",
                  run_id: "run",
                  status: "amount_mismatch",
                  amount_delta: "-1",
                  transaction_reference: "TX1",
                  evidence: { reason: "REFERENCE_AMOUNT_MISMATCH" },
                },
              ],
            },
          }
        : ledger(record),
    }),
  );
  await page.getByRole("button", { name: "Details" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("The reference matches but the amounts differ.").waitFor();
  await dialog.getByText("None recorded").waitFor();
  await dialog.getByText(/difference −₹0.01/).waitFor();
});

test("review confirmation sends one versioned request and recovers from a conflict",async t=>{
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:"reduce"})
 t.after(()=>page.context().close())
 const issue={id:"case",type:"amount_mismatch",state:"under_review",version:2,created_at:"2026-12-26",invoice_number:"INV-X",invoice_amount:"12345",transaction_amount:"12344",amount_delta:"-1",evidence:{reason:"REFERENCE_AMOUNT_MISMATCH"},result_status:"amount_mismatch"}
 let calls=0
 await page.route("**/api/v1/**",route=>{
   const path=new URL(route.request().url()).pathname
   if(path.endsWith("/me"))return route.fulfill({json:{id:"A",workspaceId:"A",permissions:["write","review"],workspaces:[],csrfToken:"test-token"}})
   if(path.endsWith("/review")){
     calls++
     assert.equal(route.request().headers()["x-csrf-token"],"test-token")
     assert.equal(route.request().postDataJSON().version,2)
     return route.fulfill({status:409,json:{error:{code:"STALE_INVESTIGATION"}}})
   }
   if(path.endsWith("/history"))return route.fulfill({json:{...ledger(),state:calls?"resolved":"under_review",version:calls?3:2}})
   return route.fulfill({json:ledger(issue)})
 })
 await page.goto(origin+"/app/exceptions?open=case")
 const findings=page.getByLabel("Investigation findings")
 await findings.fill("short")
 const resolve=page.getByRole("button",{name:"Resolve investigation"})
 assert.equal(await resolve.isDisabled(),true)
 await findings.fill("Checked invoice and bank statement.")
 await resolve.click()
 assert.equal(calls,0)
 await page.getByRole("button",{name:"Confirm decision"}).click()
 await page.getByText(/This investigation has changed/).waitFor()
 await page.getByRole("button",{name:"Reload history"}).click()
 await page.getByRole("button",{name:"Reopen investigation"}).waitFor()
 assert.equal(calls,1)
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
})
test("empty reporting period has no download and no synthetic values",async t=>{
 const {page}=await open(t,route=>route.fulfill({json:{...ledger(),accounts:[],runs:[],run:null}}))
 await page.getByRole("link",{name:"Reports",exact:true}).click()
 await page.getByText("No completed runs in this period").waitFor()
 assert.equal(await page.getByRole("button",{name:"Download CSV"}).count(),0)
 assert.doesNotMatch(await page.locator("body").innerText(),/₹/)
})

test("retries one interrupted read within its deadline",async t=>{
 let n=0;
 const {page}=await open(t,route=>++n===1?route.abort():route.fulfill({json:ledger(invoice("Recovered"))}));
 await page.getByText("Recovered",{exact:true}).filter({visible:true}).waitFor();
 assert.equal(n,2)
})
