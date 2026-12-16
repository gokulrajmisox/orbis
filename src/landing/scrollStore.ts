import { create } from 'zustand'

export type ActiveCaseKey = 'matched' | 'missing_payment' | 'duplicate' | 'amount_mismatch'

export interface LandingState {
  /** Normalized scroll progress 0..1 across the 6-scene narrative. */
  progress: number
  /** Active scene index 0..5. */
  scene: number
  /** Smoothed scroll velocity for subtle kinetic lag. */
  velocity: number
  /** Normalized pointer coordinates -1..1. */
  pointer: { x: number; y: number }
  /** Whether pointer is hovering the central instrument. */
  hovered: boolean
  /** True while transitioning through the prism into /app. */
  entering: boolean
  /** Normalized 0..1 peak during the scroll-triggered hero coin zoom gateway. */
  coinGateway: number
  /** Interactive anomaly case selected in Scene 04 (Intelligence). */
  activeCase: ActiveCaseKey
}

export const useLandingStore = create<LandingState>(() => ({
  progress: 0,
  scene: 0,
  velocity: 0,
  pointer: { x: 0, y: 0 },
  hovered: false,
  entering: false,
  coinGateway: 0,
  activeCase: 'matched',
}))
