import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ExceptionState } from '../data/types'

/** Local-only review state for exceptions (persisted in localStorage). */
interface ReviewStore {
  states: Record<string, ExceptionState>
  notes: Record<string, string>
  readNotifications: Record<string, true>
  setState: (id: string, s: ExceptionState) => void
  setMany: (ids: string[], s: ExceptionState) => void
  setNote: (id: string, note: string) => void
  markRead: (ids: string[]) => void
  resetReviews: () => void
}

export const useReview = create<ReviewStore>()(
  persist(
    (set) => ({
      states: {},
      notes: {},
      readNotifications: {},
      setState: (id, s) => set((st) => ({ states: { ...st.states, [id]: s } })),
      setMany: (ids, s) => set((st) => ({ states: { ...st.states, ...Object.fromEntries(ids.map((i) => [i, s])) } })),
      setNote: (id, note) => set((st) => ({ notes: { ...st.notes, [id]: note } })),
      markRead: (ids) => set((st) => ({ readNotifications: { ...st.readNotifications, ...Object.fromEntries(ids.map((i) => [i, true as const])) } })),
      resetReviews: () => set({ states: {}, notes: {} }),
    }),
    { name: 'orbis.review.v1' },
  ),
)

export const reviewStateOf = (states: Record<string, ExceptionState>, id: string): ExceptionState => states[id] ?? 'open'

/* ── toasts ─────────────────────────────────────────────────── */
export interface Toast {
  id: number
  title: string
  body?: string
  tone?: 'default' | 'ok' | 'bad'
  action?: { label: string; run: () => void }
}
interface ToastStore {
  toasts: Toast[]
  push: (t: Omit<Toast, 'id'>) => void
  dismiss: (id: number) => void
}
let tid = 0
export const useToasts = create<ToastStore>((set, get) => ({
  toasts: [],
  push: (t) => {
    const id = ++tid
    set({ toasts: [...get().toasts.slice(-2), { ...t, id }] })
    setTimeout(() => get().dismiss(id), 4200)
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}))
export const toast = (t: Omit<Toast, 'id'>) => useToasts.getState().push(t)
