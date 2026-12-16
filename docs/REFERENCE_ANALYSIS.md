# ORBIS — Creative & Technical Reference Analysis

**Scope:** Frontend-only creative direction and WebGL architecture research for **ORBIS** (*Finance, in harmony*).  
**Methodology:** Each of the 10 reference experiences is analyzed across composition, 3D geometry, materials, lighting, camera choreography, scroll/cursor interaction, shaders, transitions, typography, navigation, mobile, and performance—explicitly distinguishing **observed behavior** from **verified technical implementation**.

---

## 1. Reference Research Breakdown

### 1.1 Moto Card (`moto-card.com`) — Properly Studio
- **Observed Behavior:** Full-bleed dark editorial canvas (`#0B0C07` obsidian/charcoal) showcasing a physical titanium/matte-black financial card suspended in studio space. Scrolling drives continuous camera re-framing across sparse, high-contrast editorial statements and tactile metallic close-ups. Cursor tilt shifts specular highlights across the brushed metal surface.
- **Verified Technical Implementation:** Three.js WebGL canvas synchronized to DOM scroll via GSAP; PBR metallic roughness + environment map reflections (`matcap`/cube studio lighting); minimal typography with tight display tracking and generous negative space.
- **Takeaway for ORBIS:** Treat financial records as **physical, machined objects** (brushed titanium, satin platinum, chamfered edges) lit by controlled studio softboxes rather than glowing neon wireframe shapes.

### 1.2 Igloo Inc (`igloo.inc`) — Abeto
- **Observed Behavior:** Procedural crystalline ice architectures with internal refraction, chromatic edge dispersion, and atmospheric depth. Transitions feel continuous—moving through translucent surfaces into subsequent spatial chambers.
- **Verified Technical Implementation:** Three.js / WebGL with custom GLSL shaders performing normal-perturbed UV refraction (Screen-Space Refraction / transmission), procedural noise micro-facets, and selective RGB dispersion; aggressive asset stripping and shader pre-compilation; WebGL-delegated scramble typography.
- **Takeaway for ORBIS:** Use **smoked-crystal optical transmission/refraction** (`MeshPhysicalMaterial` transmission + IOR + attenuation on high-tier desktop, sleek smoked-glass fallback on mobile) as the central **Reconciliation Prism** through which financial records pass.

### 1.3 Lusion (`lusion.co`)
- **Observed Behavior:** Tactile, fluid WebGL scenes with seamless section continuity, custom post-processing, and responsive cursor-reactive surfaces.
- **Verified Technical Implementation:** Custom GLSL pipelines bypassing default Three.js stock materials, multi-canvas/unified state synchronization, Lenis + GSAP scroll orchestration, and custom uniform-driven surface interactions.
- **Takeaway for ORBIS:** Never rely on flat Three.js primitives or stock backgrounds; write custom GLSL shaders for the studio chamber, floor reflection pool, and optical alignment beams.

### 1.4 Active Theory (`activetheory.net`)
- **Observed Behavior:** Game-engine-grade dark atmospheric worlds with deliberate spatial depth, razor-sharp UI framing, and smooth reduced-motion fallbacks.
- **Verified Technical Implementation:** Proprietary *Hydra* engine using functional, state-based JavaScript (avoiding GC spikes in render loops), Draco-compressed geometry, `requestIdleCallback` scheduling, and `prefers-reduced-motion` parity.
- **Takeaway for ORBIS:** Zero per-frame allocations inside `useFrame` (pre-allocated `Vector3`, `Object3D`, `Color`, `Quaternion`), Zustand `.getState()` reads outside React's render cycle, and strict `prefers-reduced-motion` support.

### 1.5 Bruno Simon (`bruno-simon.com`)
- **Observed Behavior:** Entirely spatial 3D world with direct real-time physics interaction and crisp low-poly topology.
- **Verified Technical Implementation:** Three.js + Rapier WASM physics engine + Vite + TSL/shader materials in a deterministic game loop.
- **Takeaway for ORBIS:** Spatial feedback should feel **physically grounded**—records have weight, bevels, and a real architectural floor plane beneath them rather than floating aimlessly in empty void.

