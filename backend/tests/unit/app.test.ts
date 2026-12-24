import { it, expect, vi, afterEach } from "vitest";
import { randomBytes } from "node:crypto";
import { createApp, redactLog } from "../../src/app.js";
import { config, connection } from "../../src/config/env.js";
import { parseRupees, moneyJSON } from "../../src/shared/money.js";
import {
  Fault,
  allowed,
  roles,
  service,
  type Auth,
} from "../../src/modules/auth/service.js";
import { database } from "../../src/plugins/database.js";
import { Writable } from "node:stream";
import pino from "pino";
const secret = randomBytes(32).toString("hex");
const cfg = config({
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  SESSION_SECRET: secret,
  TEST_DATABASE_URL:
    "postgresql://orbis_runtime:synthetic@ep-fixture-pooler.test.neon.tech/test?sslmode=verify-full",
});
const headers = { origin: cfg.origin };
const apps: ReturnType<typeof createApp>[] = [];
function fixture(ready = async () => true) {
  const auth: Auth = {
    login: async () => ({ token: secret, csrfToken: "example" }),
    execute: async () => {
      throw new Fault(401, "UNAUTHENTICATED");
    },
  };
  const close = vi.fn(async () => {});
  const app = createApp(cfg, auth, { ready, close });
  apps.push(app);
  return { app, auth, close };
}
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close();
});
it("rejects missing configuration", () =>
  expect(() => config({})).toThrow("SESSION_SECRET"));
it("enforces full TLS and role", () => {
  for (const url of [
    cfg.url.href.replace("verify-full", "require"),
    cfg.url.href.replace("orbis_runtime", "admin"),
    cfg.url.href + "&ssl=false",
  ])
    expect(() => connection(url, true)).toThrow();
});
it("rejects public host binding", () =>
  expect(() => config({ HOST: "0.0.0.0" })).toThrow());
it("exact paise and signed bigint JSON", () => {
  expect(parseRupees("0.10") + parseRupees("0.20")).toBe(30n);
  expect(
    JSON.stringify([
      moneyJSON(-9007199254740993n),
      moneyJSON(0n),
      moneyJSON(null),
    ]),
  ).toBe('["-9007199254740993","0",null]');
});
it.each(["", "0", "1.001", "1e2", "-1", "1,000", "NaN"])(
  "invalid rupees %s",
  (s) => expect(() => parseRupees(s)).toThrow(),
);
it("starts and serves health", async () => {
  const r = await fixture().app.inject("/health");
  expect(r.json()).toEqual({ status: "ok" });
  expect(r.headers["x-request-id"]).toBeTruthy();
  expect(r.headers["x-content-type-options"]).toBe("nosniff");
});
it("handles available readiness dependency", async () =>
  expect((await fixture().app.inject("/ready")).statusCode).toBe(200));
it("handles rejected readiness without leaks", async () => {
  const r = await fixture(async () => {
    throw Error(secret);
  }).app.inject("/ready");
  expect(r.statusCode).toBe(503);
  expect(r.body).not.toContain(secret);
});
it("fails closed on real unreachable loopback port", async () => {
  const db = database(new URL("postgresql://127.0.0.1:1/invalid"));
  try {
    expect(await db.ready()).toBe(false);
  } finally {
    await db.close();
  }
});
it("no session rejected by service without query", async () => {
  const db = database(new URL("postgresql://127.0.0.1:1/invalid"));
  try {
    await expect(
      (await service(db, secret)).execute(undefined, "me"),
    ).rejects.toMatchObject({ status: 401 });
  } finally {
    await db.close();
  }
});
it("protects me", async () =>
  expect((await fixture().app.inject("/api/v1/me")).statusCode).toBe(401));
it("no fake financial routes", async () =>
  expect((await fixture().app.inject("/api/v1/invoices")).statusCode).toBe(
    404,
  ));
it("sanitizes unexpected errors", async () => {
  const { app, auth } = fixture();
  auth.execute = async () => {
    throw Error(secret);
  };
  const r = await app.inject("/api/v1/me");
  expect(r.statusCode).toBe(500);
  expect(r.body).not.toContain(secret);
});
const payload = { email: "user@example.invalid", password: "synthetic" };
const login = {
  method: "POST" as const,
  url: "/api/v1/auth/login",
  headers,
  payload,
};
it("rejects wrong origins", async () =>
  expect(
    (
      await fixture().app.inject({
        ...login,
        headers: { origin: "https://wrong.invalid" },
      })
    ).statusCode,
  ).toBe(403));
it("rejects role injection", async () =>
  expect(
    (
      await fixture().app.inject({
        ...login,
        payload: { ...payload, role: "admin" },
      })
    ).statusCode,
  ).toBe(400));
it("cookie flags and no token body", async () => {
  const r = await fixture().app.inject(login);
  expect(r.headers["set-cookie"]).toMatch(/HttpOnly.*SameSite=Lax/i);
  expect(r.body).not.toContain(secret);
});
it("login throttling", async () => {
  const { app } = fixture();
  for (let i = 0; i < 10; i++) await app.inject(login);
  expect((await app.inject(login)).statusCode).toBe(429);
});
it("Swagger covers eight operations", async () => {
  const { app } = fixture();
  const r = await app.inject("/docs/json");
  expect(r.statusCode).toBe(200);
  expect(
    Object.values(r.json().paths).flatMap((x) => Object.keys(x as object)),
  ).toHaveLength(8);
  expect((await app.inject("/docs/")).statusCode).toBe(200);
  expect((await app.inject("/docs/swagger-ui-bundle.js")).statusCode).toBe(200);
});
it("roles are least privilege", () => {
  expect(allowed("viewer", "write")).toBe(false);
  expect(allowed("reviewer", "review")).toBe(true);
  expect(allowed("unknown", "read")).toBe(false);
  expect(roles.viewer).toEqual(["read"]);
  expect(roles.analyst).not.toContain("admin");
});
it("structured log redaction", () => {
  let log = "";
  const dest = new Writable({
    write(chunk, _, cb) {
      log += chunk;
      cb();
    },
  });
  pino({ redact: redactLog() }, dest).info({
    body: { password: secret },
    token: secret,
    req: { headers: { cookie: secret } },
    url: secret,
  });
  expect(log).not.toContain(secret);
});
it("shutdown releases database", async () => {
  const { app, close } = fixture();
  await app.ready();
  await app.close();
  expect(close).toHaveBeenCalledOnce();
});
