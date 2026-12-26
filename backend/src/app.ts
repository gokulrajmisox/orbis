import Fastify, { type FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import { importRoutes } from "./modules/imports/routes.js";
import { reconciliationRoutes } from "./modules/reconciliation/routes.js";
import { financialRoutes } from "./modules/financial/routes.js";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import limit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import { docs } from "./plugins/docs.js";
import { randomUUID } from "node:crypto";
import type { Config } from "./config/env.js";
import {
  Fault,
  type Auth,
  type Login,
  type Patch,
} from "./modules/auth/service.js";
const str = { type: "string" },
  bool = { type: "boolean" },
  uuid = { ...str, format: "uuid" };
function object(
  properties: Record<string, unknown>,
  required = Object.keys(properties),
) {
  return { type: "object", additionalProperties: false, properties, required };
}
const choices = { type: "array", items: object({ id: uuid, name: str }) };
const fields = {
  version: { type: "integer", minimum: 1, maximum: 2147483646 },
  motion: { ...str, enum: ["system", "full", "reduced"] },
  dateFormat: { ...str, enum: ["MMM D, YYYY", "YYYY-MM-DD", "DD/MM/YYYY"] },
  collapsed: bool,
  high: bool,
  completion: bool,
};
const prefs = object({ ...fields, digest: bool });
const error = object({
  error: object({ code: str, message: str, requestId: str }),
});
const errors = Object.fromEntries(
  [400, 401, 403, 404, 409, 413, 415, 429, 500, 503].map((k) => [k, error]),
);
export function redactLog() {
  return {
    paths: [
      "req.headers",
      "headers",
      "body",
      "password",
      "token",
      "secret",
      "url",
      "cookie",
      "connectionString",
      "*.password",
      "*.token",
      "*.csrfToken",
    ],
    remove: true,
  };
}
export function createApp(
  cfg: Config,
  auth: Auth,
  db: {
    ready: () => Promise<boolean>;
    close: () => Promise<void>;
    pool?: import("pg").Pool;
  },
) {
  const app = Fastify({
    logger: { level: cfg.level, redact: redactLog() },
    logController: new Fastify.LogController({ disableRequestLogging: true }),
    trustProxy: cfg.mode === 'production' ? '127.0.0.1' : false,
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    bodyLimit: 8192,
    requestTimeout: 10000,
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
  });
  const name = cfg.secure ? "__Host-orbis" : "orbis";
  const attrs = {
    httpOnly: true,
    secure: cfg.secure,
    path: "/",
    sameSite: "lax" as const,
  };
  app.register(cookie);
  app.register(cors, {
    origin: cfg.origin,
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "X-CSRF-Token"],
  });
  app.register(helmet, {
    contentSecurityPolicy: cfg.mode === "production" ? undefined : false,
  });
  app.register(limit, { max: 120, timeWindow: 60000 });
  app.register(swagger, {
    openapi: {
      openapi: "3.0.3",
      info: { title: "ORBIS foundation", version: "1.0.0" },
      components: {
        securitySchemes: {
          session: { type: "apiKey", in: "cookie", name },
          csrf: { type: "apiKey", in: "header", name: "X-CSRF-Token" },
        },
      },
    },
  });
  if (cfg.mode !== "production")
    app.register(async (instance) => docs(instance));
  app.addHook("onClose", async () => db.close());
  app.addHook("onRequest", async (req, res) => {
    res.header("x-request-id", req.id).header("cache-control", "no-store");
    const docsOrigin =
      cfg.mode === "development" &&
      req.headers.origin === "http://localhost:" + cfg.port;
    if (
      ["POST", "PATCH", "DELETE"].includes(req.method) &&
      req.headers.origin !== cfg.origin &&
      !docsOrigin
    )
      throw new Fault(403, "ORIGIN_DENIED");
  });
  app.addHook("onResponse", async (req, res) => {
    req.log.info({
      event: "response",
      method: req.method,
      route: req.routeOptions.url,
      status: res.statusCode,
      durationMs: Math.round(res.elapsedTime),
    });
  });
  app.setNotFoundHandler(async () => {
    throw new Fault(404, "NOT_FOUND");
  });
  app.setErrorHandler((err: any, req, res) => {
    const status =
      err instanceof Fault
        ? err.status
        : err.validation
          ? 400
          : [400, 413, 415, 429].includes(err.statusCode)
            ? err.statusCode
            : [
                  "P1001",
                  "P1002",
                  "P2024",
                  "P2037",
                  "ECONNREFUSED",
                  "ETIMEDOUT",
                ].includes(err.code)
              ? 503
              : 500;
    const code =
      err instanceof Fault
        ? err.code
        : status === 429
          ? "RATE_LIMITED"
          : status === 503
            ? "UNAVAILABLE"
            : status === 500
              ? "INTERNAL_ERROR"
              : "INVALID_REQUEST";
    req.log.warn({
      event:
        req.routeOptions.url === "/api/v1/auth/login"
          ? "login_failed"
          : "request_failed",
      route: req.routeOptions.url,
      status,
      code,
    });
    res.code(status).send({
      error: { code, message: code.replaceAll("_", " "), requestId: req.id },
    });
  });
  app.register(async (api) => {
    if (db.pool)
      api.register(importRoutes(db.pool, auth, cfg.secret, name), {
        prefix: "/api/v1/imports",
      });
    if (db.pool)
      api.register(reconciliationRoutes(db.pool, auth, cfg.secret, name), {
        prefix: "/api/v1/reconciliation",
      });
    if (db.pool)
      api.register(financialRoutes(db.pool, auth, cfg.secret, name), {
        prefix: "/api/v1",
      });
    for (const path of ["health", "ready"]) {
      api.get(
        "/" + path,
        {
          schema: {
            summary:
              path === "health"
                ? "Process liveness"
                : "Runtime database readiness",
            response: { 200: object({ status: str }), ...errors },
          },
        },
        async () => {
          if (path === "ready") {
            let timer: NodeJS.Timeout | undefined;
            try {
              if (
                !(await Promise.race([
                  db.ready().catch(() => false),
                  new Promise<boolean>((resolve) => {
                    timer = setTimeout(() => resolve(false), 3000);
                  }),
                ]))
              )
                throw new Fault(503, "UNAVAILABLE");
            } finally {
              clearTimeout(timer);
            }
          }
          return { status: "ok" };
        },
      );
    }
    api.post<{ Body: Login }>(
      "/api/v1/auth/login",
      {
        config: { rateLimit: { max: 10, timeWindow: 60000 } },
        schema: {
          summary: "Provisioned account only. Requires allowed Origin.",
          body: {
            ...object(
              {
                email: { ...str, format: "email", maxLength: 254 },
                password: { ...str, minLength: 1, maxLength: 256 },
                workspaceId: uuid,
              },
              ["email", "password"],
            ),
            examples: [
              {
                email: "analyst@example.invalid",
                password: "<local password>",
              },
            ],
          },
          response: { 200: object({ csrfToken: str }), ...errors },
        },
      },
      async (req, res) => {
        const { token, csrfToken } = await auth.login(req.body);
        res.setCookie(name, token, {
          ...attrs,
          maxAge: 28800,
          expires: new Date(Date.now() + 28800000),
        });
        return { csrfToken };
      },
    );
    const run = (
      req: FastifyRequest,
      op: Parameters<Auth["execute"]>[1],
      patch?: Patch,
    ) =>
      auth.execute(
        req.cookies[name],
        op,
        req.headers["x-csrf-token"] as string | undefined,
        patch,
      );
    const schema = (summary: string, response: unknown, write = false) => ({
      summary,
      description:
        "All active members, own session and preferences only." +
        (write ? " Requires allowed Origin and X-CSRF-Token." : ""),
      security: write ? [{ session: [], csrf: [] }] : [{ session: [] }],
      response: { 200: response, ...errors },
    });
    api.get(
      "/api/v1/me",
      {
        schema: schema(
          "Current identity",
          object({
            id: uuid,
            name: str,
            email: str,
            workspaceId: uuid,
            role: str,
            permissions: { type: "array", items: str },
            motion: { ...str, default: "system" },
            csrfToken: str,
            workspaces: choices,
          }),
        ),
      },
      (req) => run(req, "me"),
    );
    api.get(
      "/api/v1/workspaces",
      { schema: schema("Authorized workspaces", object({ items: choices })) },
      (req) => run(req, "workspaces"),
    );
    api.get(
      "/api/v1/me/preferences",
      { schema: schema("Personal preferences", prefs) },
      (req) => run(req, "prefs"),
    );
    api.patch<{ Body: Patch }>(
      "/api/v1/me/preferences",
      {
        schema: {
          ...schema("Versioned update", prefs, true),
          body: {
            ...object(fields, ["version"]),
            minProperties: 2,
            examples: [{ version: 1, motion: "reduced" }],
          },
        },
      },
      (req) => run(req, "patch", req.body),
    );
    api.post(
      "/api/v1/auth/logout",
      {
        schema: {
          ...schema("Revoke current session", {}, true),
          response: { 204: { type: "null" }, ...errors },
        },
      },
      async (req, res) => {
        try {
          await run(req, "logout");
        } catch (e) {
          if (!(e instanceof Fault && e.status === 401)) throw e;
        }
        res.clearCookie(name, attrs).code(204).send();
      },
    );
  });
  return app;
}
