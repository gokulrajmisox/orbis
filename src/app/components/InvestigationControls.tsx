import type { useFilters } from '../../lib/useFilters'
import { categories, states } from '../../services/investigations'
import { Button } from '../../components/ui/Button'
import './investigations.css'

export function Filters({ filters, report = false }: { filters: ReturnType<typeof useFilters>; report?: boolean }) {
  const { get, update, clear } = filters
  return (
    <>
      {(
        [
          ['type', 'Category', categories],
          ['status', 'Investigation status', states],
        ] as const
      ).map(([key, title, options]) => (
        <label key={key}>
          {title}
          <select value={get(key)} onChange={(e) => update(key, e.target.value)}>
            <option value="">All</option>
            {Object.entries(options).map(([id, label]) => (
              <option value={id} key={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      ))}
      {['from', 'to'].map((key) => (
        <label key={key}>
          {report ? 'Cutoff' : 'Created'} {key}
          <input type="date" value={get(key)} onChange={(e) => update(key, e.target.value)} />
        </label>
      ))}
      <Button size="sm" className="self-end justify-self-start" onClick={clear}>
        Clear filters
      </Button>
    </>
  )
}
export function State({ value }: { value: string }) {
  const tone =
    value === 'resolved'
      ? 'text-ok bg-ok-soft'
      : value === 'reopened'
        ? 'text-bad bg-bad-soft'
        : value === 'under_review'
          ? 'text-accent bg-accent-soft'
          : 'text-warn bg-warn-soft'
  return (
    <span className={'inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ' + tone}>
      {states[value] ?? 'Unknown'}
    </span>
  )
}
export function Loading() {
  return (
    <div role="status" aria-label="Loading records" className="space-y-3 p-4">
      {Array.from({ length: 5 }, (_, i) => (
        <div className="skeleton h-12" key={i} />
      ))}
    </div>
  )
}
export const amount = 'tnum whitespace-nowrap'
