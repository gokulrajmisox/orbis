import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type MotionPref = 'system' | 'full' | 'reduced'

export interface Prefs {
  sidebarCollapsed: boolean
  motion: MotionPref
  amountTolerance: number // INR
  percentTolerance: number // %
  dateWindow: number // days
  autoMatchThreshold: number // 0..1
  requireReference: boolean
  holdDuplicates: boolean
  notifyHighSeverity: boolean
  notifyRunComplete: boolean
  weeklyDigest: boolean
  displayCurrency: 'INR'
  dateFormat: 'MMM D, YYYY' | 'YYYY-MM-DD' | 'DD/MM/YYYY'
  set: (p: Partial<Omit<Prefs, 'set' | 'reset'>>) => void
  reset: () => void
}

const defaults = {
  sidebarCollapsed: false,
  motion: 'system' as MotionPref,
  amountTolerance: 500,
  percentTolerance: 0.5,
  dateWindow: 5,
  autoMatchThreshold: 0.9,
  requireReference: false,
  holdDuplicates: true,
  notifyHighSeverity: true,
  notifyRunComplete: true,
  weeklyDigest: false,
  displayCurrency: 'INR' as const,
  dateFormat: 'MMM D, YYYY' as const,
}

export const usePrefs = create<Prefs>()(
  persist(
    (set) => ({
      ...defaults,
      set: (p) => set(p),
      reset: () => set(defaults),
    }),
    { name: 'orbis.prefs.inr.v1' },
  ),
)
