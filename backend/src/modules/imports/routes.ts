import multipart from "@fastify/multipart";
import { channel } from "node:diagnostics_channel";
const timing = channel("orbis.csv");
// Retry only failure to obtain a connection. Never replay an ambiguous commit.
async function withConnectionRetry<T>(operation: () => Promise<T>) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (err) {
      if (
        !(err instanceof Error) ||
        ![
          "Connection terminated due to connection timeout",
          "timeout exceeded when trying to connect",
        ].includes(err.message)
      )
        throw err;
      if (attempt) throw new Fault(503, "DATABASE_BUSY_RETRY");
      if (timing.hasSubscribers) timing.publish({ name: "connectionRetry" });
    }
  }
}
function measured(name: string, start: number) {
  if (timing.hasSubscribers)
    timing.publish({ name, ms: performance.now() - start });
}
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Pool, PoolClient } from "pg";
import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { Fault, allowed, type Auth } from "../auth/service.js";
import { readSql } from "../auth/read.js";
import {
  checkMeta,
  decode,
  filename,
  MAX_BYTES,
  parser,
  validate,
  type Meta,
  type Vendor,
} from "./csv.js";

const columns =
  "id,kind,filename,status,rows,errors,created_at,confirmed_at,account_id,coverage_from::text,coverage_to::text,complete,parser,encode(digest,'hex') as checksum";
const directory =
  "(SELECT coalesce(json_agg(v),'[]') FROM (SELECT id,code,name,version FROM vendors WHERE workspace_id=l.workspace AND active) v) vendors";
const accounts =
  "(SELECT coalesce(json_agg(a),'[]') FROM (SELECT id,code,label,last_four FROM bank_accounts WHERE workspace_id=l.workspace AND active ORDER BY code) a) accounts";
const details =
  "(SELECT row_to_json(d) FROM (SELECT " +
  columns +
  ",preview FROM imports WHERE workspace_id=l.workspace AND id=$2) d) item";
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest();
const missing = () => new Fault(404, "IMPORT_NOT_FOUND");
const stale = () => new Fault(409, "PREVIEW_CHANGED_RELOAD");
const page = (r: FastifyRequest) => {
  const p = Number((r.query as { page?: string }).page ?? 1);
  if (!Number.isInteger(p) || p < 1 || p > 100000)
    throw new Fault(400, "INVALID_PAGE");
  return (p - 1) * 50;
};
const idOf = (r: FastifyRequest) => {
  const id = (r.params as { id: string }).id;
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) throw missing();
  return id;
};
type Receipt = {
  id: string;
  errors: number;
  kind: Meta["kind"];
  filename: string;
  checksum: string;
  parser: string;
  status: string;
  complete: boolean;
  account_id?: string;
  coverage_from?: string;
  coverage_to?: string;
  preview: ReturnType<typeof validate>["preview"] & { version: string };
};
type Access = {
  workspace: string;
  member: string;
  role_name: string;
  recent: boolean;
  vendors: Vendor[];
  accounts: { id: string; code: string }[];
  source: Buffer;
  item: Receipt;
  items: Pick<Receipt, "id" | "status">[];
  issues: unknown[];
};
async function audit(c: PoolClient, p: Access, id: string, action: string) {
  await c.query(
    "INSERT INTO audit_logs(workspace_id,actor,action,target_type,target_id,metadata,outcome) VALUES ($1,$2,$3,'import',$4,'{}','success')",
    [p.workspace, p.member, action, id],
  );
}
async function publish(
  c: PoolClient,
  p: Access,
  id: string,
  meta: Meta,
  records: ReturnType<typeof validate>["records"],
) {
  const w = p.workspace;
  const data = JSON.stringify(records);
  if (meta.kind === "statement") {
    const conflicts = await c.query(
      "SELECT 1 FROM imports WHERE workspace_id=$1 AND account_id=$2 AND status='confirmed' AND coverage_from<=$4::date AND coverage_to>=$3::date LIMIT 1",
      [w, meta.account, meta.from, meta.to],
    );
    if (conflicts.rowCount)
      throw new Fault(409, "OVERLAPPING_STATEMENT_PERIOD");
    const dup = await c.query(
      "SELECT 1 FROM transactions t JOIN imports i ON t.import_id=i.id WHERE t.workspace_id=$1 AND i.account_id=$2 AND upper(regexp_replace(t.reference,'[[:space:]]+',' ','g')) IN (SELECT upper(regexp_replace(x.reference,'[[:space:]]+',' ','g')) FROM jsonb_to_recordset($3) x(reference text)) LIMIT 1",
      [w, meta.account, data],
    );
    if (dup.rowCount) throw new Fault(409, "BANK_REFERENCE_ALREADY_IMPORTED");
  } else {
    const dup = await c.query(
      "SELECT 1 FROM invoices i JOIN jsonb_to_recordset($2) x(vendor_id uuid,normalized_number text) USING(vendor_id,normalized_number) WHERE i.workspace_id=$1 LIMIT 1",
      [w, data],
    );
    if (dup.rowCount)
      throw new Fault(409, "INVOICE_ALREADY_IMPORTED_REVIEW_SOURCE");
  }
  const fields =
    meta.kind === "statement"
      ? "reference text,posted date,direction text,description text,invoice_reference text,counterparty text"
      : "number text,normalized_number text,issue_date date,due_date date,po_number text,terms text,category text,disputed boolean";
  const spec = "row_no int,vendor_id uuid,amount bigint," + fields;
  const cols = spec
    .split(",")
    .map((s) => s.split(" ")[0])
    .join(",");
  const table = meta.kind === "statement" ? "transactions" : "invoices";
  const start = performance.now();
  for (let i = 0; i < records.length; i += 1000) {
    if (performance.now() - start > 45000)
      throw new Fault(503, "IMPORT_TIMEOUT");
    const inserted = await c.query(
      "INSERT INTO " +
        table +
        " (workspace_id,import_id," +
        cols +
        ") SELECT $1,$2," +
        cols +
        " FROM jsonb_to_recordset($3) x(" +
        spec +
        ")",
      [w, id, JSON.stringify(records.slice(i, i + 1000))],
    );
    if (inserted.rowCount !== Math.min(1000, records.length - i)) throw Error();
  }
  measured("batchInsert", start);
}

