import type { ExceptionType, InvoiceStatus, ReconStatus } from '../../data/types'
type Tone = 'ok' | 'warn' | 'bad' | 'dup' | 'slate' | 'accent' | 'neutral'
export const reconMeta: Record<ReconStatus, { label: string; tone: Tone }> = {
  matched: { label: 'Matched', tone: 'ok' },
  amount_mismatch: { label: 'Amount mismatch', tone: 'warn' },
  missing_payment: { label: 'Missing payment', tone: 'bad' },
  duplicate: { label: 'Duplicate', tone: 'dup' },
  unmatched: { label: 'Unmatched', tone: 'slate' },
  pending: { label: 'Awaiting payment', tone: 'neutral' },
}
export const invoiceMeta: Record<InvoiceStatus, { label: string; tone: Tone }> = {
  paid: { label: 'Paid', tone: 'ok' },
  open: { label: 'Open', tone: 'accent' },
  overdue: { label: 'Overdue', tone: 'bad' },
  disputed: { label: 'Disputed', tone: 'warn' },
}
export const exceptionMeta: Record<ExceptionType, { label: string; short: string; tone: Tone }> = {
  duplicate_invoice: { label: 'Duplicate invoice', short: 'Duplicate', tone: 'dup' },
  missing_payment: { label: 'Missing payment', short: 'Missing', tone: 'bad' },
  amount_mismatch: { label: 'Amount mismatch', short: 'Mismatch', tone: 'warn' },
  unmatched_transaction: { label: 'Unmatched transaction', short: 'Unmatched', tone: 'slate' },
}
