import gsap from 'gsap'

export interface SceneRigState {
  // Right Hero Platinum Card
  cardX: number
  cardY: number
  cardZ: number
  cardRotX: number
  cardRotY: number
  cardRotZ: number
  cardScale: number

  // Left Gold Pirate Coin (rotates on left, sweeps cross-screen in CONNECTION, macro close-up in INTELLIGENCE)
  leftCoinX: number
  leftCoinY: number
  leftCoinZ: number
  leftCoinRotX: number
  leftCoinRotY: number
  leftCoinRotZ: number
  leftCoinScale: number

  // Right Gold Pirate Coin (executes one deliberate horizontal-axis flip in FRICTION)
  rightCoinX: number
  rightCoinY: number
  rightCoinZ: number
  rightCoinRotX: number
  rightCoinRotY: number
  rightCoinRotZ: number
  rightCoinScale: number

  // Left Folded Paper Invoice Sheet
  leftInvX: number
  leftInvY: number
  leftInvZ: number
  leftInvRotX: number
  leftInvRotY: number
  leftInvRotZ: number

  // Right Curved Paper Invoice Sheet
  rightInvX: number
  rightInvY: number
  rightInvZ: number
  rightInvRotX: number
  rightInvRotY: number
  rightInvRotZ: number

  // Left Foreground Metallic Ledger Bar
  barX: number
  barY: number
  barZ: number
  barRotY: number
  barRotZ: number

  // Full-Width Camera
  camX: number
  camY: number
  camZ: number
  lookX: number
  lookY: number
  lookZ: number

  // Dual Warm Gold Studio Spotlights
  rightGoldIntensity: number
  leftGoldIntensity: number
}

export function createSceneRigState(isMobile = false): SceneRigState {
  const m = isMobile ? 0.65 : 1.0
  return {
    cardX: isMobile ? 0.08 : 1.48,
    cardY: isMobile ? 0.06 : 0.06,
    cardZ: isMobile ? 0.48 : 0.52,
    cardRotX: -0.05,
    cardRotY: -0.18,
    cardRotZ: 0.12,
    cardScale: isMobile ? 0.72 : 0.90,

    // Upper-center-right safe zone on desktop (well clear of ORBIS logo & left headline)
    leftCoinX: isMobile ? -0.92 : 0.16,
    leftCoinY: isMobile ? 0.62 : 0.98,
    leftCoinZ: 0.18,
    leftCoinRotX: -0.10,
    leftCoinRotY: 0.34,
    leftCoinRotZ: 0.08,
    leftCoinScale: m,

    // Positioned lower-right
    rightCoinX: isMobile ? 0.96 : 2.38,
    rightCoinY: isMobile ? -0.62 : -0.95,
    rightCoinZ: 0.88,
    rightCoinRotX: -0.16,
    rightCoinRotY: -0.36,
    rightCoinRotZ: -0.08,
    rightCoinScale: m * 1.02,

    // Left Folded Invoice tucked behind upper-center-right (zero left-text overlap)
    leftInvX: isMobile ? -0.52 : 0.85,
    leftInvY: isMobile ? -0.65 : 0.92,
    leftInvZ: isMobile ? -0.75 : -1.12,
    leftInvRotX: 0.12,
    leftInvRotY: 0.22,
    leftInvRotZ: 0.08,

    // Right Curved Invoice cleanly behind Platinum Card (>= 1.1u Z separation)
    rightInvX: isMobile ? 0.38 : 2.08,
    rightInvY: -0.34,
    rightInvZ: -0.58,
    rightInvRotX: 0.06,
    rightInvRotY: -0.20,
    rightInvRotZ: -0.16,

    // Grounded Metallic Ledger Bar
    barX: isMobile ? -1.15 : 0.25,
    barY: isMobile ? -1.05 : -1.28,
    barZ: -0.35,
    barRotY: 0.28,
    barRotZ: -0.06,

    camX: 0,
    camY: 0.14,
    camZ: isMobile ? 5.6 : 6.4,
    lookX: 0,
    lookY: -0.04,
    lookZ: 0,

    rightGoldIntensity: 2.6,
    leftGoldIntensity: 2.4,
  }
}

/**
 * Full-width 3-zone GSAP master timeline (duration = 1.0) scrubbed by scroll progress.
 * CORE (0.00-0.16) -> FRICTION (0.16-0.34) -> CONNECTION (0.34-0.52) ->
 * INTELLIGENCE (0.52-0.72) -> CLARITY (0.72-0.88) -> WORKSPACE (0.88-1.00)
 */
