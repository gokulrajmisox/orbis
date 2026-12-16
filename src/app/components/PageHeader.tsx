import type { ReactNode } from 'react'
import { DemoBadge } from '../../components/ui/Primitives'

export function PageHeader({
  index,
  section,
  title,
  accent,
  subtitle,
  actions,
  showDemoBadge = false,
}: {
  index: string
  section: string
  title: string
  accent?: string
  subtitle?: string
  actions?: ReactNode
  showDemoBadge?: boolean
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="eyebrow text-ink-3">
            {index} / {section}
          </span>
          {showDemoBadge && <DemoBadge />}
        </div>
        <h2 className="mt-2 text-[22px] font-semibold tracking-[-0.03em] text-ink sm:text-[26px]">
          {title}
          {accent && <span className="ml-1.5 font-serif font-normal italic text-accent">{accent}</span>}
        </h2>
        {subtitle && <p className="mt-1 max-w-[640px] text-[13px] leading-relaxed text-ink-3">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