### 1.6 Apple AirPods Pro (`apple.com/airpods-pro`)
- **Observed Behavior:** Scroll-as-a-temporal-playhead storytelling ("scrollytelling"). Each scroll band isolates one product mechanism with asymmetrical editorial typography and clean negative space—never overlapping text and subject.
- **Verified Technical Implementation:** Normalized scroll progress (`0..1`) mapped to camera focal lengths, explosion/assembly keyframes, and synchronized DOM opacity/translation curves.
- **Takeaway for ORBIS:** Strict **separation of typography and 3D focal zones** (left 6 columns for editorial type on desktop, right 6 columns for the 3D installation; upper/lower split on mobile) and scroll-driven mechanical choreography.

### 1.7 NASA Eyes (`eyes.nasa.gov`)
- **Observed Behavior:** Information-rich 3D spatial visualization where camera transitions smoothly glide from macro system overviews down to individual instrument inspection.
- **Verified Technical Implementation:** Three.js camera mathematics using vector interpolation (`lerp`), quaternion slerp, and real-time coordinate framing.
- **Takeaway for ORBIS:** Use **6 distinct, purposeful camera compositions** across the landing narrative (from wide establishing shot to macro anomaly inspection to elevated horizon clarity) plus subtle architectural coordinate lines on the studio floor.

### 1.8 Shopify Editions (`shopify.com/editions`)
- **Observed Behavior:** Experimental editorial presentation with dimensional transitions, sharp structural grids, and seamless handoffs between expressive storytelling and functional product views.
- **Verified Technical Implementation:** Hybrid DOM + WebGL canvas orchestration where WebGL shaders and perspective transforms bridge narrative sections into structured UI.
- **Takeaway for ORBIS:** Scene 05 (*Financial Clarity*) bridges the dark obsidian 3D world into a crisp **warm-paper** (`#f6f4ef`) workspace preview, culminating in the Scene 06 vault-aperture transition into `/app`.

### 1.9 Lando Norris (`landonorris.com`) — OFF+BRAND
- **Observed Behavior:** High-impact editorial typography paired with a hybrid full-screen WebGL canvas, smooth Lenis scroll physics, and asymmetrical layout rhythm.
- **Verified Technical Implementation:** Hybrid DOM + Three.js canvas synchronization where Lenis scroll progress and velocity feed shader uniforms (`uScrollProgress`, `uVelocity`) while accessible HTML/CSS handles all readable content.
- **Takeaway for ORBIS:** Keep all typography, navigation, and interactive controls in crisp, accessible HTML/CSS layered cleanly over the WebGL studio stage, driven by Lenis + GSAP ScrollTrigger.

### 1.10 Oryzo by Lusion (`oryzo.ai`)
- **Observed Behavior:** Unusually tactile, cinematic dark-to-warm studio lighting with zero color banding, dramatic gobo light shafts, and seamless transitions.
- **Verified Technical Implementation:** Custom GLSL shaders utilizing **blue-noise dithering** (`u_blueNoiseTexture`) to eliminate 8-bit gradient banding, **gobo light textures** casting studio light shafts at minimal GPU cost, and cohesive color grading.
- **Takeaway for ORBIS:** Implement **procedural GLSL dither grain** and **diagonal gobo skylight shafts** in the studio backdrop shader so dark obsidian gradients look like a real architectural photograph.

---

## 2. Techniques Adopted for ORBIS (and Why)

1. **Architectural Studio Chamber & Gobo Light Shader (from Oryzo / Moto Card):** Replaces flat grey/black backgrounds with a deep obsidian chamber (`#050508` → `#171926`), anti-banding dither, and slow diagonal skylight shafts.
2. **Honed-Obsidian Reflective Floor Shader (from Moto Card / NASA Eyes):** Grounds the 3D installation in real space (`y = -2.25`) with a dynamic reflection pool and ultra-subtle architectural coordinate grid (`≤ 0.06` opacity).
3. **Custom Chamfered Extruded Geometry + Procedural Brushed-Metal Textures (from Moto Card):** Replaces generic spheres/torus rings with **24 kinetic ledger ingots** (12 satin platinum invoices, 12 brushed titanium bank settlements) and a **dual-housing Reconciliation Prism**.
4. **Smoked-Crystal Optical Transmission Core (from Igloo Inc):** A faceted physical crystal lens inside the Reconciliation Prism refracts light and houses the optical datum beam.
5. **Strict Asymmetrical Negative Space & Dual Mobile/Desktop Camera Rigs (from Apple AirPods Pro / Lando Norris):** Guarantees zero headline obstruction at `1440px`, `1280px`, `1024px`, `768px`, `390px`, and `320px`.
6. **Zero-Allocation Render Loop & Tiered GPU Budgeting (from Active Theory):** Pre-allocated math objects, `InstancedMesh` batching, selective bloom only on high-tier desktop, and non-WebGL SVG architectural fallback.

