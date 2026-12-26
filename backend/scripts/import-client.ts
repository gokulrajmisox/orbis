import { verified } from "./guard.js";
import { config, required } from "../src/config/env.js";
import { database } from "../src/plugins/database.js";
import { service } from "../src/modules/auth/service.js";
import { createApp } from "../src/app.js";

export async function harness(nodeEnv: "test" = "test") {
  const target = await verified(true);
  target.c.on("error", () => console.error("Disposable admin connection lost"));
  const cfg = config({ ...process.env, NODE_ENV: nodeEnv, LOG_LEVEL: "silent" });
  const db = database(target.pooled);
  const app = createApp(cfg, await service(db, cfg.secret), db);
  app.addHook("onError", async (_req, _reply, e) => {
    const code = (e as { code?: string }).code;
    if (!(e instanceof Error) || code === "UNAUTHENTICATED") return;
    console.error(
      "HTTP diagnostic",
      e.name,
      code && /^[A-Z0-9_]+$/.test(code) ? code : "unknown",
      e.message === "Query read timeout" ? "timeout" : "",
      code === "42601" ? e.message.replace(/\b[0-9a-f-]{20,}\b/gi, "[redacted]").replace(/\b\d+\b/g, "[n]").slice(0, 120) : "",
      /^(?:syntax error at or near "[^"]+"|column [a-z_][a-z0-9_.]* does not exist|permission denied for (?:table|column) [a-z_][a-z0-9_.]*)$/i.test(e.message) ? e.message : "",
      "frame",
      e.stack?.match(/(?:routes|csv|app)\.ts:\d+/)?.[0],
    );
  });
  const base = await app.listen({ host: "127.0.0.1", port: 0 });
  const origin = cfg.origin;
  const password = required(process.env, "SEED_PASSWORD");
  async function login(n = 1, workspaceId?: string) {
    const res = await fetch(base + "/api/v1/auth/login", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({
        email: "fixture" + n + "@example.invalid",
        password,
        workspaceId: workspaceId ?? `00000000-0000-4000-8000-00000000000${n}`,
      }),
    });
    if (!res.ok) throw Error("Fixture login failed");
    const cookie = res.headers.get("set-cookie")!.split(";")[0]!;
    const csrf = (await res.json()).csrfToken;
    async function call(
      path: string,
      method = "GET",
      body?: unknown,
      anti = csrf,
    ) {
      const form = body instanceof FormData;
      const response = await fetch(base + "/api/v1/" + path, {
        method,
        headers: {
          origin,
          cookie,
          "x-csrf-token": anti,
          ...(form || !body ? {} : { "content-type": "application/json" }),
        },
        body: form ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(60000),
      });
      const data = response.status === 204 ? null : await response.json();
      return { status: response.status, data, serverTiming: response.headers.get("server-timing") };
    }
    return { call, cookie, csrf };
  }
  return {
    app,
    db,
    base,
    login,
    admin: target.c,
    secret: cfg.secret,
    async close() {
      await app.close();
      await target.c.end();
    },
  };
}
export function form(csv: string, name = "fixture.csv") {
  const form = new FormData();
  form.append("file", new Blob([csv], { type: "text/csv" }), name);
  return form;
}
export function invoices(n: number, prefix: string) {
  return (
    "Invoice No,Supplier,Invoice date,Due date,Total,Currency\n" +
    Array.from(
      { length: n },
      (_, i) =>
        prefix +
        "-" +
        i +
        ",Synthetic vendor,2026-01-01,2026-02-01,1250.50,INR",
    ).join("\n")
  );
}
