import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "../generated/client.js";
import { Pool } from "pg";
export type Tx = Prisma.TransactionClient;
export function database(url: URL, max = 5) {
  const pool = new Pool({
    connectionString: url.href,
    max,
    // Long imports occupy a pool slot while status reads open another TLS connection.
    connectionTimeoutMillis: 6000,
    idleTimeoutMillis: 15000,
    query_timeout: 5000,
    allowExitOnIdle: true,
  });
  pool.on("error", () =>
    console.warn('{"event":"idle_database_connection_error"}'),
  );
  const client = new PrismaClient({
    adapter: new PrismaPg(pool, { disposeExternalPool: false }),
    transactionOptions: { maxWait: 2500, timeout: 6000 },
  });
  async function ready() {
    for (let i = 0; i < 2; i++)
      try {
        const r = await pool.query({
          text: `SELECT current_user='orbis_runtime' AND current_setting('server_version_num')::int BETWEEN 180000 AND 189999
 AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)
 AND NOT has_schema_privilege(current_user,'public','CREATE') AND NOT has_database_privilege(current_user,current_database(),'CREATE')
 AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member=pg_roles.oid)
 AND (SELECT count(*)=21 FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND relrowsecurity AND relforcerowsecurity AND relowner<>current_user::regrole)
 AND NOT has_table_privilege(current_user,'public.audit_logs','UPDATE,DELETE,TRUNCATE')
 AND has_column_privilege(current_user,'public.vendors','active','UPDATE')
 AND has_column_privilege(current_user,'public.bank_accounts','version','UPDATE')
 AND NOT has_table_privilege(current_user,'public.vendors','DELETE,TRUNCATE')
 AND NOT has_table_privilege(current_user,'public.bank_accounts','DELETE,TRUNCATE')
 AND has_table_privilege(current_user,'public.audit_logs','INSERT') AS ok FROM pg_roles WHERE rolname=current_user`,
        });
        return r.rows[0]?.ok === true;
      } catch {
        if (!i) await new Promise((r) => setTimeout(r, 60));
      }
    return false;
  }
  return {
    client,
    pool,
    ready,
    async close() {
      try {
        await client.$disconnect();
      } finally {
        await pool.end();
      }
    },
  };
}
export type DB = ReturnType<typeof database>;
export async function context(tx: Tx, w: string, m: string, digest: Buffer) {
  await tx.$queryRaw`SELECT set_config('orbis.workspace',${w},true),set_config('orbis.member',${m},true),set_config('orbis.digest',${digest.toString("hex")},true)`;
}
