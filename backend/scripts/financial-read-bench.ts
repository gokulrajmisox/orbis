import { harness } from "./import-client.js";

const percentile = (values: number[], p: number) => values[Math.max(0, Math.ceil(values.length * p) - 1)]!;

async function main() {
  process.env.ORBIS_TEST_APPROVED = "yes";
  const h = await harness();
  try {
    const user = await h.login();
    const paths = process.argv.includes("--search")
      ? ["invoices?sort=amount&limit=25&search=-501"]
      : process.argv.includes("--workflow")
        ? ["exceptions?limit=20", "reports/summary?limit=20", "reports?limit=20"]
        : process.argv.includes("--filters")
          ? [
              "invoices?sort=amount&limit=25",
              "invoices?status=matched&limit=25",
              "transactions?direction=debit&page=2&limit=25",
              "transactions?status=matched&limit=25",
            ]
          : ["overview", "invoices?page=1&limit=20", "transactions?page=1&limit=20"];
    const results: Array<{
      route: string;
      sampleCount: number;
      failures: number;
      p50Ms: number;
      p95Ms: number;
      p99Ms: number;
      authP50Ms: number;
      meanMs: number;
      poolP50Ms: number;
      databaseP50Ms: number;
      appP50Ms: number;
    }> = [];
    for (const path of paths) {
      const warm = await user.call(path);
      console.log(path, warm.status, warm.data.total ?? warm.data.invoiceCount, warm.serverTiming);
      const samples: number[] = [];
      const auth: number[] = [];
      const pool: number[] = [];
      const database: number[] = [];
      const app: number[] = [];
      let failures = 0;
      for (let repetition = 0; repetition < 3; repetition++) {
        for (let i = 0; i < (process.argv.includes("--filters") ? 2 : 8); i++) {
          const start = performance.now();
          try {
            const response = await user.call(path);
            if (response.status !== 200) failures++;
            const measures = Object.fromEntries(
              (response.serverTiming ?? "")
                .split(",")
                .map((entry) => entry.trim().split(";dur="))
                .filter((pair) => pair.length === 2)
                .map(([name, duration]) => [name, Number(duration)]),
            );
            auth.push((measures.identity ?? 0) + (measures.contextLock ?? 0) + (measures.auth ?? 0));
            if (Number.isFinite(measures.pool)) pool.push(measures.pool);
            if (Number.isFinite(measures.database)) database.push(measures.database);
            if (Number.isFinite(measures.app)) app.push(measures.app);
          } catch {
            failures++;
          }
          samples.push(performance.now() - start);
        }
      }
      samples.sort((a, b) => a - b);
      pool.sort((a, b) => a - b);
      database.sort((a, b) => a - b);
      app.sort((a, b) => a - b);
      results.push({
        route: "/api/v1/" + path,
        sampleCount: samples.length,
        failures,
        p50Ms: Math.round(percentile(samples, 0.5)),
        p99Ms: Math.round(percentile(samples, 0.99)),
        authP50Ms: percentile(
          auth.sort((a, b) => a - b),
          0.5,
        ),
        p95Ms: Math.round(percentile(samples, 0.95)),
        meanMs: Math.round(samples.reduce((a, b) => a + b, 0) / samples.length),
        poolP50Ms: Math.round(percentile(pool, 0.5)),
        databaseP50Ms: Math.round(percentile(database, 0.5)),
        appP50Ms: Math.round(percentile(app, 0.5)),
      });
    }
    process.stdout.write("PHASE7C_FINANCIAL_READ_HTTP_LOOPBACK " + JSON.stringify(results) + "\n");
  } finally {
    await h.close();
  }
}
main().catch((error) => {
  process.stderr.write("Financial read benchmark failed: " + (error instanceof Error ? error.name : "unknown") + "\n");
  process.exitCode = 1;
});
