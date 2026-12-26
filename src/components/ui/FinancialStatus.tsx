import { cn } from '../../lib/format'

const status: Record<string, { label: string; color: string }> = {
  matched: { label: 'Matched', color: 'bg-ok-soft text-ok' },
  amount_mismatch: { label: 'Amount mismatch', color: 'bg-warn-soft text-warn' },
  duplicate: { label: 'Duplicate candidate', color: 'bg-dup-soft text-dup' },
  missing_payment: { label: 'Missing payment', color: 'bg-bad-soft text-bad' },
  unmatched: { label: 'Unmatched transaction', color: 'bg-slate-soft text-slate' },
  pending: { label: 'Pending review', color: 'bg-paper-2 text-ink-3' },
  manual_review: { label: 'Manual review', color: 'bg-accent-soft text-accent-2' },
  queued: { label: 'Queued', color: 'bg-paper-2 text-ink-3' },
  running: { label: 'Processing', color: 'bg-accent-soft text-accent-2' },
  completed: { label: 'Completed', color: 'bg-ok-soft text-ok' },
  failed: { label: 'Failed', color: 'bg-bad-soft text-bad' },
}

export function FinancialStatus({ value }: { value: string | null | undefined }) {
  const item = value ? status[value] : undefined
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11.5px] font-medium',
        item?.color ?? 'bg-paper-2 text-ink-3',
      )}
    >
      {item?.label ?? 'Not reconciled'}
    </span>
  )
}
