import { createContext, useContext, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { usePrefs } from '../state/prefs'

/* ── media queries ──────────────────────────────────────────── */
export function useMediaQuery(query: string) {
  const subscribe = useCallback(
    (cb: () => void) => {
      const m = window.matchMedia(query)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false)
}

/** OS preference OR the in-app override from Settings. */
export function useReducedMotion() {
  const os = useMediaQuery('(prefers-reduced-motion: reduce)')
  const pref = usePrefs((s) => s.motion)
  return pref === 'reduced' || (pref === 'system' && os)
}

export const prefersReducedMotionNow = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion')

/* ── async resource ─────────────────────────────────────────── */
// Each authenticated shell owns its in-flight reads. Never retain settled responses.
export type PendingReads = Map<string, { promise: Promise<unknown>; controller: AbortController; users: number }>
export const ReadScope = createContext<PendingReads | null>(null)

/** Abort superseded reads so stale filters/workspaces cannot paint over the current view. */
export function useApiResource<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<{ generation?: object; data?: T; loading: boolean; error?: string }>({ loading: true })
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const pending = useContext(ReadScope)
  const requestKey = JSON.stringify([key, attempt])
  const generation = useMemo(() => ({requestKey}), [requestKey])
  useEffect(() => {
    let live = true
    const controller = new AbortController()
    const entry = pending?.get(requestKey) ?? {
      controller, users: 0, promise: load(controller.signal)
    }
    entry.users++
    pending?.set(requestKey, entry)
    const forget = () => {
      if (pending?.get(requestKey) === entry) pending.delete(requestKey)
    }
    void entry.promise.then(
      data => {
        forget()
        if (!live) return
        const start = performance.now()
        setState({generation, data:data as T, loading:false})
        if (data) requestAnimationFrame(() => {
          if (live) performance.measure('orbis:render:' + key.split(':')[0], {start})
        })
      },
      (error: unknown) => {
        forget()
        if (live) setState({generation, loading:false, error:error instanceof Error ? error.message : 'Could not load this view.'})
      },
    )
    return () => {
      live = false
      entry.users--
      queueMicrotask(() => { if (!entry.users) { forget(); entry.controller.abort() } })
    }
  }, [key, requestKey, generation, load, pending])
  const current = state.generation === generation ? state : undefined
  return { data: current?.data, error: current?.error, loading: current?.loading ?? true, reload }
}

/* ── table: search, filter, sort, paginate ──────────────────── */
export type SortDir = 'asc' | 'desc'
export function useDebounced<T>(value: T, ms = 160) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return v
}

export function useOnClickOutside(ref: React.RefObject<HTMLElement | null>, handler: () => void, active = true) {
  useEffect(() => {
    if (!active) return
    const fn = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) handler()
    }
    document.addEventListener('pointerdown', fn)
    return () => document.removeEventListener('pointerdown', fn)
  }, [ref, handler, active])
}
