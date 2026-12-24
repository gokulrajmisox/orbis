import { config } from "./config/env.js";
import { database } from "./plugins/database.js";
import { service } from "./modules/auth/service.js";
import { createApp } from "./app.js";
async function start() {
  const cfg = config();
  const db = database(cfg.url);
  try {
    if (!(await db.ready()))
      throw Error("Database readiness or role check failed");
    const app = createApp(cfg, await service(db, cfg.secret), db);
    await app.listen({ host: cfg.host, port: cfg.port });
    let stopping = false;
    function stop() {
      if (stopping) return;
      stopping = true;
      void app.close().catch(() => {
        process.exitCode = 1;
      });
    }
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  } catch {
    await db.close();
    throw Error(
      "Backend startup failed: check database identity, migrations and runtime permissions",
    );
  }
}
start().catch((e) => {
  console.error(
    /^(Missing |Invalid |SESSION_SECRET|Backend startup failed)/.test(e.message)
      ? e.message
      : "Startup failed",
  );
  process.exitCode = 1;
});
