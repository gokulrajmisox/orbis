import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createHmac } from "node:crypto";
import { cpus, release } from "node:os";
import { verified } from "./guard.js";
import { config, required } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { database } from "../src/plugins/database.js";
import { service } from "../src/modules/auth/service.js";
import { profile, hooks, now, reset, finish, stats } from "./profile.js";
async function main() {
  const tag = process.argv[2];
  if (!tag || !/^[a-z0-9-]+$/.test(tag)) throw Error();
  const file = "../docs/performance/" + tag + ".json";
  mkdirSync("../docs/performance", { recursive: true });
  if (existsSync(file)) throw Error("Use a new label");
  const { c, pooled } = await verified(true);
  const cfg = config({ ...process.env, NODE_ENV: "test", LOG_LEVEL: "silent" });
  if (cfg.url.href !== pooled.href) throw Error();
  const db = database(pooled);
  profile(db.pool);
  const results: any[] = [];
  const report = {
    date: new Date(),
    cpu: cpus()[0]?.model,
    release: release(),
    node: process.version,
    region: process.env.NEON_REGION,
    results,
  };
  function save(row: any) {
    results.push(row);
    writeFileSync(
      file,
      JSON.stringify(
        report,
        (_, v) => (typeof v === "number" ? +v.toFixed(4) : v),
        2,
      ),
    );
    console.log(row.name, row.n, row.p95?.toFixed(1), row.errors);
  }
  const t = now(),
    auth = await service(db, cfg.secret),
    app = createApp(cfg, auth, db);
  hooks(app);
  const base = await app.listen({ host: "127.0.0.1", port: 0 });
  const sessions: { cookie: string; csrf: string }[] = [];
  let client = 1;
  async function measure(
    name: string,
    n: number,
    k: number,
    action: (i: number) => Promise<number>,
  ) {
    const times: number[] = [],
      status: Record<number, number> = {};
    client++;
    reset();
    let stop = false,
      peakLocks = 0,
      polls = 0;
    const watch = async () => {
      while (
        !stop &&
        k >= 5 &&
        ["shared", "separate", "mixed"].includes(name)
      ) {
        const res = await c.query(
          "SELECT count(*)::int AS waiting FROM pg_stat_activity WHERE datname=current_database() AND usename='orbis_runtime' AND wait_event_type='Lock'",
        );
        peakLocks = Math.max(peakLocks, res.rows[0].waiting);
        polls++;
        await new Promise((r) => setTimeout(r, 150));
      }
    };
    const observer = watch();
    const mem = process.memoryUsage().rss,
      startCpu = process.cpuUsage(),
      start = now();
    for (let i = 0; i < n; i += k)
      await Promise.all(
        Array.from({ length: Math.min(k, n - i) }, async (_, j) => {
          const tick = now(),
            s = await action(i + j);
          times.push(now() - tick);
          status[s] = (status[s] ?? 0) + 1;
        }),
      );
    const seconds = (now() - start) / 1000,
      cpu = process.cpuUsage(startCpu);
    stop = true;
    save({
      name,
      k,
      polls,
      peakLocks,
      ...stats(times),
      seconds,
      rps: n / seconds,
      errors: n - (status[200] ?? 0) - (status[204] ?? 0),
      status,
      cpuMs: (cpu.user + cpu.system) / 1000,
      rssDelta: process.memoryUsage().rss - mem,
      timing: finish(),
    });
    await observer;
  }
  async function request(
    path: string,
    index = 0,
    method: "GET" | "POST" | "PATCH" = "GET",
    payload?: any,
  ) {
    const s = sessions[index];
    return app.inject({
      method,
      url: path,
      remoteAddress: "127.0.0." + client,
      headers: {
        origin: cfg.origin,
        cookie: s?.cookie ?? "",
        "x-csrf-token": s?.csrf ?? "",
      },
      payload,
    });
  }
  const get = async (path: string, i = 0) =>
    (await request(path, i)).statusCode;
  const me = "/api/v1/me",
    prefs = me + "/preferences";
  try {
    save({ name: "startup", ms: now() - t });
    const cold = now(),
      conn = await db.pool.connect();
    save({ name: "fresh", ms: now() - cold });
    conn.release();
    if (!(await db.ready())) throw Error();
    const inventory = (
      await c.query(
        `SELECT (SELECT count(*) FROM users) users,(SELECT count(*) FROM workspaces) workspaces,(SELECT count(*) FROM memberships) memberships,(SELECT count(*) FROM sessions) sessions,(SELECT count(*) FROM pg_indexes WHERE schemaname='public' AND tablename<>'_prisma_migrations') indexes,(SELECT count(*) FROM pg_index WHERE NOT indisvalid) invalid`,
      )
    ).rows[0];
    save({ name: "inventory", ...inventory });
    await measure("select1", 100, 1, async () => {
      await db.pool.query("SELECT 1");
      return 200;
    });
    await measure("transaction", 12, 1, async () => {
      const p = await db.pool.connect();
      try {
        for (const q of ["BEGIN", "SELECT 1", "SELECT 1", "COMMIT"])
          await p.query(q);
        return 200;
      } finally {
        p.release();
      }
    });
    await measure("login", 7, 1, async (i) => {
      const r = await request("/api/v1/auth/login", 99, "POST", {
        email: "fixture" + (i === 6 ? 2 : 1) + "@example.invalid",
        password: required(process.env, "SEED_PASSWORD"),
      });
      if (r.statusCode !== 200) throw Error();
      sessions.push({
        cookie: String(r.headers["set-cookie"]).split(";")[0]!,
        csrf: r.json().csrfToken,
      });
      return r.statusCode;
    });
    const token = sessions[0]!.cookie.split("=")[1]!;
    const plan = await db.pool.query(
      "EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) SELECT * FROM session_identity($1)",
      [createHmac("sha256", cfg.secret).update(token).digest()],
    );
    const p = plan.rows[0]["QUERY PLAN"][0];
    save({
      name: "identityPlan",
      node: p.Plan["Node Type"],
      executionMs: p["Execution Time"],
      hits: p.Plan["Shared Hit Blocks"],
    });
    for (const path of ["/health", "/ready", me, "/api/v1/workspaces", prefs]) {
      const r = await request(path);
      if (r.statusCode !== 200) throw Error();
      save({ name: "warm " + path, bytes: r.rawPayload.length });
    }
    await Promise.all(Array.from({ length: 5 }, (_, i) => get(me, i)));
    if (process.argv.includes("--refresh")) {
      // Age only this run's synthetic session. Keep setup outside timing.
      for (let trial = 0; trial < 3; trial++) {
        const aged = await c.query(
          "UPDATE sessions SET last_seen=now()-interval '2 minutes' WHERE token_digest=$1 AND revoked_at IS NULL",
          [createHmac("sha256", cfg.secret).update(token).digest()],
        );
        if (aged.rowCount !== 1) throw Error();
        await measure("shared", 5, 5, () => get(me));
      }
      await measure(
        "logout",
        sessions.length,
        1,
        async (i) =>
          (await request("/api/v1/auth/logout", i, "POST")).statusCode,
      );
      return;
    }
    for (const [name, k] of [
      ["/health", 1],
      ["/health", 10],
      ["/ready", 1],
    ] as const)
      await measure(name, 100, k, () => get(name));
    for (const kind of ["shared", "separate", "mixed"]) {
      const who = (i: number) =>
        kind === "shared" ? 0 : kind === "mixed" ? (i % 2 ? 6 : 0) : i % 5;
      for (const k of [1, 5, 10, 20]) {
        const n = k === 1 ? 6 : k === 5 && kind !== "mixed" ? 35 : k;
        const repeats = k === 5 && kind !== "mixed" ? 3 : 1;
        for (let j = 0; j < repeats; j++)
          await measure(kind, k === 5 && kind === "mixed" ? 15 : n, k, (i) =>
            get(me, who(i)),
          );
      }
    }
    for (const path of ["/api/v1/workspaces", prefs])
      for (const mode of ["shared", "separate"])
        await measure(path + " " + mode, 100, 5, (i) =>
          get(path, mode === "shared" ? 0 : i % 5),
        );
    let v = (await request(prefs)).json().version;
    await measure("patch", 4, 1, async () => {
      const r = await request(prefs, 0, "PATCH", {
        version: v,
        motion: "reduced",
      });
      if (r.statusCode === 200) v++;
      return r.statusCode;
    });
    const http = async () => {
      const r = await fetch(base + me, {
        headers: { cookie: sessions[0]!.cookie },
      });
      await r.arrayBuffer();
      return r.status;
    };
    await http();
    await measure("http me", 100, 5, http);
    await measure(
      "logout",
      sessions.length,
      1,
      async (i) => (await request("/api/v1/auth/logout", i, "POST")).statusCode,
    );
  } finally {
    await app.close();
    await c.end();
  }
}
main().catch((e) => {
  console.error(
    "Matrix stopped",
    /^\w{2,18}$/.test(e.code) ? e.code : "check target or workload",
  );
  process.exitCode = 1;
});
