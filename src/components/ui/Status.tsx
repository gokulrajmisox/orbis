import type { ExceptionState, ExceptionType, InvoiceStatus, ReconStatus, Severity } from '../../data/types'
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

export const reconMeta: Record<ReconStatus, { label: string; tone: Tone }> = {
  matched: { label: 'Matched', tone: 'ok' },
  amount_mismatch: { label: 'Amount mismatch', tone: 'warn' },
  missing_payment: { label: 'Missing payment', tone: 'bad' },
  duplicate: { label: 'Duplicate', tone: 'dup' },
  unmatched: { label: 'Unmatched', tone: 'slate' },
  pending: { label: 'Awaiting payment', tone: 'neutral' },
}
export const ReconPill = ({ status }: { status: ReconStatus }) => <Pill tone={reconMeta[status].tone}>{reconMeta[status].label}</Pill>

export const invoiceMeta: Record<InvoiceStatus, { label: string; tone: Tone }> = {
  paid: { label: 'Paid', tone: 'ok' },
  open: { label: 'Open', tone: 'accent' },
  overdue: { label: 'Overdue', tone: 'bad' },
  disputed: { label: 'Disputed', tone: 'warn' },
}
export const InvoicePill = ({ status }: { status: InvoiceStatus }) => <Pill tone={invoiceMeta[status].tone}>{invoiceMeta[status].label}</Pill>

export const exceptionMeta: Record<ExceptionType, { label: string; short: string; tone: Tone }> = {
  duplicate_invoice: { label: 'Duplicate invoice', short: 'Duplicate', tone: 'dup' },
  missing_payment: { label: 'Missing payment', short: 'Missing', tone: 'bad' },
  amount_mismatch: { label: 'Amount mismatch', short: 'Mismatch', tone: 'warn' },
  unmatched_transaction: { label: 'Unmatched transaction', short: 'Unmatched', tone: 'slate' },
}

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
