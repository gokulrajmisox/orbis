# ORBIS backend

Independent ESM package for Node 24. Run from D:\orbis\backend in PowerShell. For the client, open ORBIS, enter the workspace and choose **Import CSV**. Use the provisioned work account. For development, verify the private environment and run `npm.cmd run status` before `npm.cmd run dev`. Follow the [root startup guide](../README.md) for the frontend. Do not upload client documents to the synthetic test environment.

~~~powershell
npm.cmd ci
# Fresh checkout only. Refuses to overwrite an existing .env.
node scripts/local-env.mjs
npm.cmd run generate
npm.cmd run build
npm.cmd test
npm.cmd run bench
~~~

This workspace already has a private generated .env. Keep it local and restrict its ACL. Provide Neon values following [database setup](../docs/DATABASE_SETUP.md). No credentials in chat, Git, Vite or CLI arguments.

~~~powershell
# Developer verification with the approved disposable test target
npm.cmd run test:db
# Build the frontend in the repository root before running Chrome
npm.cmd --prefix .. run build
npm.cmd run test:frontend
npm.cmd run test:browser
npm.cmd run bench:financial-reads -- --workflow
npm.cmd run bench:imports
node_modules/.bin/tsx.cmd scripts/import-reads.ts
npm.cmd run demo
~~~

Run the demo separately from tests. In another terminal from the repository root run `npm.cmd run dev -- --port 5173 --strictPort` and open http://localhost:5173. The Vite proxy routes /api to loopback port 8000. The demo command verifies the separate disposable target and migration before starting the restricted runtime. Browser tests use installed Chrome, the built app, a private loopback proxy on 5196 and real synthetic logins. Tests and benchmarks leave synthetic ledger and audit evidence. Run the test suite first to provision the synthetic directory and fixtures. Never run these against client or production data.

The approved development database has eight migrations through 202612270001_directory. Use only the guarded development migration command `npm.cmd run migrate` for reviewed and authorized changes after checking pinned identity and roles. See [final acceptance](../docs/FINAL_ACCEPTANCE_REPORT.md) and the [deployment guide](../docs/DEPLOYMENT_GUIDE.md). Deployment will require HTTPS, a same-origin reverse proxy with bounded multipart requests, a provisioned directory and accounts, private database credentials and an approved retention policy. See [CSV rules](../docs/FILE_INGESTION.md), [API](../docs/API_CONTRACT.md) and [verification](../docs/PHASE_5_REPORT.md).

For source development use npm.cmd run dev. Server entry point enforces runtime readiness before binding loopback. Health, readiness and [interactive docs](http://localhost:8000/docs) require a running service. Production does not register docs. Read [authentication guide](../docs/AUTHENTICATION_GUIDE.md) and [verification report](../docs/PHASE_4_REPORT.md).

src/app.ts builds Fastify using injected services. src/server.ts owns bind and shutdown. src/plugins/database.ts shares a bounded pg pool with Prisma. src/modules/auth/service.ts owns credential, session, workspace and preference transactions. src/modules/imports handles CSV intake, validation and publication. src/shared/money.ts handles exact paise. Review prisma/schema.prisma together with all migration SQL. Generate clients locally. Never edit generated files.

Exact versions are pinned in package.json and package-lock.json. Development Swagger uses a fixed asset allowlist with no remote validator. Prisma CLI transitive pins require regression checks on upgrades. Generated client, dist, node_modules, secrets and local logs are ignored. Re-run generation after schema edits. Do not use reset or db push.
