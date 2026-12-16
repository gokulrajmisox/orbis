import { useId, useMemo, useState } from 'react'
import { Area, Bar, CartesianGrid, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { ActivityPoint } from '../../data/types'
import { integer, money } from '../../lib/format'
import { useReducedMotion } from '../../lib/hooks'
import { Segmented } from '../../components/ui/Menus'
import { Panel } from '../../components/ui/Primitives'

export function ActivityChart({
  data,
  loading,
  title = 'Reconciliation activity',
  height = 260,
  allowRange = true,
}: {
  data?: ActivityPoint[]
  loading?: boolean
  title?: string
  height?: number
  allowRange?: boolean
}) {
  const [range, setRange] = useState<'12w' | '26w'>('26w')
  const reduced = useReducedMotion()
  const gradId = useId().replace(/:/g, '')

  const sliced = useMemo(() => {
    if (!data) return []
    return range === '12w' ? data.slice(-12) : data
  }, [data, range])

  const totals = useMemo(() => {
    return sliced.reduce(
      (acc, p) => {
        acc.matched += p.matched
        acc.unmatched += p.unmatched
        acc.volume += p.volume
        return acc
      },
      { matched: 0, unmatched: 0, volume: 0 },
    )
  }, [sliced])

  return (
    <Panel
      title={title}
      surface="primary"
      interactive
      meta={!loading && data ? `${integer(totals.matched)} matched · ${money(totals.volume)} settled` : undefined}
      actions={
        <div className="flex flex-wrap items-center gap-3">
          <div className="hidden items-center gap-4 text-[12px] text-ink-3 sm:flex">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-accent" aria-hidden />
              Matched
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-bad" aria-hidden />
              Exceptions
            </span>
          </div>
          {allowRange && (
            <Segmented
              label="Chart range"
              value={range}
              onChange={setRange}
              options={[
                { value: '12w', label: '12W' },
                { value: '26w', label: '26W' },
              ]}
            />
          )}
        </div>
      }
      bodyClassName="p-4 sm:p-5"
    >
      {loading ? (
        <div className="skeleton w-full" style={{ height }} />
      ) : (
        <div className="w-full min-w-0" style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={sliced} margin={{ top: 8, right: 18, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#4d4fd6" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#4d4fd6" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#e3dfd6" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                minTickGap={24}
                padding={{ left: 4, right: 8 }}
                tick={{ fill: '#5f5e65', fontSize: 10.5 }}
              />
              <YAxis axisLine={false} tickLine={false} allowDecimals={false} tick={{ fill: '#5f5e65', fontSize: 10.5 }} />
              <Tooltip
                cursor={{ stroke: '#bdb7ab', strokeWidth: 1, strokeDasharray: '2 2' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null
                  const row = payload[0].payload as ActivityPoint
                  return (
                    <div className="rounded-[8px] border border-line bg-surface px-3.5 py-2.5 text-[12px] shadow-float">
                      <p className="eyebrow mb-1.5 text-ink-3">Week of {row.label}</p>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-5">
                          <span className="inline-flex items-center gap-1.5 text-ink-2">
                            <span className="size-1.5 rounded-full bg-accent" />
                            Matched
                          </span>
                          <span className="tnum font-mono font-medium text-ink">{row.matched}</span>
                        </div>
                        <div className="flex items-center justify-between gap-5">
                          <span className="inline-flex items-center gap-1.5 text-ink-2">
                            <span className="size-1.5 rounded-full bg-bad" />
                            Exceptions
                          </span>
                          <span className="tnum font-mono font-medium text-ink">{row.unmatched}</span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-5 border-t border-line pt-1.5">
                          <span className="text-ink-3">Volume</span>
                          <span className="tnum font-mono text-ink">{money(row.volume)}</span>
                        </div>
                      </div>
                    </div>
                  )
                }}
              />
              <Area
                type="monotone"
                dataKey="matched"
                stroke="#4d4fd6"
                strokeWidth={2}
                fill={`url(#${gradId})`}
                isAnimationActive={!reduced}
                activeDot={{ r: 4, fill: '#4d4fd6', stroke: '#fdfcfa', strokeWidth: 2 }}
              />
              <Bar dataKey="unmatched" barSize={6} radius={[3, 3, 0, 0]} fill="#b02a22" fillOpacity={0.78} isAnimationActive={!reduced} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  )
}