---

## 3. Techniques Explicitly Excluded (and Why)

- **No floating spheres, intersecting torus rings, or dense space-dust particle clouds:** They read as generic WebGL templates and fail to communicate financial reconciliation.
- **No Bruno Simon-style 3D driving/physics sandbox:** Playful vehicle physics undermines ORBIS's calm, autonomous, institutional financial identity.
- **No Igloo-style heavy fluid/VDB ice volumes or multi-pass SSR:** Excessive mobile GPU cost for a SaaS financial product.
- **No Active Theory-style multiplayer WebSockets or WebGL-only DOM text:** Hurts accessibility, screen-reader support, and violates the strict frontend-only boundary.
- **No pill-shaped generic SaaS CTA buttons or boxed feature-card grids:** Replaced with sharp architectural frame buttons (`rounded-[2px]`, corner registration ticks, sweep hover) and spatial editorial compositions.

---

## 4. Original ORBIS Visual Identity: *The Monolith Ledger Instrument*

- **Concept:** Financial reconciliation is represented as a **physical optical-mechanical alignment process**.
- **Entities:**
  - **Invoices:** 12 satin-platinum chamfered ingots with micro-engraved registration marks.
  - **Bank Transactions:** 12 dark brushed-titanium ingots.
  - **Reconciliation Engine:** A central dual-housing **Reconciliation Prism** with a smoked-crystal optical lens.
  - **Exceptions:** Physically displaced, tilted, or amber-accented ingots (`#d99b52`) that respond live when the user inspects anomalies in Scene 04.
  - **Clarity:** A calm, stepped architectural horizon of aligned ingots transitioning through the opened prism aperture into ORBIS's warm-paper (`#f6f4ef`) operational workspace.

---

## 5. Translation into Frontend Components

| Architectural Concept | Frontend Implementation |
| --- | --- |
| Studio Chamber + Gobo Skylights + Dither | `studioBackdropVertex` / `studioBackdropFragment` in `src/landing/scene/shaders.ts` |
| Honed-Obsidian Floor + Coordinate Grid | `studioFloorVertex` / `studioFloorFragment` in `src/landing/scene/shaders.ts` |
| Procedural Brushed Metal & Engraved Ingot Maps | `createStudioTextures()` in `src/landing/scene/textures.ts` |
| Reconciliation Prism + 24 Kinetic Ingots | `src/landing/scene/LedgerInstrument.tsx` (`InstancedMesh` + `ExtrudeGeometry`) |
| 6-Scene Desktop & Mobile Camera Choreography | `CameraRig` + `<Environment><Lightformer /></Environment>` in `src/landing/scene/OrbitalCanvas.tsx` |
| Architectural Frame CTAs & Crosshair Reticle | `src/landing/components/ArchitecturalButton.tsx`, `StudioCursor.tsx` |
| 6-Scene Editorial Scroll Storytelling | `src/landing/Landing.tsx` (Lenis + GSAP ScrollTrigger + `useLandingStore`) |
| Cohesive Warm-Paper Workspace | `src/app/components/PageHeader.tsx`, `Sidebar.tsx`, `Reconciliation.tsx` pinned comparison stage, and all 7 `/app/*` screens |

---

## 6. Usability, Accessibility & Performance Architecture

- **Reduced Motion (`prefers-reduced-motion` + in-app Settings toggle):** Disables Lenis smooth-scroll hijacking, GSAP parallax scrubbing, custom cursor, and post-processing; locks 3D camera/instrument to clean static keyframes.
- **WebGL Fallback:** `hasWebGL()` + `WebGLErrorBoundary` render `OrbitalFallback`—an art-directed SVG axonometric ledger composition matching the new Monolith identity.
- **Tiered GPU Budgeting:**
  - `high` (desktop): `dpr={[1, 2]}`, `MeshPhysicalMaterial` transmission crystal, 85 studio light motes, `EffectComposer` with subtle `Bloom` + `Vignette`.
  - `mid` / `low` (laptop/tablet/mobile): `dpr={[1, 1.5]}`, lightweight reflective smoked-glass crystal, 30 motes, zero `EffectComposer` overhead.
- **Contrast & Semantics:** Light workspace maintains WCAG AA (`≥ 4.5:1`) graphite-on-paper contrast; dark landing uses warm alabaster (`#f2efe9`) and silver (`#b9b8be`) over `#050508` with dedicated gradient scrims on mobile.
