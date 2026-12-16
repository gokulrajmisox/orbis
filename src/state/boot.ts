import { create } from 'zustand'

export type BootPhase = 'loading' | 'revealing' | 'done'

export interface BootState {
  fontsReady: boolean
  routeReady: boolean
  envReady: boolean
  assetsReady: boolean
  interactionsReady: boolean
  phase: BootPhase
  error: string | null
  retryCount: number
  isLandingBoot: boolean
  initBoot: (pathname: string) => void
  mark: (
    partial: Partial<
      Pick<BootState, 'fontsReady' | 'routeReady' | 'envReady' | 'assetsReady' | 'interactionsReady'>
    >,
  ) => void
  setPhase: (phase: BootPhase) => void
  setError: (error: string | null) => void
  retry: () => void
  forceReady: () => void
}

export function computeBootProgress(s: Pick<BootState, 'fontsReady' | 'routeReady' | 'envReady' | 'assetsReady' | 'interactionsReady'>) {
  return (
    (s.fontsReady ? 20 : 0) +
    (s.routeReady ? 20 : 0) +
    (s.envReady ? 22 : 0) +
    (s.assetsReady ? 24 : 0) +
    (s.interactionsReady ? 14 : 0)
  )
}

export function getBootStageLabel(
  s: Pick<BootState, 'fontsReady' | 'routeReady' | 'envReady' | 'assetsReady' | 'interactionsReady'>,
): string {
  if (!s.fontsReady) return '01 / INITIALIZING'
  if (!s.routeReady || !s.envReady) return '02 / PREPARING VISUAL ENVIRONMENT'
  if (!s.assetsReady) return '03 / LOADING EXPERIENCE ASSETS'
  if (!s.interactionsReady) return '04 / INITIALIZING INTERACTIONS'
  return '05 / READY'
}

export const useBootStore = create<BootState>((set) => ({
  fontsReady: false,
  routeReady: false,
  envReady: false,
  assetsReady: false,
  interactionsReady: false,
  phase: 'loading',
  error: null,
  retryCount: 0,
  isLandingBoot: typeof window !== 'undefined' ? window.location.pathname === '/' : true,

  initBoot: (pathname) =>
    set(() => {
      const isLanding = pathname === '/'
      return {
        isLandingBoot: isLanding,
        // Deep-linked /app routes skip WebGL hero initialization immediately
        envReady: !isLanding,
        assetsReady: !isLanding,
        interactionsReady: !isLanding,
      }
    }),

  mark: (partial) => set((state) => ({ ...state, ...partial })),

  setPhase: (phase) => set({ phase }),

  setError: (error) => set({ error }),

  retry: () =>
    set((state) => ({
      routeReady: false,
      envReady: !state.isLandingBoot,
      assetsReady: !state.isLandingBoot,
      interactionsReady: !state.isLandingBoot,
      error: null,
      phase: 'loading',
      retryCount: state.retryCount + 1,
    })),

  forceReady: () =>
    set({
      fontsReady: true,
      routeReady: true,
      envReady: true,
      assetsReady: true,
      interactionsReady: true,
      error: null,
    }),
}))
