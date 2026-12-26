import {invoiceMeta,reconMeta} from './statusLabels'
import type { ExceptionState, InvoiceStatus, ReconStatus, Severity } from '../../data/types'
import { cn } from '../../lib/format'

type Tone = 'ok' | 'warn' | 'bad' | 'dup' | 'slate' | 'accent' | 'neutral'

const tones: Record<Tone, { pill: string; dot: string }> = {
  ok: { pill: 'bg-ok-soft text-ok', dot: 'bg-ok' },
  warn: { pill: 'bg-warn-soft text-warn', dot: 'bg-warn' },
  bad: { pill: 'bg-bad-soft text-bad', dot: 'bg-bad' },
  dup: { pill: 'bg-dup-soft text-dup', dot: 'bg-dup' },
  slate: { pill: 'bg-slate-soft text-slate', dot: 'bg-slate' },
  accent: { pill: 'bg-accent-soft text-accent-2', dot: 'bg-accent' },
  neutral: { pill: 'bg-paper-2 text-ink-3', dot: 'bg-ink-4' },
}

export function Pill({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-[22px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full pl-2 pr-2.5 text-[11.5px] font-medium tracking-[-0.003em]',
        'forced-colors:border forced-colors:border-[CanvasText]',
        tones[tone].pill,
        className,
      )}
    >
      <span data-status-dot className={cn('size-1.5 rounded-full', tones[tone].dot)} aria-hidden />
      {children}
    </span>
  )
}


export const ReconPill = ({ status }: { status: ReconStatus }) => <Pill tone={reconMeta[status].tone}>{reconMeta[status].label}</Pill>


export const InvoicePill = ({ status }: { status: InvoiceStatus }) => <Pill tone={invoiceMeta[status].tone}>{invoiceMeta[status].label}</Pill>



export function SeverityMark({ severity, withLabel = true }: { severity: Severity; withLabel?: boolean }) {
  const bars = severity === 'high' ? 3 : severity === 'medium' ? 2 : 1
  const color = severity === 'high' ? 'bg-bad' : severity === 'medium' ? 'bg-warn' : 'bg-ink-3'
  const textColor = severity === 'high' ? 'text-bad' : severity === 'medium' ? 'text-warn' : 'text-ink-3'
  const urgencyWord = severity === 'high' ? 'Urgent' : severity === 'medium' ? 'Review' : 'Low'
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[12px] font-medium', textColor)} title={`${urgencyWord} (${severity} severity)`}>
      <span className="inline-flex items-end gap-[2px]" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} data-status-dot className={cn('w-[3px] rounded-[1px]', i < bars ? color : 'bg-line-2')} style={{ height: 5 + i * 3 }} />
        ))}
      </span>
      {withLabel ? <span>{urgencyWord}</span> : <span className="text-[11px] uppercase tracking-[0.06em]">{urgencyWord}</span>}
    </span>
  )
}

export function ReviewPill({ state }: { state: ExceptionState }) {
  return state === 'reviewed' ? <Pill tone="ok">Reviewed</Pill> : <Pill tone="neutral">Open</Pill>
}
