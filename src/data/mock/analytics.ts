/**
 * Aggregations derived from the sample dataset. Pure functions —
 * a backend would return the same shapes from an analytics endpoint.
 */
import type { ActivityPoint, ExceptionItem, ReconResult } from '../types'
import { addDays, diffDays, DEMO_TODAY } from './dataset'

export function weeklyActivity(results: ReconResult[], exceptions: ExceptionItem[], weeks = 26): ActivityPoint[] {
  // weeks start on Monday; DEMO_TODAY is a Wednesday
  const thisMonday = addDays(DEMO_TODAY, -((new Date(DEMO_TODAY + 'T00:00:00Z').getUTCDay() + 6) % 7))
  const start = addDays(thisMonday, -(weeks - 1) * 7)
  const points: ActivityPoint[] = Array.from({ length: weeks }, (_, i) => {
    const week = addDays(start, i * 7)
    const d = new Date(week + 'T00:00:00Z')
    return {
      week,
      label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
      matched: 0,
      unmatched: 0,
      volume: 0,
    }
  })
  const idx = (iso: string) => Math.floor(diffDays(iso, start) / 7)
  for (const r of results) {
    if (r.status !== 'matched' || !r.transaction) continue
    const i = idx(r.transaction.date)
    if (i >= 0 && i < weeks) {
      points[i].matched++
      points[i].volume += r.transaction.amount
    }
  }
  for (const e of exceptions) {
    const i = idx(e.detectedAt)
    if (i >= 0 && i < weeks) points[i].unmatched++
  }
  return points
}

export function windowCount<T>(items: T[], dateOf: (t: T) => string | undefined, days: number, offsetDays = 0) {
  const end = addDays(DEMO_TODAY, -offsetDays)
  const start = addDays(end, -days)
  return items.filter((t) => {
    const d = dateOf(t)
    return d !== undefined && d > start && d <= end
  }).length
}

/** % change between the last `days` window and the one before it. */
export function trend<T>(items: T[], dateOf: (t: T) => string | undefined, days = 30) {
  const cur = windowCount(items, dateOf, days)
  const prev = windowCount(items, dateOf, days, days)
  if (prev === 0) return 0
  return (cur - prev) / prev
}
