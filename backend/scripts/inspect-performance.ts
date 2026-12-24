import { createHmac, timingSafeEqual } from "node:crypto";
import { verified } from "./guard.js";
import { config, required } from "../src/config/env.js";
import { database } from "../src/plugins/database.js";
import { service, allowed } from "../src/modules/auth/service.js";
import { readSql } from "../src/modules/auth/read.js";
import { createApp } from "../src/app.js";
import { now, stats } from "./profile.js";

async function main() {
  const { c, pooled } = await verified(true);
  const cfg = config({ ...process.env, NODE_ENV: "test", LOG_LEVEL: "silent" });
  const db = database(pooled);
  const auth = await service(db, cfg.secret);
  const app = createApp(cfg, auth, db);
  try {
    await app.ready();
    if (!(await db.ready())) throw Error();
    const indexes = await c.query(
      "SELECT tablename,indexdef FROM pg_indexes WHERE schemaname='public' AND tablename<>'_prisma_migrations' ORDER BY tablename,indexname",
    );
    console.log(
      JSON.stringify({ indexes: indexes.rows.map((r) => r.indexdef) }),
    );
    const body = {
      email: "fixture2@example.invalid",
      password: required(process.env, "SEED_PASSWORD"),
    };
    const { token, csrfToken } = await auth.login(body);
    try {
      const hash = (v: string) =>
        createHmac("sha256", cfg.secret).update(v).digest();
      const digest = hash(token),
        anti = hash(csrfToken),
        cookie = "orbis=" + token;
      console.log(
        JSON.stringify({
          loginBytes: Buffer.byteLength(JSON.stringify(body)),
          cookieBytes: cookie.length,
          csrfHeaderBytes: csrfToken.length,
        }),
      );
      for (const [name, op] of Object.entries({
        cookie: () => app.parseCookie(cookie),
        hash: () => hash(token),
        permission: () => allowed("viewer", "read"),
        csrf: () => timingSafeEqual(hash(csrfToken), anti),
        silentLog: () =>
          app.log.info({
            event: "response",
            method: "GET",
            route: "/api/v1/me",
            status: 200,
          }),
      })) {
        const times = [];
        for (let i = 0; i < 1100; i++) {
          const t = now();
          op();
          if (i >= 100) times.push(now() - t);
        }
        console.log(JSON.stringify({ name, ...stats(times) }));
      }
      for (const prefs of [false, true]) {
        for (let i = 0; i < 3; i++) {
          const res = await db.pool.query(
            "EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) " + readSql(prefs),
            [digest],
          );
          const plan = res.rows[0]["QUERY PLAN"][0];
          // Predicate strings in EXPLAIN can include substituted secrets.
          function nodes(p: any): object[] {
            return [
              {
                type: p["Node Type"],
                table: p["Relation Name"],
                index: p["Index Name"],
                rows: p["Actual Rows"],
                ms: p["Actual Total Time"],
              },
              ...(p.Plans ?? []).flatMap(nodes),
            ];
          }
          console.log(
            JSON.stringify({
              prefs,
              executionMs: plan["Execution Time"],
              nodes: nodes(plan.Plan),
            }),
          );
        }
      }
    } finally {
      await auth.execute(token, "logout", csrfToken);
    }
  } finally {
    await app.close();
    await c.end();
  }
}
main().catch(() => {
  console.error("Inspection failed");
  process.exitCode = 1;
});
