import { verified } from "./guard.js";
import { config, required } from "../src/config/env.js";
import { database } from "../src/plugins/database.js";
import { createApp } from "../src/app.js";
import { service } from "../src/modules/auth/service.js";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
async function main() {
  const h = await verified(true);
  try {
    const cfg = config({
      NODE_ENV: "production",
      FRONTEND_ORIGIN: "https://orbis.example.invalid",
      SESSION_SECRET: randomBytes(32).toString("hex"),
      DATABASE_URL: h.pooled.href,
      LOG_LEVEL: "silent",
    });
    assert.throws(
      () => config({ NODE_ENV: "production", FRONTEND_ORIGIN: "http://localhost:5173" }),
      /FRONTEND_ORIGIN/,
    );
    let cookie = "",
      csrf = "";
    for (let round = 1; round <= 2; round++) {
      const db = database(cfg.url);
      const app = createApp(cfg, await service(db, cfg.secret), db);
      try {
        const base = await app.listen({ host: cfg.host, port: 0 });
        for (const path of ["/health", "/ready"]) assert.equal((await fetch(base + path)).status, 200);
        const origin = cfg.origin;
        if (round === 1) {
          const response = await fetch(base + "/api/v1/auth/login", {
            method: "POST",
            headers: { origin, "content-type": "application/json" },
            body: JSON.stringify({
              email: "fixture1@example.invalid",
              password: required(process.env, "SEED_PASSWORD"),
            }),
          });
          assert.equal(response.status, 200);
          const header = response.headers.get("set-cookie") ?? "";
          for (const part of ["__Host-orbis=", "Secure", "HttpOnly", "SameSite=Lax", "Path=/"])
            if (!header.includes(part)) throw Error("cookie attributes");
          cookie = header.split(";")[0]!;
          csrf = (await response.json()).csrfToken;
        } else {
          assert.equal((await fetch(base + "/api/v1/me", { headers: { cookie } })).status, 200);
          assert.equal(
            (
              await fetch(base + "/api/v1/auth/logout", {
                method: "POST",
                headers: { origin, cookie, "x-csrf-token": csrf },
              })
            ).status,
            204,
          );
        }
        console.log("Disposable production-mode loopback", round, "health, ready and session passed");
      } finally {
        await app.close();
      }
    }
  } finally {
    await h.c.end();
  }
}
main().catch((e) => {
  console.error("Dry run failed", e.name, e.code);
  process.exitCode = 1;
});
