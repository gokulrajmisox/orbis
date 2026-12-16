import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { cn } from '../../lib/format'
import { GlassSurface } from '../../components/ui/GlassSurface'

export interface MetricItem {
  id: string
  label: string
  value: string
  sub?: ReactNode
  trend?: { label: string; tone?: 'ok' | 'bad' | 'neutral' }
  to?: string
}

export function MetricStrip({ items, loading }: { items: MetricItem[]; loading?: boolean }) {
  return (
    <div
      className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-5"
      aria-label="Key metrics"
    >
      {loading
        ? Array.from({ length: 5 }, (_, i) => (
            <GlassSurface key={i} variant="primary" className="space-y-3 p-4 sm:p-5">
              <div className="skeleton h-2.5 w-24" />
              <div className="skeleton h-7 w-28" />
              <div className="skeleton h-3 w-20" />
            </GlassSurface>
          ))
        : items.map((m, i) => {
            const inner = (
              <GlassSurface
                variant="primary"
                interactive
                className="row-in flex h-full min-w-0 flex-col justify-between p-4 hover:-translate-y-0.5 sm:p-5"
                style={{ animationDelay: `${i * 40}ms` }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="eyebrow text-ink-3">{m.label}</span>
                  {m.to && <ArrowUpRight size={13} className="shrink-0 text-ink-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden />}
                </div>
                <div className="mt-3 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <span className="tnum text-[19px] font-semibold tracking-[-0.03em] text-ink sm:text-[22px] xl:text-[24px]">{m.value}</span>
                  {m.trend && (
                    <span
                      className={cn(
                        'tnum font-mono text-[11px] font-medium',
                        m.trend.tone === 'ok' ? 'text-ok' : m.trend.tone === 'bad' ? 'text-bad' : 'text-ink-3',
                      )}
                    >
                      {m.trend.label}
                    </span>
                  )}
                </div>
                {m.sub && <p className="mt-1.5 text-[12px] leading-snug text-ink-3">{m.sub}</p>}
              </GlassSurface>
            )
            return m.to ? (
              <Link key={m.id} to={m.to} className="group block rounded-[12px] focus-ring">
                {inner}
              </Link>
            ) : (
              <div key={m.id}>{inner}</div>
            )
          })}
    </div>
  )
}