export function importRoutes(
  pool: Pool,
  auth: Auth,
  secret: string,
  cookie: string,
) {
  return async function routes(api: FastifyInstance) {
    await api.register(multipart, {
      limits: { files: 1, fields: 0, parts: 2, fileSize: MAX_BYTES + 1 },
      preservePath: true,
    });
    const token = (r: FastifyRequest) => r.cookies[cookie];
    function digest(r: FastifyRequest) {
      const t = token(r);
      if (!t || !/^\w{64}$/.test(t)) throw new Fault(401, "UNAUTHENTICATED");
      return createHmac("sha256", secret).update(t).digest();
    }
    // Only callers below supply SQL fragments. Inputs are bound separately.
    async function read(
      r: FastifyRequest,
      projection: string,
      args: unknown[] = [],
    ) {
      const key = digest(r);
      for (const refresh of [false, true]) {
        const sql = readSql(
          false,
          refresh,
          projection.replace(
            /\$(\d+)/g,
            (_, n) => "$" + (Number(n) + Number(refresh)),
          ),
        );
        const p = (
          await withConnectionRetry(() =>
            pool.query<Access>(
              sql,
              refresh ? [key, ["admin", "analyst"], ...args] : [key, ...args],
            ),
          )
        ).rows[0];
        if (!p) throw new Fault(401, "UNAUTHENTICATED");
        if (!allowed(p.role_name, "write"))
          throw new Fault(403, "IMPORT_PERMISSION_REQUIRED");
        if (p.recent) return p;
      }
      throw new Fault(503, "RETRY_SESSION");
    }
    // Authentication and CSRF before reading a multipart stream. Verify again
    // inside the transaction so a revoked session cannot publish staged data.
    api.addHook("preHandler", async (r) => {
      if (r.method === "GET" || r.method === "HEAD") return;
      const p = await withConnectionRetry(() => auth.execute(token(r), "me"));
      if (
        !p ||
        !("permissions" in p) ||
        !p.csrfToken ||
        !p.permissions?.includes("write")
      )
        throw new Fault(403, "IMPORT_PERMISSION_REQUIRED");
      const csrf = r.headers["x-csrf-token"];
      if (
        typeof csrf !== "string" ||
        !/^[a-f0-9]{64}$/.test(csrf) ||
        !timingSafeEqual(Buffer.from(p.csrfToken), Buffer.from(csrf))
      )
        throw new Fault(403, "REFRESH_SESSION_AND_RETRY");
    });
    async function write<T>(
      r: FastifyRequest,
      p: Access,
      fn: (c: PoolClient) => Promise<T>,
    ) {
      const key = digest(r);
      const c = await withConnectionRetry(() => pool.connect());
      let broken = false;
      try {
        await c.query("BEGIN");
        await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,5))", [
          p.workspace,
        ]);
        const actor = (
          await c.query(readSql(false, false, "true AS writer"), [key])
        ).rows[0];
        if (
          !actor ||
          actor.workspace !== p.workspace ||
          actor.member !== p.member
        )
          throw new Fault(401, "UNAUTHENTICATED");
        if (!allowed(actor.role_name, "write"))
          throw new Fault(403, "IMPORT_PERMISSION_REQUIRED");
        const result = await fn(c);
        await c.query("COMMIT");
        return result;
      } catch (e) {
        try {
          await c.query("ROLLBACK");
        } catch {
          broken = true;
        }
        throw e;
      } finally {
        c.release(broken);
      }
    }
    // Single-process MVP. The durable row remains ready until the atomic commit.
    // After a crash it is safe to retry from history. Never cache a preview.
    const jobs = new Map<string, Promise<void>>();
    const failures = new Map<string, string>();
    api.addHook("onClose", async () => {
      await Promise.allSettled(jobs.values());
    });
    function progress(item: Pick<Receipt, "id" | "status">) {
      if (item.status !== "ready") return item;
      if (jobs.has(item.id)) return { ...item, status: "processing" };
      return { ...item, processingError: failures.get(item.id) };
    }
    api.get("/", async (r) => {
      const p = await read(
        r,
        accounts +
          ", (SELECT coalesce(json_agg(h),'[]') FROM (SELECT " +
          "id,filename,kind,status,rows,parser,created_at" +
          " FROM imports WHERE workspace_id=l.workspace AND status<>'expired' ORDER BY created_at DESC,id LIMIT 51 OFFSET $2) h) items",
        [page(r)],
      );
      return {
        items: p.items.slice(0, 50).map(progress),
        more: p.items.length > 50,
        accounts: p.accounts,
      };
    });
    for (const path of ["/:id", "/:id/preview", "/:id/errors"]) {
      api.get(path, async (r) => {
        const p = await read(
          r,
          details +
            ", (SELECT coalesce(json_agg(e),'[]') FROM (SELECT row_no AS row,field,code,message FROM import_errors WHERE workspace_id=l.workspace AND import_id=$2 ORDER BY row_no,field,id LIMIT 50 OFFSET $3) e) issues",
          [idOf(r), page(r)],
        );
        if (!p.item || p.item.status === "expired") throw missing();
        return path.endsWith("errors")
          ? { issues: p.issues, total: p.item.errors }
          : { ...progress(p.item), issues: p.issues };
      });
    }
    let active = 0;
    async function processImport(
      r: FastifyRequest,
      action: "upload" | "mapping" | "confirm" | "discard",
    ) {
      if (active >= 3) throw new Fault(503, "IMPORT_BUSY_RETRY");
      active++;
      let background = false;
      try {
        const upload = action === "upload",
          id = upload ? randomUUID() : idOf(r);
        const body = (r.body ?? {}) as {
          version?: string;
          mapping?: Record<string, number>;
          complete?: boolean;
          acceptDuplicates?: boolean;
        };
        const p = await read(
          r,
          upload
            ? directory + "," + accounts
            : details +
                "," +
                directory +
                "," +
                accounts +
                ",(SELECT source_csv FROM imports WHERE id=$2 AND workspace_id=l.workspace) source",
          upload ? [] : [id],
        );
        const old = p.item;
        if (!upload) {
          if (!old || old.status === "expired") throw missing();
          if (
            old.parser !== parser ||
            !body.version ||
            body.version !== old.preview?.version
          )
            throw stale();
          if (jobs.has(id)) {
            if (action === "confirm") return progress(old);
            throw new Fault(409, "IMPORT_IN_PROGRESS");
          }
          if (old.status === "confirmed") {
            if (
              action === "confirm" &&
              old.kind === "statement" &&
              old.complete !== body.complete
            )
              throw new Fault(409, "COVERAGE_ATTESTATION_CONFLICT");
            if (action === "confirm") return old;
            throw new Fault(409, "CONFIRMED_IMPORT_IS_IMMUTABLE");
          }
        }
        const meta: Meta = upload
          ? (r.query as Meta)
          : {
              kind: old.kind,
              account: old.account_id,
              from: old.coverage_from,
              to: old.coverage_to,
            };
        checkMeta(meta);
        const account = p.accounts.find((a) => a.id === meta.account);
        if (meta.kind === "statement" && !account)
          throw new Fault(400, "INVALID_WORKSPACE_ACCOUNT");
        let bytes = p.source,
          name = old?.filename;
        if (upload) {
          if (!r.isMultipart()) throw new Fault(415, "USE_MULTIPART_CSV");
          let files = 0;
          const start = performance.now();
          for await (const part of r.parts()) {
            if (
              part.type !== "file" ||
              part.fieldname !== "file" ||
              ++files !== 1
            )
              throw new Fault(400, "ONE_CSV_REQUIRED");
            name = filename(part.filename);
            if (
              ![
                "text/csv",
                "application/csv",
                "application/vnd.ms-excel",
                "text/plain",
                "application/octet-stream",
              ].includes(part.mimetype)
            )
              throw new Fault(415, "CSV_ONLY");
            bytes = await part.toBuffer();
            if (part.file.truncated || bytes.length > MAX_BYTES)
              throw new Fault(413, "MAXIMUM_10_MIB");
          }
          if (!files) throw new Fault(400, "ONE_CSV_REQUIRED");
          measured("multipartRead", start);
        }
        if (!bytes || (!upload && hash(bytes).toString("hex") !== old.checksum))
          throw new Fault(409, "SOURCE_MISMATCH");
        if (action === "mapping" && !body.mapping)
          throw new Fault(400, "MAPPING_REQUIRED");
        const digestBytes = hash(bytes);
        const result =
          action === "discard"
            ? null
            : validate(
                decode(bytes),
                meta,
                p.vendors,
                account?.code ?? "",
                upload
                  ? undefined
                  : action === "mapping"
                    ? body.mapping
                    : old.preview.mapping,
              );
        if (action === "confirm") {
          if (
            !result ||
            result.total ||
            old.status !== "ready" ||
            result.preview.signature !== old.preview.signature
          )
            throw new Fault(409, "REVALIDATE_MAPPING");
          if (result.preview.warningCount && body.acceptDuplicates !== true)
            throw new Fault(409, "REVIEW_DUPLICATE_INVOICES");
          if (meta.kind === "statement" && typeof body.complete !== "boolean")
            throw new Fault(400, "DECLARE_STATEMENT_COVERAGE");
        }
        const commit = () =>
          write(r, p, async (c) => {
            const w = p.workspace;
            const existing = (
              await c.query(
                "SELECT " +
                  columns +
                  ",preview FROM imports WHERE workspace_id=$1 AND digest=$2 FOR UPDATE",
                [w, digestBytes],
              )
            ).rows[0];
            if (upload && existing && existing.status !== "expired") {
              if (
                existing.kind !== meta.kind ||
                existing.account_id !== (meta.account ?? null) ||
                existing.coverage_from !== (meta.from ?? null) ||
                existing.coverage_to !== (meta.to ?? null)
              )
                throw new Fault(409, "FILE_METADATA_CONFLICT");
              const issues = existing.errors
                ? (
                    await c.query(
                      "SELECT row_no AS row,field,code,message FROM import_errors WHERE import_id=$1 ORDER BY row_no,field,id LIMIT 50",
                      [existing.id],
                    )
                  ).rows
                : [];
              return { ...progress(existing), issues, duplicate: true };
            }
            if (
              !upload &&
              (!existing ||
                existing.id !== id ||
                existing.preview?.version !== body.version)
            )
              throw stale();
            if (existing?.status === "confirmed") {
              if (
                action === "confirm" &&
                existing.kind === "statement" &&
                existing.complete !== body.complete
              )
                throw new Fault(409, "COVERAGE_ATTESTATION_CONFLICT");
              if (action === "confirm") return existing;
              throw new Fault(409, "CONFIRMED_IMPORT_IS_IMMUTABLE");
            }
            const target = existing?.id ?? id;
            if (action === "confirm") {
              // Directory changes share the workspace lock. Reject stale previews before publication.
              const ids = new Set(result!.records.map(row => row.vendor_id).filter(Boolean));
              const selected = p.vendors.filter(v=>ids.has(v.id));
              const check = await c.query(
                "SELECT (SELECT count(*) FROM vendors v JOIN jsonb_to_recordset($2) x(id uuid,version int) USING(id,version) WHERE v.workspace_id=$1 AND v.active)::int n, ($3::uuid IS NULL OR EXISTS(SELECT FROM bank_accounts WHERE workspace_id=$1 AND id=$3 AND active)) valid",
                [w,JSON.stringify(selected),meta.account??null]);
              if(check.rows[0].n!==ids.size || !check.rows[0].valid) throw stale();
              await publish(c, p, id, meta, result!.records);
              const receipt = await c.query(
                "UPDATE imports SET status='confirmed',confirmed_at=now(),confirmed_by=$2,source_csv=NULL,complete=$3 WHERE id=$1 AND status='ready' RETURNING " +
                  columns +
                  ",preview",
                [
                  id,
                  p.member,
                  meta.kind === "statement" && body.complete === true,
                ],
              );
              if (!receipt.rowCount) throw stale();
              await audit(c, p, id, "import_confirmed");
              return receipt.rows[0];
            }
            if (existing)
              await c.query("DELETE FROM import_errors WHERE import_id=$1", [
                target,
              ]);
            if (!result) {
              await c.query(
                "UPDATE imports SET status='expired',source_csv=NULL,preview=NULL,object_key=NULL WHERE id=$1",
                [id],
              );
              await audit(c, p, id, "import_discarded");
              return { id, status: "expired" };
            }
            const preview = { ...result.preview, version: randomUUID() };
            const values = [
              target,
              w,
              meta.kind,
              p.member,
              meta.account ?? null,
              meta.from ?? null,
              meta.to ?? null,
              name,
              "db/" + target,
              digestBytes,
              bytes.length,
              parser,
              result.total ? "rejected" : "ready",
              preview,
              result.rows,
              result.total,
              bytes,
            ];
            const saved = await c.query(
              "INSERT INTO imports(id,workspace_id,kind,actor,account_id,coverage_from,coverage_to,filename,object_key,digest,bytes,parser,status,preview,rows,errors,source_csv) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) ON CONFLICT (workspace_id,kind,digest) DO UPDATE SET actor=CASE WHEN imports.status='expired' THEN excluded.actor ELSE imports.actor END,account_id=excluded.account_id,coverage_from=excluded.coverage_from,coverage_to=excluded.coverage_to,object_key=excluded.object_key,filename=excluded.filename,parser=excluded.parser,status=excluded.status,preview=excluded.preview,rows=excluded.rows,errors=excluded.errors,source_csv=excluded.source_csv RETURNING " +
                columns +
                ",preview",
              values,
            );
            if (result.errors.length)
              await c.query(
                "INSERT INTO import_errors(workspace_id,import_id,row_no,field,code,message) SELECT $1,$2,x.row,x.field,x.code,x.message FROM jsonb_to_recordset($3) x(row int,field text,code text,message text)",
                [w, target, JSON.stringify(result.errors)],
              );
            await audit(
              c,
              p,
              target,
              upload ? "import_staged" : "import_remapped",
            );
            return { ...saved.rows[0], issues: result.errors.slice(0, 50) };
          });
        failures.delete(id);
        if (action === "confirm" && result && result.rows > 1000) {
          background = true;
          const job = commit()
            .then(
              () => {},
              (err) => {
                if (failures.size >= 100)
                  failures.delete(failures.keys().next().value!);
                failures.set(
                  id,
                  err instanceof Fault ? err.code : "SAVE_FAILED_RETRY",
                );
                r.log.error({ event: "import_commit_failed", requestId: r.id });
              },
            )
            .finally(() => {
              jobs.delete(id);
              active--;
            });
          jobs.set(id, job);
          return progress(old);
        }
        return await commit();
      } finally {
        if (!background) active--;
      }
    }
    api.post(
      "/",
      {
        bodyLimit: MAX_BYTES + 65536,
        config: { rateLimit: { max: 15, timeWindow: 60000 } },
      },
      (r) => processImport(r, "upload"),
    );
    api.patch("/:id/mapping", (r) => processImport(r, "mapping"));
    api.post("/:id/confirm", async (r, res) => {
      const result = await processImport(r, "confirm");
      if (result.status === "processing") res.code(202);
      return result;
    });
    api.delete("/:id", (r) => processImport(r, "discard"));
  };
}
