const integer = new Intl.NumberFormat('en-IN')

/** Format authoritative paise strings without passing through IEEE-754 numbers. */
export function formatPaise(paise: string | null | undefined, currency = 'INR') {
  if (paise === null || paise === undefined) return 'Unavailable'
  if (!/^-?(0|[1-9]\d*)$/.test(paise)) return 'Unavailable'
  const value = BigInt(paise)
  const negative = value < 0n
  const absolute = negative ? -value : value
  const prefix = currency === 'INR' ? '₹' : `${currency} `
  return `${negative ? '−' : ''}${prefix}${integer.format(absolute / 100n)}.${String(absolute % 100n).padStart(2, '0')}`
}

export function formatCount(value: number) {
  return integer.format(value)
}

const reasons: Record<string, string> = {
  UNIQUE_REFERENCE_EXACT_AMOUNT_DATE: 'The reference is unique, the amount matches and the date is within the allowed period.',
  AMBIGUOUS_REFERENCE: 'The reference points to several possible records.',
  DUPLICATE_INVOICE_IDENTITY: 'Several invoices share the same identifying details.',
  COMPETING_PAYMENT: 'More than one payment could apply to this invoice.',
  CURRENCY_MISMATCH: 'The currencies differ.',
  VENDOR_CONFLICT: 'The vendor details differ.',
  VENDOR_UNVERIFIED: 'The vendor could not be verified.',
  DATE_OUTSIDE_MATCH_WINDOW: 'The date is outside the allowed period.',
  REFERENCE_AMOUNT_MISMATCH: 'The reference matches but the amounts differ.',
  NO_UNIQUE_REFERENCE: 'No unique reference was found.',
  REFERENCE_CANDIDATE_REQUIRES_REVIEW: 'Review the possible reference match.',
  AMOUNT_ONLY_NOT_MATCH_EVIDENCE: 'The amount alone cannot confirm a match.',
  OVERDUE_NO_PAYMENT_IN_COMPLETE_COVERAGE: 'No payment was found for this overdue invoice in the covered period.',
  INCOMPLETE_STATEMENT_COVERAGE: 'The statement does not cover the full period.',
  NON_AP_PAYMENT_DIRECTION: 'The transaction direction does not indicate a supplier payment.',
  NO_INVOICE_REFERENCE: 'The transaction has no invoice reference.',
}

export function evidenceReason(reason: unknown) {
  if (typeof reason !== 'string' || !reason.trim()) return 'No reason recorded'
  return Object.hasOwn(reasons, reason) ? reasons[reason] : reason.replaceAll('_', ' ')
}
