# ORBIS

**Autonomous Financial Operations — _Finance, in harmony._**

ORBIS is a frontend-only digital finance experience and interactive reconciliation workspace. It pairs an editorial, scroll-choreographed 3D landing experience with a tactile, light-mode financial operations dashboard built on deterministic local mock data.

> **Scope Notice:** This repository is strictly a **frontend-only** implementation. All invoices, bank transactions, reconciliation matches, and exception explanations are simulated locally in-browser in Indian Rupees (`₹ INR`) with no backend, API, database, or authentication.

---

## Highlights

- **Immersive 3D Studio Experience (`/`)**
  - Built with **React Three Fiber**, **Three.js**, **GSAP + ScrollTrigger**, and **Lenis**.
  - Pure `#050505` obsidian studio environment with procedural PBR materials (brushed platinum payment card, antique gold pirate coin with obverse/reverse relief, and archival ivory invoice sheets), soft `<ContactShadows>`, and demand-driven rendering (`frameloop="demand"`).
  - Scroll-choreographed 6-scene narrative (`CORE → FRICTION → CONNECTION → INTELLIGENCE → CLARITY → WORKSPACE`) with interactive anomaly inspection and an on-demand gooey canvas reveal in the final section.
  - Dedicated mobile composition and automatic static fallback when WebGL is unavailable or `prefers-reduced-motion` is enabled.

- **Financial Operations Workspace (`/app`)**
  - Tactile warm-ivory diagonal certificate paper background paired with a 3-tier Liquid Glass surface system.
  - **7 Complete Screens:**
    1. **Overview** — Key financial metrics, 14-week reconciliation activity chart, recent activity ledger, and exception summary.
    2. **Reconciliation** — Drag-and-drop invoice & bank statement upload simulation, file previews, filtering, sorting, pagination, and side-by-side record comparison.
    3. **Invoices** — Searchable, sortable invoice ledger with a detailed preview drawer.
    4. **Transactions** — Bank statement lines with debit/credit indicators, matching references, and inspection drawer.
    5. **Exceptions** — Duplicate invoices, missing payments, amount mismatches, and unmatched transactions with static example explanations and local review state.
    6. **Reports** — Reconciliation summary, match rate, exception breakdown, and frontend CSV export.
    7. **Settings** — Workspace preferences including reduced-motion override.

---

## Tech Stack

- **Framework:** React 19, TypeScript 7, Vite 8
- **Styling:** Tailwind CSS v4, `tw-animate-css`
- **3D & Motion:** Three.js, `@react-three/fiber`, `@react-three/drei`, GSAP, Lenis, Motion
- **UI & Charts:** Recharts, Lucide Icons, Zustand

---

## Getting Started

```bash
# Install dependencies
npm install

# Start the development server
npm run dev

# Type-check and build for production
npm run build

# Run linter
npm run lint
```

---

## Project Structure

```text
src/
├── app/                # Workspace shell, navigation, shared components, and 7 screens
├── components/         # Brand wordmark & reusable UI primitives (Liquid Glass, MagneticCursor, ParticleAnimation)
├── data/               # Deterministic local mock dataset & analytics helpers
├── landing/            # Editorial 6-scene landing page & Three.js studio scene
│   └── scene/          # Procedural PBR textures, shaders, GSAP timeline, and R3F canvas
├── lib/                # Formatting, CSV export, device capability, and hooks
├── services/           # Local repository & mock reconciliation queries
└── state/              # Zustand preferences & exception review state
```
