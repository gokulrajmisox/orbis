import { harness } from "./import-client.js";
import { finish, profile, reset, stats } from "./profile.js";
import { writeFileSync } from "node:fs";
async function main() {
  const h = await harness();
  try {
    profile(h.db.pool);
    const { call } = await h.login();
    const item = (await call("imports")).data.items.find(
      (row: { status: string; parser: string }) =>
        row.status === "confirmed" && row.parser === "csv-v1",
    );
    if (!item) throw Error();
    const results = [];
    for (const [route, path] of [
      ["history", "imports"],
      ["preview", "imports/" + item.id + "/preview"],
    ] as const) {
      // Separate the two workloads across the 120/minute client window.
      if (route === "preview") {
        if (process.argv.includes("--history")) break;
        await new Promise((resolve) => setTimeout(resolve, 61000));
      }
      if ((await call(path)).status !== 200) throw Error();
      reset();
      const times = [];
      for (let i = 0; i < 100; i++) {
        const start = performance.now();
        const result = await call(path);
        if (result.status !== 200) {
          console.log("Read status", result.status);
          throw Error();
        }
        times.push(performance.now() - start);
      }
      const row = { route, ...stats(times), metrics: finish() };
      results.push(row);
      console.log(route, row.p95);
    }
    if ((await call("auth/logout", "POST")).status !== 204) throw Error();
    writeFileSync(
      process.argv.includes("--history")
        ? "../docs/performance/phase5-history.json"
        : "../docs/performance/phase5-reads.json",
      JSON.stringify(results, null, 2),
    );
  } finally {
    await h.close();
  }
}
main().catch(() => {
  console.error("Read benchmark failed");
  process.exitCode = 1;
});
