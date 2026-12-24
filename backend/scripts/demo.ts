import { verified } from "./guard.js";
async function main() {
  const { c } = await verified(true);
  try {
    const result = await c.query(
      "SELECT FROM _prisma_migrations WHERE migration_name='202612240001_csv_staging' AND finished_at IS NOT NULL",
    );
    if (result.rowCount !== 1) throw Error();
  } finally {
    await c.end();
  }
  process.env.NODE_ENV = "test";
  await import("../src/server.js");
}
main().catch(() => {
  console.error(
    "Disposable workspace unavailable. Check verified test target and migration status.",
  );
  process.exitCode = 1;
});
