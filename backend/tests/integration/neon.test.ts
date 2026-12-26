import { it, expect, beforeAll, afterAll, describe } from "vitest";
import { randomBytes, createHmac } from "node:crypto";
import { verified } from "../../scripts/guard.js";
import { seed } from "../../prisma/seed.js";
import { config, required } from "../../src/config/env.js";
import { database, context } from "../../src/plugins/database.js";
import { service } from "../../src/modules/auth/service.js";
import { createApp } from "../../src/app.js";
import { moneyJSON } from "../../src/shared/money.js";
import { readSql } from "../../src/modules/auth/read.js";
describe.skipIf(process.env.ORBIS_TEST_APPROVED !== "yes")(
  "disposable Neon only",
  () => {
    let admin: Awaited<ReturnType<typeof verified>>["c"],
      db: ReturnType<typeof database>,
      app: ReturnType<typeof createApp>;
    let m: string,
      w: string,
      foreign: string,
      digest: Buffer,
      cookie: string,
      csrf: string,
      password: string,
      origin: string;
    const headers = () => ({ cookie, origin, "x-csrf-token": csrf });
    async function login(n: number, pass = password) {
      return app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        headers: { origin },
        payload: { email: "fixture" + n + "@example.invalid", password: pass, workspaceId: "00000000-0000-4000-8000-00000000000" + n },
      });
    }
    async function count() {
      return (
        await admin.query(
          "SELECT (SELECT count(*) FROM imports) AS files,(SELECT count(*) FROM invoices) AS bills,(SELECT count(*) FROM transactions) AS payments,(SELECT count(*) FROM memberships) AS members",
        )
      ).rows[0];
    }
    beforeAll(async () => {
      const target = await verified(true);
      admin = target.c;
      const cfg = config({
        ...process.env,
        NODE_ENV: "test",
        LOG_LEVEL: "silent",
      });
      origin = cfg.origin;
      password = required(process.env, "SEED_PASSWORD");
      await seed(admin, password);
      db = database(target.pooled, 1);
      expect(await db.ready()).toBe(true);
      app = createApp(cfg, await service(db, cfg.secret), db);
      const r = await login(1);
      expect(r.statusCode).toBe(200);
      cookie = String(r.headers["set-cookie"]).split(";")[0]!;
      csrf = r.json().csrfToken;
      digest = createHmac("sha256", cfg.secret)
        .update(cookie.split("=")[1]!)
        .digest();
      const rows = (
        await admin.query(
          "SELECT id,workspace_id FROM memberships WHERE workspace_id IN ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002') ORDER BY workspace_id",
        )
      ).rows;
      m = rows[0].id;
      w = rows[0].workspace_id;
      foreign = rows[1].id;
    });
    afterAll(async () => {
      if (app) await app.close();
      else if (db) await db.close();
      if (admin) await admin.end();
    });
    it("idempotent seed", async () => {
      const before = await count();
      await seed(admin, password);
      expect(await count()).toEqual(before);
      // Confirmed CSV imports persist between runs. Check the four original
      // fixtures separately and still assert unchanged global totals above.
      const seeded = (
        await admin.query(`
        SELECT count(*) AS files,
          (SELECT count(*) FROM invoices JOIN imports ON imports.id=import_id WHERE parser='synthetic-v1') AS bills,
          (SELECT count(*) FROM transactions JOIN imports ON imports.id=import_id WHERE parser='synthetic-v1') AS payments,
          (SELECT count(*) FROM memberships WHERE workspace_id IN ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002')) AS members
        FROM imports WHERE parser='synthetic-v1'`)
      ).rows[0];
      expect(seeded).toEqual({
        files: "4",
        bills: "2",
        payments: "2",
        members: "2",
      });
    });
    it("runtime identity and readiness", async () => {
      expect(
        (await db.pool.query("SELECT current_user AS actor")).rows[0].actor,
      ).toBe("orbis_runtime");
      expect((await app.inject("/ready")).statusCode).toBe(200);
    });
    it("preserves PostgreSQL signed BIGINT precision through JSON", async () => {
      const rows = await db.client.$queryRaw<
        { amount: bigint }[]
      >`SELECT ${-9007199254740993n}::bigint AS amount`;
      expect(moneyJSON(rows[0]!.amount)).toBe("-9007199254740993");
    });
    it("invalid password", async () =>
      expect((await login(1, "invalid")).statusCode).toBe(401));
    it("authenticated member sees only own grants", async () => {
      const r = await app.inject({ url: "/api/v1/me", headers: headers() });
      expect(r.json()).toMatchObject({ role: "analyst", workspaceId: w });
      expect(r.json().workspaces).toHaveLength(1);
      const viewer = await login(2);
      const me = await app.inject({
        url: "/api/v1/me",
        headers: {
          cookie: String(viewer.headers["set-cookie"]).split(";")[0]!,
        },
      });
      expect(me.json().permissions).toEqual(["read"]);
    });
    it("RLS allows scoped reads, clears context on pool reuse", async () => {
      await db.client.$transaction(async (tx) => {
        await context(tx, w, m, digest);
        const rows = await tx.vendors.findMany();
        expect(rows.map((x) => x.workspace_id)).toEqual([w]);
      });
      expect(await db.client.vendors.count()).toBe(0);
    });
    it("ledger policies check session context even without a workspace predicate", async () => {
      const c = await db.pool.connect();
      const query = ["invoices","transactions","payment_allocations","reconciliation_results"]
        .map(table => "SELECT DISTINCT workspace_id FROM " + table).join(" UNION ");
      try {
        await c.query("BEGIN");
        await c.query("SELECT set_config('orbis.workspace',$1,true),set_config('orbis.member',$2,true),set_config('orbis.digest',$3,true)",[w,m,digest.toString("hex")]);
        expect((await c.query(query)).rows).toEqual([{workspace_id:w}]);
        await c.query("SELECT set_config('orbis.workspace','00000000-0000-4000-8000-000000000002',true)");
        expect((await c.query(query)).rows).toEqual([]);
        await c.query("ROLLBACK");
        expect((await c.query(query)).rows).toEqual([]);
      } finally {
        await c.query("ROLLBACK");
        c.release();
      }
    });
    it("RLS denies foreign write", async () => {
      const c = await db.pool.connect();
      try {
        await c.query("BEGIN");
        await c.query(
          "SELECT set_config('orbis.workspace',$1,true),set_config('orbis.member',$2,true),set_config('orbis.digest',$3,true)",
          [w, m, digest.toString("hex")],
        );
        await expect(
          c.query(
            "INSERT INTO user_preferences(workspace_id,member_id) VALUES('00000000-0000-4000-8000-000000000002',$1)",
            [foreign],
          ),
        ).rejects.toMatchObject({ code: "42501" });
      } finally {
        await c.query("ROLLBACK");
        c.release();
      }
    });
    it("composite FK rejects foreign membership as runtime", async () => {
      const c = await db.pool.connect();
      try {
        await c.query("BEGIN");
        const d = randomBytes(32);
        await c.query(
          "SELECT set_config('orbis.workspace',$1,true),set_config('orbis.member',$2,true),set_config('orbis.digest',$3,true)",
          [w, foreign, d.toString("hex")],
        );
        await expect(
          c.query(
            "INSERT INTO sessions(workspace_id,member_id,token_digest,csrf_digest,expires_at) VALUES($1,$2,$3,$3,now()+interval '1 hour')",
            [w, foreign, d],
          ),
        ).rejects.toMatchObject({ code: "23503" });
      } finally {
        await c.query("ROLLBACK");
        c.release();
      }
    });
    it("CSRF and version protection, append-only audit", async () => {
      const url = "/api/v1/me/preferences",
        version = (await app.inject({ url, headers: headers() })).json()
          .version;
      const patch = {
        url,
        method: "PATCH" as const,
        headers: headers(),
        payload: { version, motion: "reduced" },
      };
      expect(
        (await app.inject({ ...patch, headers: { cookie, origin } }))
          .statusCode,
      ).toBe(403);
      expect((await app.inject(patch)).statusCode).toBe(200);
      expect(
        (await app.inject({ url, headers: headers() })).json(),
      ).toMatchObject({
        version: version + 1,
        motion: "reduced",
      });
      expect((await app.inject(patch)).statusCode).toBe(409);
      expect(
        (
          await admin.query(
            "SELECT FROM audit_logs WHERE action='preferences_changed' AND actor=$1",
            [m],
          )
        ).rowCount,
      ).toBeGreaterThan(0);
      await expect(
        db.pool.query("UPDATE audit_logs SET action=action WHERE false"),
      ).rejects.toMatchObject({ code: "42501" });
    });
    it("reflects changed grants and deactivation on the next read", async () => {
      const read = () => app.inject({ url: "/api/v1/me", headers: headers() });
      try {
        await admin.query("UPDATE memberships SET role='viewer' WHERE id=$1", [
          m,
        ]);
        expect((await read()).json().permissions).toEqual(["read"]);
        await admin.query("UPDATE memberships SET active=false WHERE id=$1", [
          m,
        ]);
        expect((await read()).statusCode).toBe(401);
      } finally {
        await admin.query(
          "UPDATE memberships SET role='analyst',active=true WHERE id=$1",
          [m],
        );
      }
    });
    it("refreshes only due activity and rejects absolute expiry", async () => {
      const r = await login(1);
      const fresh = String(r.headers["set-cookie"]).split(";")[0]!;
      const key = createHmac("sha256", required(process.env, "SESSION_SECRET"))
        .update(fresh.split("=")[1]!)
        .digest();
      const read = () =>
        app.inject({ url: "/api/v1/me", headers: { cookie: fresh } });
      await admin.query(
        "UPDATE sessions SET last_seen=now()-interval '29 minutes' WHERE token_digest=$1",
        [key],
      );
      expect((await read()).statusCode).toBe(200);
      const seen = async () =>
        (
          await admin.query(
            "SELECT last_seen::text AS stamp,last_seen>now()-interval '1 minute' AS recent FROM sessions WHERE token_digest=$1",
            [key],
          )
        ).rows[0];
      const first = await seen();
      expect(first.recent).toBe(true);
      expect((await read()).statusCode).toBe(200);
      expect(await seen()).toEqual(first);
      await admin.query(
        "UPDATE sessions SET created_at=now()-interval '9 hours',expires_at=now()-interval '1 second' WHERE token_digest=$1",
        [key],
      );
      expect((await read()).statusCode).toBe(401);
    });
    it("refreshes once, respects read grants and rechecks revocation", async () => {
      const r = await login(1);
      const fresh = String(r.headers["set-cookie"]).split(";")[0]!;
      const key = createHmac("sha256", required(process.env, "SESSION_SECRET"))
        .update(fresh.split("=")[1]!)
        .digest();
      const refresh = (grants: string[]) =>
        db.pool.query(readSql(true, true), [key, grants]);
      const state = async () =>
        (
          await admin.query(
            "SELECT xmin::text AS revision,last_seen>now()-interval '1 minute' AS recent FROM sessions WHERE token_digest=$1",
            [key],
          )
        ).rows[0];
      await admin.query(
        "UPDATE sessions SET last_seen=now()-interval '2 minutes' WHERE token_digest=$1",
        [key],
      );
      const initial = await state();
      await refresh([]);
      expect(await state()).toEqual(initial);
      const result = await refresh(["analyst"]);
      expect(result.rows[0]).toMatchObject({ recent: true, workspace: w });
      const updated = await state();
      expect(updated.recent).toBe(true);
      await refresh(["analyst"]);
      expect(await state()).toEqual(updated);
      await admin.query(
        "UPDATE sessions SET revoked_at=now(),last_seen=now()-interval '2 minutes' WHERE token_digest=$1",
        [key],
      );
      expect((await refresh(["analyst"])).rowCount).toBe(0);
      expect((await state()).recent).toBe(false);
      expect(await db.client.sessions.count()).toBe(0);
    });
    it("isolates parallel reads and rejects replay after concurrent logout", async () => {
      const target = await verified(true);
      await target.c.end();
      const cfg = config({
        ...process.env,
        NODE_ENV: "test",
        LOG_LEVEL: "silent",
      });
      const multi = database(target.pooled, 5);
      const parallel = createApp(cfg, await service(multi, cfg.secret), multi);
      try {
        const [a, b] = await Promise.all([login(1), login(2)]);
        const cookies = [a, b].map(
          (r) => String(r.headers["set-cookie"]).split(";")[0]!,
        );
        const read = (i: number) =>
          parallel.inject({
            url: "/api/v1/me",
            headers: { cookie: cookies[i]! },
          });
        const key = createHmac("sha256", cfg.secret)
          .update(cookies[0]!.split("=")[1]!)
          .digest();
        await admin.query(
          "UPDATE sessions SET last_seen=now()-interval '2 minutes' WHERE token_digest=$1",
          [key],
        );
        const results = await Promise.all([0, 1, 0, 1, 0].map(read));
        expect(
          (
            await admin.query(
              "SELECT last_seen>now()-interval '1 minute' AS recent FROM sessions WHERE token_digest=$1",
              [key],
            )
          ).rows[0].recent,
        ).toBe(true);
        results.forEach((r, i) =>
          expect(r.json()).toMatchObject({
            email: "fixture" + (1 + (i % 2)) + "@example.invalid",
            permissions:
              i % 2 ? ["read"] : ["read", "review", "write", "export"],
          }),
        );
        const [logout, inFlight] = await Promise.all([
          parallel.inject({
            url: "/api/v1/auth/logout",
            method: "POST",
            headers: {
              origin,
              cookie: cookies[0]!,
              "x-csrf-token": a.json().csrfToken,
            },
          }),
          read(0),
        ]);
        expect(logout.statusCode).toBe(204);
        expect([200, 401]).toContain(inFlight.statusCode);
        expect((await read(0)).statusCode).toBe(401);
        expect((await read(1)).statusCode).toBe(200);
        const checks = await Promise.all(
          Array.from({ length: 5 }, () =>
            multi.pool.query("SELECT count(*)::int AS n FROM sessions"),
          ),
        );
        expect(checks.map((r) => r.rows[0].n)).toEqual([0, 0, 0, 0, 0]);
      } finally {
        await parallel.close();
      }
    });
    it("rejects a read queued behind a committing revocation", async () => {
      const r = await login(1);
      const fresh = String(r.headers["set-cookie"]).split(";")[0]!;
      const key = createHmac("sha256", required(process.env, "SESSION_SECRET"))
        .update(fresh.split("=")[1]!)
        .digest();
      await admin.query("BEGIN");
      try {
        await admin.query(
          "UPDATE sessions SET revoked_at=now() WHERE token_digest=$1",
          [key],
        );
        const pending = app
          .inject({ url: "/api/v1/me", headers: { cookie: fresh } })
          .then((r) => r.statusCode);
        let blocked = false;
        for (let i = 0; i < 6 && !blocked; i++) {
          const result = await admin.query(
            "SELECT EXISTS(SELECT FROM pg_stat_activity WHERE usename='orbis_runtime' AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS blocked",
          );
          blocked = result.rows[0].blocked;
        }
        await admin.query("COMMIT");
        expect(await pending).toBe(401);
        expect(blocked).toBe(true);
      } finally {
        await admin.query("ROLLBACK");
      }
    });
    it("logout revokes session", async () => {
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/v1/auth/logout",
            headers: headers(),
          })
        ).statusCode,
      ).toBe(204);
      expect(
        (await app.inject({ url: "/api/v1/me", headers: headers() }))
          .statusCode,
      ).toBe(401);
    });
    it("idle expiry", async () => {
      const r = await login(1);
      await admin.query(
        "UPDATE sessions SET last_seen=now()-interval '31 minutes' WHERE member_id=$1",
        [m],
      );
      expect(
        (
          await app.inject({
            url: "/api/v1/me",
            headers: { cookie: String(r.headers["set-cookie"]).split(";")[0]! },
          })
        ).statusCode,
      ).toBe(401);
    });
  },
);
