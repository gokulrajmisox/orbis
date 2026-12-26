# ORBIS backend architecture • decision proposal

Baseline 84262ab, feature/backend-integration. Existing Vite SPA uses BrowserRouter, lazy pages, Zustand, Recharts and a synchronous demo index alongside delayed repository promises. Preserve public WebGL, motion and workspace components. Replace financial data paths behind typed adapters.

~~~mermaid
flowchart LR
  Public[Public landing] --> Demo[Isolated fixtures]
  SPA[Workspace routes] --> Client[Typed repository]
  Client -->|Same origin HTTPS| API[Fastify modular monolith]
  API --> Identity[Approved OIDC provider]
  API --> PG[(PostgreSQL)]
  API --> Files[Private originals]
  Worker[Same application job runner] --> PG
  Worker --> Files
  Worker --> Domain[Pure AP rules]
~~~

One repository, separately scoped server package and lockfile, one release artifact. A bounded runner may run alongside HTTP in development or as a second process from the same artifact. PostgreSQL owns durable jobs, leases and transactions. No Redis, broker, microservices or external AI. Same-origin reverse proxy routes /api before SPA fallback. Public page loads without session or financial requests.

## Compatibility evidence and version targets

Local Node v24.19.0, installed and locked TypeScript 7.0.2 (~7.0.2), locked Vite 8.4.4, React 19.3.1, Motion 15.0.3. Node is a local observation, not a repository pin. Official evidence below establishes candidate lines, not a tested lockfile. Recheck advisories, published patches, engines and peer ranges at approval.

|Component|Selection and evidence|Gate|
|---|---|---|
|Node|Latest patched 24.x [LTS](https://nodejs.org/en/about/previous-releases) matches local major|Pin runtime and matching Node typings for API and CI|
|TypeScript|Keep frontend 7.0.2 [releases](https://github.com/microsoft/TypeScript/releases). Try server same version, strict ESM NodeNext|Prisma's [v7 guide](https://www.prisma.io/docs/orm/more/upgrade-guides/upgrading-versions/upgrading-to-prisma-7) recommends 5.9.x. Isolate server compiler on compatible 5.9.x if generator fails, never downgrade SPA silently|
|Fastify|5.x [support policy](https://fastify.dev/docs/latest/Reference/LTS/) targets supported Node LTS. Use maintained patch|Exercise Node 24, plugins, multipart limits and shutdown|
|PostgreSQL|17 latest minor, [supported through 2029](https://www.postgresql.org/support/versioning/), listed by [Prisma v7](https://www.prisma.io/docs/orm/v7/reference/supported-databases)|Test constraints, connection pool, timezone, backups and RLS|
|Prisma|7.x CLI, client and adapter-pg aligned. [Requirements](https://www.prisma.io/docs/orm/reference/system-requirements) include Node ^24 and TS 5.4+|ESM, explicit generated output, prisma.config.ts, pg driver adapter, explicit pool/timeouts, configuration outside source. Generate and compile before acceptance|
|Validation|Fastify [JSON Schema](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/) draft-07 with Ajv and response schemas. Stable dialect, no Zod adapter needed|Disable unsafe coercion, reject extra body keys, business checks in services|
|CSV|csv-parse 7.x candidate. [Maintainer manifest](https://github.com/adaltas/node-csv/blob/master/packages/csv-parse/package.json) identifies 7.0.2, [parser docs](https://csv.js.org/parse/) describe streams|Main branch is not registry proof. Verify published build, ESM exports, backpressure and record limits|
|XLSX|[ExcelJS releases](https://github.com/exceljs/exceljs/releases) show 4.4.0, older release signal. Deferred, maintenance risk|Review current advisory and dependency status, Node 24 import interop and resource tests before adoption|
|OpenAPI|[3.0.3](https://spec.openapis.org/oas/v3.0.3.html) compatibility target. [@fastify/swagger 9](https://github.com/fastify/fastify-swagger) and [swagger-ui 5](https://github.com/fastify/fastify-swagger-ui) list Fastify 5|Register before routes, validate schema translation, restrict docs|
|Vitest|4.1.x patched candidate with [Vite 8 support](https://vitest.dev/blog/vitest-4-1.html). Local versions exceed [guide floors](https://vitest.dev/guide/)|Independent server config, bigint fixtures and real PostgreSQL integration|
|Playwright|Patched 1.x @playwright/test, [supported Node 24 line](https://playwright.dev/docs/intro)|Pin matching browser builds and supported OS image, install only in implementation CI|

No third-party LTS guarantee inferred from a release listing. No dependency installation or runtime compatibility test in Phase 3.

## Proposed tree and dependency boundaries

~~~text
server/
  package.json, tsconfig.json, prisma.config.ts
  prisma/{schema.prisma,migrations/}
  src/
    app.ts, config/, http/, jobs/
    db/{client,transaction,workspace-context}
    modules/<capability>/
      routes.ts, schemas.ts, service.ts
      domain/, ports.ts, repository.ts
    shared/{money,dates,errors}
  tests/{unit,integration,contract,fixtures,benchmarks}
e2e/{workspace,visual}
~~~

Composition root injects repositories, clock, storage and identity adapters. Routes → schema validation → authorization → application service → pure domain functions and repository ports. Infrastructure implements ports with Prisma and scoped SQL. No ORM, network, clock or UI dependency in domain. Services own transaction boundaries. Other modules call published service interfaces, never write another module's tables directly. Reports use read-only projections. Jobs recheck actor permissions before publication.

|Module|Ownership and dependencies|
|---|---|
|Authentication|OIDC exchange, sessions, revocation via users and memberships|
|Authorization|Permission matrix and scoped principal from active membership|
|Workspaces|Memberships, selection and isolation|
|Users|Provisioned identity and profile|
|Vendors|Stable vendor codes and descriptors|
|File ingestion|Private objects, parse jobs, previews, errors, confirmed writes through ledger services|
|Invoices|Immutable AP rows, items and status projection|
|Bank accounts|Masked account directory and import scope|
|Transactions|Statement lines, account and direction checks|
|Reconciliation|Run lifecycle, input indexes, classification and coordinated publication|
|Payment allocations|Exact-paise conservation and settlement constraints|
|Exceptions|Evidence-derived cases and queue projections|
|Reviews and notes|Versioned transitions and authored revisions|
|Notifications|Recipient events referencing published runs and cases|
|Reports|One metric definition for dashboard, charts, history and authorized exports|
|Audit history|Append-only action receipts in caller transaction|
|Settings|Immutable rule versions and per-member preferences|

See [API](API_CONTRACT.md), [schema](DATABASE_SCHEMA.md) and [engine](RECONCILIATION_ENGINE.md) for boundaries.
