import { expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { createApp } from "../../src/app.js";
import { config } from "../../src/config/env.js";
import { service } from "../../src/modules/auth/service.js";
import { database } from "../../src/plugins/database.js";
it("loopback HTTP lifecycle with unavailable database and production docs disabled", async () => {
  const cfg = config({
    NODE_ENV: "production",
    LOG_LEVEL: "silent",
    FRONTEND_ORIGIN: "https://example.invalid",
    SESSION_SECRET: randomBytes(32).toString("hex"),
    DATABASE_URL:
      "postgresql://orbis_runtime:unused@ep-test-pooler.test.neon.tech/test?sslmode=verify-full",
  });
  const db = database(new URL("postgresql://127.0.0.1:1/unused"));
  const app = createApp(cfg, await service(db, cfg.secret), db);
  try {
    const url = await app.listen({ host: "127.0.0.1", port: 0 });
    expect((await fetch(url + "/health")).status).toBe(200);
    expect((await fetch(url + "/ready")).status).toBe(503);
    expect((await fetch(url + "/docs/json")).status).toBe(404);
  } finally {
    await app.close();
  }
  expect(app.server.listening).toBe(false);
});
