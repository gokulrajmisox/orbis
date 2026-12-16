import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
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
export function useResource<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data?: T; loading: boolean; error?: string }>({ loading: true })
  const loadRef = useRef(load)
  loadRef.current = load
  const run = useCallback(() => {
    let alive = true
    setState((s) => ({ ...s, loading: true, error: undefined }))
    loadRef
      .current()
      .then((data) => alive && setState({ data, loading: false }))
      .catch((e: unknown) => alive && setState({ loading: false, error: e instanceof Error ? e.message : 'Something went wrong' }))
    return () => {
      alive = false
    }
  }, [])
  useEffect(() => run(), [run])
  return { ...state, reload: run }
}

/* ── table: search, filter, sort, paginate ──────────────────── */
export type SortDir = 'asc' | 'desc'
export interface TableOptions<T> {
  rows: T[]
  search: string
  searchFields: (row: T) => string
  filter?: (row: T) => boolean
  /** Serialisable representation of the filter state (memo + page reset key). */
  filterKey?: string
  sorters: Record<string, (row: T) => string | number>
  initialSort: { key: string; dir: SortDir }
  pageSize?: number
}

export function useTable<T>({ rows, search, searchFields, filter, filterKey = '', sorters, initialSort, pageSize = 12 }: TableOptions<T>) {
  const [sort, setSort] = useState(initialSort)
  const [page, setPage] = useState(1)
  const q = search.trim().toLowerCase()

  const filtered = useMemo(() => {
    let out = filter ? rows.filter(filter) : rows
    if (q) out = out.filter((r) => searchFields(r).toLowerCase().includes(q))
    const get = sorters[sort.key]
    if (get) {
      out = [...out].sort((a, b) => {
        const va = get(a)
        const vb = get(b)
        const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb))
        return sort.dir === 'asc' ? c : -c
      })
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, filterKey, sort])

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, pageCount)
  useEffect(() => setPage(1), [q, filterKey])

  const toggleSort = (key: string) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }))

  return {
    rows: filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    all: filtered,
    total: filtered.length,
    page: safePage,
    pageCount,
    pageSize,
    setPage,
    sort,
    toggleSort,
  }
}

/* ── misc ───────────────────────────────────────────────────── */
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
