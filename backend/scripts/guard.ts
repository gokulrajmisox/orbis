import { Client } from "pg";
import { required, connection } from "../src/config/env.js";
export async function verified(test: boolean) {
  const e = process.env;
  if (
    e.NODE_TLS_REJECT_UNAUTHORIZED === "0" ||
    e.NODE_ENV !== "development" ||
    required(e, "NEON_PROJECT") !== "orbis-development"
  )
    throw Error("Development only");
  const val = (k: string) => required(e, (test ? "TEST_" : "") + k);
  const direct = connection(val("DIRECT_URL"), false),
    pooled = connection(val("DATABASE_URL"), true);
  const host = val("NEON_HOST"),
    branch = val("NEON_BRANCH"),
    db = val("NEON_DATABASE"),
    role = val("MIGRATION_ROLE");
  if (
    branch !== (test ? "orbis-disposable-test" : "orbis-development") ||
    role === "orbis_runtime" ||
    direct.hostname !== host ||
    pooled.hostname !== host.replace(".", "-pooler.") ||
    direct.pathname !== "/" + db ||
    pooled.pathname !== direct.pathname ||
    direct.username !== role ||
    (test && host === required(e, "NEON_HOST")) ||
    val("CONFIRM_TARGET") !== [host, branch, db, role].join("/")
  )
    throw Error("Unapproved target");
  const c = new Client({
    connectionString: direct.href,
    connectionTimeoutMillis: 30000,
    statement_timeout: 15000,
  });
  try {
    await c.connect();
    const {
      rows: [r],
    } =
      await c.query(`SELECT current_user AS actor,current_database() AS db,current_setting('server_version_num')::int AS version,
 EXISTS(SELECT FROM pg_roles WHERE rolname='orbis_runtime' AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls OR rolreplication)
 AND NOT EXISTS(SELECT FROM pg_auth_members WHERE member=pg_roles.oid)
 AND NOT has_schema_privilege('orbis_runtime','public','CREATE') AND NOT has_database_privilege('orbis_runtime',current_database(),'CREATE')) AS restricted`);
    if (
      r.actor !== role ||
      r.db !== db ||
      Math.floor(r.version / 10000) !== 18 ||
      !r.restricted
    )
      throw Error("Role or identity mismatch");
    const tables = await c.query(
      "SELECT tablename FROM pg_tables WHERE schemaname='public'",
    );
    if (
      tables.rowCount &&
      !tables.rows.some((x) => x.tablename === "_prisma_migrations")
    )
      throw Error("Nonempty database");
    if (tables.rowCount) {
      const history = await c.query(
        "SELECT migration_name,finished_at FROM _prisma_migrations",
      );
      if (history.rowCount && tables.rowCount !== 22)
        throw Error("Unexpected table inventory");
      if (
        history.rows.some(
          (x) =>
            ![
              "202612230001_foundation",
              "202612240001_csv_staging",
              "202612240002_reconciliation_runtime",
              "202612240003_reconciliation_read_columns",
              "202612250001_financial_read_indexes",
              "202612260001_ledger_scope_plan",
              "202612260002_exception_workflow",
              "202612270001_directory",
            ].includes(
              x.migration_name,
            ) || !x.finished_at,
        ) ||
        (!history.rowCount && tables.rowCount > 1)
      )
        throw Error("Unrecognized migration history");
    }
    return { c, direct, pooled };
  } catch (e) {
    await c.end().catch(() => {});
    throw e;
  }
}
