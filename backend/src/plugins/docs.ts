import type { FastifyInstance } from "fastify";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
// Explicit routes only. Never resolve a user-supplied filename.
export function docs(app: FastifyInstance) {
  const resolve = createRequire(import.meta.url).resolve;
  const hidden = { schema: { hide: true } };
  app.get("/docs/json", hidden, async () => app.swagger());
  app.get("/docs", hidden, async (_, res) => res.redirect("/docs/"));
  app.get("/docs/", hidden, async (_, res) =>
    res
      .header(
        "Content-Security-Policy",
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'",
      )
      .type("text/html")
      .send(
        '<!doctype html><title>ORBIS API</title><link rel="stylesheet" href="/docs/swagger-ui.css"><div id="swagger-ui"></div><script src="/docs/swagger-ui-bundle.js"></script><script src="/docs/init.js"></script>',
      ),
  );
  app.get("/docs/init.js", hidden, async (_, res) =>
    res
      .type("application/javascript")
      .send(
        "SwaggerUIBundle({url:'/docs/json',dom_id:'#swagger-ui',validatorUrl:null,persistAuthorization:false})",
      ),
  );
  for (const file of ["swagger-ui.css", "swagger-ui-bundle.js"]) {
    const asset = resolve("swagger-ui-dist/" + file);
    app.get("/docs/" + file, hidden, async (_, res) =>
      res
        .type(file.endsWith("css") ? "text/css" : "application/javascript")
        .send(await readFile(asset)),
    );
  }
}
