import { createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { Fault, type Auth } from "../auth/service.js";
import { readSql } from "../auth/read.js";

type Entry = { name: string; code?: string; lastFour?: string; id?: string; version?: number; active?: boolean };
export function directoryRoutes(api: FastifyInstance, pool: Pool, auth: Auth, secret: string, cookie: string) {
  for (const bank of [false, true]) {
    const table = bank ? "bank_accounts" : "vendors",
      field = bank ? "label" : "name",
      path = "/directory/" + (bank ? "accounts" : "vendors");
    api.get<{ Querystring: { search?: string; page?: string } }>(
      path,
      {
        schema: {
          querystring: {
            type: "object",
            additionalProperties: false,
            properties: {
              search: { type: "string", maxLength: 100 },
              page: { type: "string", pattern: "^[1-9][0-9]{0,4}$" },
            },
          },
        },
      },
      async (r) => {
        const token = r.cookies[cookie];
        if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new Fault(401, "UNAUTHENTICATED");
        const row = (
          await pool.query(
            readSql(
              false,
              false,
              `(SELECT coalesce(json_agg(x),'[]') FROM (
 SELECT id,code,${field} name,active,version${bank ? ",last_four" : ""} FROM ${table}
 WHERE workspace_id=l.workspace AND (strpos(lower(code),lower($2))>0 OR strpos(lower(${field}),lower($2))>0)
 ORDER BY code,id LIMIT 26 OFFSET $3) x) items`,
            ),
            [
              createHmac("sha256", secret).update(token).digest(),
              r.query.search?.trim() ?? "",
              (Number(r.query.page ?? 1) - 1) * 25,
            ],
          )
        ).rows[0];
        if (!row) throw new Fault(401, "UNAUTHENTICATED");
        if (!["admin", "analyst"].includes(row.role_name)) throw new Fault(403, "DIRECTORY_DENIED");
        return { items: row.items.slice(0, 25), more: row.items.length > 25 };
      },
    );
    for (const create of [true, false])
      api.route<{ Body: Entry }>({
        method: create ? "POST" : "PATCH",
        url: path,
        schema: {
          body: {
            type: "object",
            additionalProperties: false,
            required: create ? ["name", "code", ...(bank ? ["lastFour"] : [])] : ["name", "id", "version", "active"],
            properties: {
              name: { type: "string", minLength: 1, maxLength: 100 },
              ...(create
                ? {
                    code: { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$" },
                    ...(bank ? { lastFour: { type: "string", pattern: "^[0-9]{4}$" } } : {}),
                  }
                : {
                    id: { type: "string", format: "uuid" },
                    active: { type: "boolean" },
                    version: { type: "integer", minimum: 1, maximum: 2147483646 },
                  }),
            },
          },
        },
        handler: async (r) => {
          const token = r.cookies[cookie],
            user = await auth.execute(token, "me");
          if (!token || !user || !("permissions" in user) || !user.csrfToken || !user.permissions?.includes("admin"))
            throw new Fault(403, "DIRECTORY_DENIED");
          const csrf = r.headers["x-csrf-token"];
          if (
            typeof csrf !== "string" ||
            !/^[a-f0-9]{64}$/.test(csrf) ||
            !timingSafeEqual(Buffer.from(user.csrfToken), Buffer.from(csrf))
          )
            throw new Fault(403, "REFRESH_SESSION_AND_RETRY");
          const b = r.body,
            name = b.name.trim(),
            code = b.code?.toUpperCase();
          if (
            !name ||
            /\p{Cc}/u.test(name) ||
            (bank && [name, code ?? ""].some((s) => s.replace(/\D/g, "").length > 4))
          )
            throw new Fault(400, "DIRECTORY_NAME");
          const c = await pool.connect();
          let broken = false;
          try {
            await c.query("BEGIN");
            await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,5))", [user.workspaceId]);
            const p = (await c.query(readSql(false, false, "l.sid"), [createHmac("sha256", secret).update(token).digest()])).rows[0];
            if (!p || p.workspace !== user.workspaceId || p.role_name !== "admin")
              throw new Fault(403, "DIRECTORY_DENIED");
            if (
              create &&
              (await c.query(`SELECT 1 FROM ${table} WHERE workspace_id=$1 AND upper(code)=$2`, [p.workspace, code]))
                .rowCount
            )
              throw new Fault(409, "DUPLICATE_CODE");
            const old = create
              ? null
              : (
                  await c.query(
                    `SELECT ${field} name,active FROM ${table} WHERE workspace_id=$1 AND id=$2 AND version=$3 FOR UPDATE`,
                    [p.workspace, b.id, b.version],
                  )
                ).rows[0];
            if (!create && !old) throw new Fault(409, "STALE_DIRECTORY");
            const result = create
              ? await c.query(
                  `INSERT INTO ${table}(workspace_id,code,${field}${bank ? ",last_four" : ""}) VALUES($1,$2,$3${bank ? ",$4" : ""}) RETURNING id,version`,
                  [p.workspace, code, name, ...(bank ? [b.lastFour] : [])],
                )
              : await c.query(
                  `UPDATE ${table} SET ${field}=$3,active=$4,version=version+1 WHERE workspace_id=$1 AND id=$2 AND version=$5 RETURNING id,version`,
                  [p.workspace, b.id, name, b.active, b.version],
                );
            if (!result.rowCount) throw new Fault(409, "STALE_DIRECTORY");
            const item = result.rows[0];
            await c.query(
              "INSERT INTO audit_logs(workspace_id,actor,action,target_type,target_id,metadata,outcome) VALUES($1,$2,$3,$4,$5,$6,'success')",
              [
                p.workspace,
                p.member,
                create ? "directory_created" : "directory_changed",
                table,
                item.id,
                JSON.stringify({ before: old, after: { name, active: b.active ?? true }, version: item.version }),
              ],
            );
            await c.query("COMMIT");
            return item;
          } catch (e) {
            try {
              await c.query("ROLLBACK");
            } catch {
              broken = true;
            }
            if ((e as { code?: string }).code === "23505") throw new Fault(409, "DUPLICATE_CODE");
            throw e;
          } finally {
            c.release(broken);
          }
        },
      });
  }
}
