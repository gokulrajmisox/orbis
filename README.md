# ORBIS

**Autonomous Financial Operations — _Finance, in harmony._**

Flowgrid uses ORBIS to compare supplier invoices with imported bank statements. It helps finance teams find duplicate invoices, unexplained bank entries and payment differences without combining unrelated financial totals. The browser workspace keeps the original records and the evidence behind every decision.

[Client guide](docs/CLIENT_USER_GUIDE.md) · [Acceptance report](docs/FINAL_ACCEPTANCE_REPORT.md) · [Deployment guide](docs/DEPLOYMENT_GUIDE.md)

![Financial overview using synthetic data](docs/performance/final/overview-live.png)

---

## Highlights

- **Immersive 3D Studio Experience (`/`)**
  - Built with **React Three Fiber**, **Three.js**, **GSAP + ScrollTrigger**, and **Lenis**.
  - Pure `#050505` obsidian studio environment with procedural PBR materials (brushed platinum payment card, antique gold pirate coin with obverse/reverse relief, and archival ivory invoice sheets), soft `<ContactShadows>`, and demand-driven rendering (`frameloop="demand"`).
  - Scroll-choreographed 6-scene narrative (`CORE → FRICTION → CONNECTION → INTELLIGENCE → CLARITY → WORKSPACE`) with interactive anomaly inspection and an on-demand gooey canvas reveal in the final section.
  - Dedicated mobile composition and automatic static fallback when WebGL is unavailable or `prefers-reduced-motion` is enabled.

- **Financial Operations Workspace (`/app`)**
  - Tactile warm-ivory diagonal certificate paper background paired with a 3-tier Liquid Glass surface system.
  - **Workspace pages**
    1. **Overview** shows persisted metrics and recent activity.
    2. **Reconciliation** imports CSVs and displays matching evidence.
    3. **Invoices** — Searchable, sortable invoice ledger with a detailed preview drawer.
    4. **Transactions** — Bank statement lines with debit/credit indicators, matching references, and inspection drawer.
    5. **Exceptions** supports evidence review, findings, resolution and reopening.
    6. **Reports** summarizes completed runs with CSV download and print.
    7. **Settings** manages vendors, masked bank accounts and personal motion preferences.

---

## Tech Stack

- **Framework:** React 19, TypeScript 7, Vite 8
- **Styling:** Tailwind CSS v4, `tw-animate-css`
- **3D & Motion:** Three.js, `@react-three/fiber`, `@react-three/drei`, GSAP, Lenis, Motion
- **UI & Charts:** Recharts, Lucide Icons, Zustand

---

## Financial workflow and architecture

1. An authorized administrator creates vendor codes and bank account labels in Settings. Operators confirm the active workspace before selecting files.
2. The importer validates UTF-8 CSV files, suggests column mappings and previews errors. A user confirms the invoice batch and declares whether the statement covers every payment in the period.
3. The persistent Fastify process runs reconciliation against immutable inputs. Only verified matching evidence supports an allocation. Ambiguous candidates and discrepancies go to investigation. Users can review the evidence and record decisions without changing the ledger.
4. Reports select one completed run. The CSV and printable summary separate invoice amounts, bank debits, bank credits, allocations and discrepancies. See the [financial definitions](docs/PHASE_7C_REPORT.md).

React and Vite use relative /api/v1 paths through a same-origin proxy. Node 24, Fastify, Prisma and pg use a restricted pool on Neon PostgreSQL 18. The relational model links workspace membership, sessions, vendors, accounts, import receipts, invoices, bank records, runs, results, allocations, investigations and audit events. Money is stored as integer paise and returned as strings. Key updates and evidence publication run in database transactions.

### Security and privacy

Sign-in uses Argon2id and server-managed sessions. Production requires HTTPS with Secure, HttpOnly cookies. State changes require an approved origin and authenticated mutations require CSRF protection. Membership checks, forced row-level security, composite keys and restricted database permissions isolate workspaces. Access to raw drafts and reports must follow the organization's retention rules. Do not put financial documents, secrets or private connection details in Git, logs or frontend variables.

![Investigation history](docs/performance/final/resolution.png)

## Local startup

Use Node 24 and a private backend/.env configured for the approved development database. See [database setup](docs/DATABASE_SETUP.md) and [backend instructions](backend/README.md). Keep credentials out of frontend configuration. From the repository root on a fresh checkout run

~~~powershell
npm.cmd ci
npm.cmd --prefix backend ci
npm.cmd --prefix backend run generate
npm.cmd --prefix backend run status
npm.cmd --prefix backend run dev
~~~

With the API listening on loopback port 8000, run `npm.cmd run dev -- --port 5173 --strictPort` in another terminal at the root. Open http://localhost:5173/app and sign in with a provisioned analyst or admin account. Use **Import CSV** to confirm invoice and statement files, run reconciliation, then open **Exceptions** or **Reports**. Use only synthetic files in development.

## Database migrations and tests

Configure the pinned development and separate disposable test identities using [database setup](docs/DATABASE_SETUP.md). Only a designated operator should apply reviewed changes with `npm.cmd --prefix backend run migrate` after disposable verification. Repeat status and schema drift checks. The guard refuses production targets. The development API requires all eight migrations including the directory policies.

Run the following from the root. Real database tests and browser verification leave synthetic audit and financial evidence. Run them sequentially with Chrome installed.

~~~powershell
npm.cmd run build
npm.cmd run lint
npm.cmd --prefix backend run build
npm.cmd --prefix backend test
npm.cmd --prefix backend run test:db
npm.cmd --prefix backend run test:frontend
npm.cmd --prefix backend run test:browser
npm.cmd --prefix backend run check:deployment
npm.cmd audit
npm.cmd --prefix backend audit
~~~

## Performance and limitations

The latest loopback measurements against remote disposable Neon recorded warm p95 of 334 ms for Overview, 322 ms for Invoices, 307 ms for Transactions, 342 ms for invoice search, 420 ms for Exceptions, 356 ms for report summary and 375 ms for run history. Each route had 24 timed calls. See [profiling details](docs/PHASE_7E_REPORT.md) for cold connections, variability and the earlier search timeout. Production and concurrent-user performance remain unverified.

Imports support INR CSV only. Downloads stop at 2,000 results and require narrower filters for larger reports. Print uses the browser. Provisioning and password recovery require an authorized operator. Recovery of interrupted work may require reopening the run or reviewing a ready draft. The public preloader retains two lint warnings.

## Deployment

Use a persistent backend with a same-host HTTPS proxy, static dist release and secrets supplied at runtime. The [backend Dockerfile](backend/Dockerfile), [proxy configuration](deploy/Caddyfile) and [runtime template](deploy/runtime.env.example) are preparation artifacts. Follow the [deployment guide](docs/DEPLOYMENT_GUIDE.md) for migration approval, readiness, graceful shutdown, monitoring, recovery and rollback. No production deployment is authorized by this repository.

## Attribution

Based on [gokulrajmisox/orbis](https://github.com/gokulrajmisox/orbis). Repository history credits gokulrajmisox and Modi Abhishek. Preserve the original contributor history and applicable rights. No standalone license file was found in this checkout. Confirm redistribution terms before external release.
