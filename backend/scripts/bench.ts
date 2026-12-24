import { performance } from "node:perf_hooks";
import { cpus, platform } from "node:os";
import { config, required } from "../src/config/env.js";
import { database } from "../src/plugins/database.js";
import { service } from "../src/modules/auth/service.js";
import { createApp } from "../src/app.js";
import { verified } from "./guard.js";
async function main() {
  const remote = process.argv.includes("--neon");
  if (remote) {
    const { c } = await verified(true);
    await c.end();
  }
  const cfg = config({
    ...process.env,
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    TEST_DATABASE_URL: remote
      ? required(process.env, "TEST_DATABASE_URL")
      : "postgresql://orbis_runtime:unused@ep-offline-pooler.test.neon.tech/offline?sslmode=verify-full",
  });
  const db = database(
    remote ? cfg.url : new URL("postgresql://127.0.0.1:1/unused"),
  );
  const start = performance.now();
  const app = createApp(cfg, await service(db, cfg.secret), db);
  try {
    await app.ready();
    console.log({
      runtime: process.version,
      os: platform(),
      cpu: cpus()[0]?.model,
      region: remote ? required(process.env, "NEON_REGION") : "offline",
      startupMs: performance.now() - start,
    });
    let cookie = "";
    async function measure(path: string, n: number, concurrency: number) {
      const times: number[] = [];
      let failures = 0;
      for (let i = 0; i < n; i += concurrency)
        await Promise.all(
          Array.from({ length: concurrency }, async () => {
            const t = performance.now();
            const r = await app.inject({
              url: path,
              remoteAddress: "127.0.0." + (path === "/health" ? concurrency + 1 : 20 + concurrency),
              headers: { cookie },
            });
            times.push(performance.now() - t);
            if (r.statusCode !== 200) failures++;
          }),
        );
      times.sort((a, b) => a - b);
      console.log({
        path,
        n,
        concurrency,
        failures,
        ms: [50, 95, 99].map((p) => times[Math.ceil((n * p) / 100) - 1]),
      });
    }
    await app.inject("/health");
    await measure("/health", 100, 1);
    await measure("/health", 100, 10);
    if (remote) {
      const t = performance.now();
      if (!(await db.ready())) throw Error();
      console.log({ coldConnectionAndCheckMs: performance.now() - t });
      const r = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        headers: { origin: cfg.origin },
        payload: {
          email: "fixture1@example.invalid",
          password: required(process.env, "SEED_PASSWORD"),
        },
      });
      if (r.statusCode !== 200) throw Error();
      cookie = String(r.headers["set-cookie"]).split(";")[0]!;
      await measure("/ready", 100, 1);
      await measure("/api/v1/me", 100, 5);
      await app.inject({
        url: "/api/v1/auth/logout",
        method: "POST",
        headers: {
          origin: cfg.origin,
          cookie,
          "x-csrf-token": r.json().csrfToken,
        },
      });
    }
  } finally {
    await app.close();
  }
}
main().catch(() => {
  console.error("Benchmark failed");
  process.exitCode = 1;
});