export function buildMasterTimeline(rig: SceneRigState, isMobile = false): gsap.core.Timeline {
  const m = isMobile ? 0.65 : 1.0
  const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } })

  // ── 1. CORE -> FRICTION (0.16 -> 0.34) ────────────────────────────────────
  // Left Folded Invoice & Ledger Bar enter; Left Coin rotates;
  // Right Platinum Card rotates slowly; Right Gold Coin executes ONE deliberate flip.
  tl.to(
    rig,
    {
      camX: isMobile ? 0 : -0.20,
      camY: 0.12,
      camZ: isMobile ? 5.4 : 6.05,
      lookX: isMobile ? 0 : 0.10,
      lookY: -0.04,
      leftInvX: isMobile ? -0.48 : 0.34,
      leftInvY: isMobile ? -0.35 : 0.66,
      leftInvZ: isMobile ? -0.58 : -0.28,
      leftInvRotY: 0.16,
      leftInvRotZ: 0.05,
      leftCoinX: isMobile ? -0.88 : 0.12,
      leftCoinY: isMobile ? 0.56 : -0.44,
      leftCoinZ: 0.48,
      leftCoinRotY: 0.96,
      barX: isMobile ? -0.95 : -0.25,
      barY: -1.16,
      barRotY: 0.14,
      cardX: isMobile ? 0.08 : 1.44,
      cardY: 0.08,
      cardZ: 0.56,
      cardRotY: 0.14,
      cardRotZ: 0.06,
      rightInvX: isMobile ? 0.42 : 2.12,
      rightInvY: -0.56,
      rightInvZ: -0.64,
      rightCoinRotX: Math.PI,
      rightCoinRotY: 0,
      rightCoinRotZ: 0,
      rightGoldIntensity: 3.6,
      duration: 0.18,
    },
    0.16,
  )
  // Parabolic lift on Right Gold Coin during flip
  tl.to(rig, { rightCoinY: isMobile ? -0.42 : -0.62, duration: 0.09, ease: 'power2.out' }, 0.16)
  tl.to(rig, { rightCoinY: isMobile ? -0.62 : -0.95, duration: 0.09, ease: 'power2.in' }, 0.25)

  // ── 2. CONNECTION (0.34 -> 0.52) ──────────────────────────────────────────
  // Scene 03: Left Gold Coin centers with negative space; invoices & card stay strictly separated.
  tl.to(
    rig,
    {
      camX: 0,
      camY: 0.10,
      camZ: isMobile ? 5.25 : 5.85,
      lookX: isMobile ? 0 : 0.15,
      lookY: -0.02,
      leftCoinX: isMobile ? 0.0 : 0.48,
      leftCoinY: 0.36,
      leftCoinZ: 1.10,
      leftCoinRotX: 0.02,
      leftCoinRotY: 0.10,
      leftCoinRotZ: 0,
      leftCoinScale: m * 1.12,
      leftGoldIntensity: 3.8,
      leftInvX: isMobile ? -0.46 : 0.55,
      leftInvY: isMobile ? -0.42 : -0.78,
      leftInvZ: isMobile ? -0.62 : -0.45,
      rightInvX: isMobile ? 0.44 : 1.98,
      rightInvY: -0.45,
      rightInvZ: -0.68,
      rightInvRotZ: -0.08,
      cardX: isMobile ? 0.10 : 1.70,
      cardY: 0.14,
      cardZ: 0.48,
      cardScale: isMobile ? 0.72 : 0.88,
      cardRotY: -0.18,
      cardRotZ: 0.06,
      rightCoinX: isMobile ? 0.94 : 2.28,
      rightCoinY: isMobile ? -0.68 : -1.02,
      rightCoinZ: 0.92,
      barX: isMobile ? -0.75 : 0.45,
      barY: -1.24,
      duration: 0.18,
    },
    0.34,
  )

  // ── 3. INTELLIGENCE (0.52 -> 0.72) ────────────────────────────────────────
  // Camera glides into macro close-up on the Hero Gold Coin at x = +0.48 (0 on mobile),
  // revealing sculpted antique gold skull relief while keeping the left panel 100% clear.
  tl.to(
    rig,
    {
      camX: isMobile ? 0 : 0.15,
      camY: isMobile ? 0.30 : 0.24,
      camZ: isMobile ? 2.75 : 3.10,
      lookX: isMobile ? 0 : 0.48,
      lookY: 0.30,
      lookZ: 1.10,
      leftCoinRotY: -0.10,
      rightGoldIntensity: 2.8,
      duration: 0.20,
      ease: 'power2.inOut',
    },
    0.52,
  )

  // ── 4. CLARITY (0.72 -> 0.88) ─────────────────────────────────────────────
  // Camera pulls back to a balanced wide full-width horizontal overview.
  tl.to(
    rig,
    {
      camX: 0,
      camY: 0.32,
      camZ: isMobile ? 5.9 : 6.75,
      lookX: 0,
      lookY: -0.04,
      lookZ: 0,
      leftCoinX: isMobile ? -0.92 : -2.25,
      leftCoinY: -0.32,
      leftCoinZ: 0.45,
      leftCoinScale: m,
      leftInvX: isMobile ? -0.52 : -1.78,
      leftInvY: 0.52,
      leftInvZ: -0.65,
      cardX: isMobile ? 0.10 : 1.82,
      cardY: 0.10,
      cardZ: 0.45,
      cardScale: isMobile ? 0.72 : 0.90,
      cardRotY: -0.12,
      cardRotZ: 0.10,
      rightInvX: isMobile ? 0.42 : 2.25,
      rightInvY: -0.45,
      rightInvZ: -0.68,
      rightCoinX: isMobile ? 0.96 : 2.46,
      rightCoinY: -0.88,
      rightCoinZ: 0.85,
      leftGoldIntensity: 2.6,
      duration: 0.16,
    },
    0.72,
  )

  // ── 5. WORKSPACE (0.88 -> 1.00) ───────────────────────────────────────────
  // Objects part cleanly toward left & right edges, leaving center open for the workspace portal.
  tl.to(
    rig,
    {
      leftCoinX: isMobile ? -1.4 : -3.25,
      leftInvX: isMobile ? -1.4 : -2.85,
      barX: isMobile ? -1.8 : -3.85,
      cardX: isMobile ? 1.4 : 2.95,
      rightCoinX: isMobile ? 1.4 : 3.55,
      rightInvX: isMobile ? 1.4 : 3.25,
      camZ: isMobile ? 6.2 : 7.10,
      duration: 0.12,
    },
    0.88,
  )

  return tl
}
