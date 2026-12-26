import { harness } from "./import-client.js";

async function main() {
  process.env.ORBIS_TEST_APPROVED = "yes";
  const h = await harness();
  const values: number[] = [];
  let acquisitionMs = 0;
  try {
    const acquired = performance.now();
    const client = await h.db.pool.connect();
    acquisitionMs = performance.now() - acquired;
    try {
      await client.query("SELECT 1");
      for (let i = 0; i < 30; i++) {
        const start = performance.now();
        await client.query("SELECT 1");
        values.push(performance.now() - start);
      }
    } finally { client.release(); }
    values.sort((a, b) => a - b);
    const p = (q: number) => Math.round(values[Math.ceil(values.length * q) - 1]!);
    console.log("PHASE7B_WARM_RUNTIME_RTT " + JSON.stringify({ requests: values.length, acquisitionMs: Math.round(acquisitionMs), p50Ms: p(0.5), p95Ms: p(0.95), p99Ms:p(0.99), meanMs: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) }));
  } finally { await h.close(); }
}
main().catch((error) => { process.stderr.write("Runtime round-trip benchmark failed: " + (error instanceof Error ? error.name : "unknown") + "\n"); process.exitCode = 1; });
