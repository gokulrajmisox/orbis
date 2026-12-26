import { createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { allowed, Fault, type Auth } from "../auth/service.js";
import { readSql } from "../auth/read.js";

export const states = ["open", "under_review", "resolved", "reopened", "reviewed"];
export const categories = [
  "amount_mismatch",
  "duplicate_invoice",
  "missing_payment",
  "unmatched_transaction",
  "pending",
  "manual_review",
];
type Action = "note" | "under_review" | "resolved" | "reopened";
type Change = { action: Action; reason: string; version: number; requestKey: string };
export function nextState(state: string, action: Action, reason: string) {
  const length = reason.trim().length;
  if (length < 3 || length > 1000 || (action === "resolved" && (length < 15 || !/\p{L}/u.test(reason))))
    throw new Fault(400, "EXPLANATION_REQUIRED");
  if (action === "note") return state;
  if (action === "under_review" && ["open", "reopened"].includes(state)) return action;
  if (action === "resolved" && state === "under_review") return action;
  if (action === "reopened" && ["resolved", "reviewed"].includes(state)) return action;
  throw new Fault(409, "INVALID_TRANSITION");
}

export function investigationRoutes(api: FastifyInstance, pool: Pool, auth: Auth, secret: string, cookie: string) {
  api.post<{ Params: { id: string }; Body: Change }>(
    "/exceptions/:id/review",
    {
      schema: {
        summary: "Append findings and update investigation",
        security: [{ session: [], csrf: [] }],
        params: { type: "object", required: ["id"], properties: { id: { type: "string", format: "uuid" } } },
        body: {
          type: "object",
          additionalProperties: false,
          required: ["action", "version", "reason", "requestKey"],
          properties: {
            action: { type: "string", enum: ["note", "under_review", "resolved", "reopened"] },
            version: { type: "integer", minimum: 1, maximum: 2147483646 },
            reason: { type: "string", minLength: 3, maxLength: 1000 },
            requestKey: { type: "string", format: "uuid" },
          },
        },
      },
    },
    async (r) => {
      const token = r.cookies[cookie];
      const user = await auth.execute(token, "me");
      if (
        !token ||
        !user ||
        !("permissions" in user) ||
        !user.permissions?.includes("review") ||
        !user.permissions.includes("write")
      )
        throw new Fault(403, "REVIEW_DENIED");
      const csrf = r.headers["x-csrf-token"];
      if (
        typeof csrf !== "string" ||
        !/^[a-f0-9]{64}$/.test(csrf) ||
        !timingSafeEqual(Buffer.from(user.csrfToken), Buffer.from(csrf))
      )
        throw new Fault(403, "REFRESH_SESSION_AND_RETRY");
      const { action, version, requestKey } = r.body,
        reason = r.body.reason.trim();
      const client = await pool.connect();
      let broken = false;
      try {
        await client.query("BEGIN");
        // Session FOR SHARE and exception FOR UPDATE remain held through the audit append.
        const p = (
          await client.query(
            readSql(
              false,
              false,
              `(SELECT row_to_json(x) FROM (
 SELECT e.id,e.state,e.version,e.result_id FROM exceptions e WHERE e.workspace_id=l.workspace AND e.id=$2 FOR UPDATE) x) issue`,
            ),
            [createHmac("sha256", secret).update(token).digest(), r.params.id],
          )
        ).rows[0];
        if (!p) throw new Fault(401, "UNAUTHENTICATED");
        if (!allowed(p.role_name, "review") || !allowed(p.role_name, "write")) throw new Fault(403, "REVIEW_DENIED");
        if (!p.issue) throw new Fault(404, "EXCEPTION_NOT_FOUND");
        if (p.issue.version !== version) throw new Fault(409, "STALE_INVESTIGATION");
        const before = p.issue.state,
          after = nextState(before, action, reason);
        const saved = await client.query(
          `
 WITH changed AS (
 UPDATE exceptions SET state=$4,version=version+1,updated_at=clock_timestamp()
 WHERE workspace_id=$1 AND id=$2 AND version=$3 RETURNING id,workspace_id,version,state,result_id
 ), note AS (
 INSERT INTO exception_notes(workspace_id,exception_id,author,author_name,body,request_key)
 SELECT workspace_id,id,$5,$6,$7,$8 FROM changed
 ), review AS (
 INSERT INTO exception_reviews(workspace_id,exception_id,actor,before_state,after_state,version,request_key)
 SELECT workspace_id,id,$5,$9,state,version,$8 FROM changed WHERE state<>$9
 )
 INSERT INTO audit_logs(workspace_id,actor,action,target_type,target_id,request_key,metadata,outcome)
 SELECT workspace_id,$5,'investigation_'||$10::text,'exception',id,$8,
 jsonb_build_object('before',$9::text,'after',state,'reason',$7::text,'resultId',result_id,'version',version),'success' FROM changed`,
          [p.workspace, p.issue.id, version, after, p.member, p.display_name, reason, requestKey, before, action],
        );
        if (saved.rowCount !== 1) throw new Fault(409, "STALE_INVESTIGATION");
        await client.query("COMMIT");
        return { state: after, version: version + 1 };
      } catch (e) {
        try {
          await client.query("ROLLBACK");
        } catch {
          broken = true;
        }
        if ((e as { code?: string }).code === "23505") throw new Fault(409, "STALE_INVESTIGATION");
        throw e;
      } finally {
        client.release(broken);
      }
    },
  );
}
