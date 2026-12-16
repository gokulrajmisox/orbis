/**
 * Deterministic ORBIS sample dataset.
 *
 * Everything in this file is fabricated demo data, generated from a
 * fixed seed so it is stable across reloads. It is NOT the output of a
 * reconciliation engine — the "reconciliation outcome" of every record
 * is decided here, up front, to exercise the interface.
 */
import type {
  ExceptionItem,
  Invoice,
  InvoiceStatus,
  LineItem,
  NotificationItem,
  ReconResult,
  ReconRun,
  Severity,
  Transaction,
  Vendor,
} from '../types'

export const DEMO_TODAY = '2026-12-16'

/* ── seeded PRNG ─────────────────────────────────────────────── */
function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rng = mulberry32(20261216)
const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rng() * arr.length)]
const between = (min: number, max: number) => min + rng() * (max - min)
const int = (min: number, max: number) => Math.floor(between(min, max + 1))
const cents = (n: number) => Math.round(n * 100) / 100

/* ── dates (UTC, ISO yyyy-mm-dd) ─────────────────────────────── */
const DAY = 86_400_000
const toMs = (iso: string) => Date.parse(iso + 'T00:00:00Z')
export const addDays = (iso: string, days: number) => new Date(toMs(iso) + days * DAY).toISOString().slice(0, 10)
export const diffDays = (a: string, b: string) => Math.round((toMs(a) - toMs(b)) / DAY)

/* ── vendor master ───────────────────────────────────────────── */
const TERMS: Record<string, number> = { 'Net 15': 15, 'Net 30': 30, 'Net 45': 45, '2/10 Net 30': 30 }

export const vendors: Vendor[] = [
  ['Northwind Logistics', 'Freight', '2/10 Net 30', 'NORTHWIND LOGIST'],
  ['Halcyon Cloud Services', 'Infrastructure', 'Net 15', 'HALCYON CLOUD'],
  ['Meridian Office Supply', 'Office', 'Net 30', 'MERIDIAN OFFICE'],
  ['Atlas Legal LLP', 'Professional services', 'Net 45', 'ATLAS LEGAL LLP'],
  ['Kestrel Data Labs', 'Software', 'Net 30', 'KESTREL DATA'],
  ['Brightline Media', 'Marketing', 'Net 30', 'BRIGHTLINE MEDIA'],
  ['Summit Facilities Group', 'Facilities', 'Net 30', 'SUMMIT FACILITIES'],
  ['Verdant Packaging Co.', 'Materials', '2/10 Net 30', 'VERDANT PKG'],
  ['Quarry & Stone Architects', 'Professional services', 'Net 45', 'QUARRY STONE ARCH'],
  ['Pioneer Staffing', 'Staffing', 'Net 15', 'PIONEER STAFF'],
  ['Lumen Energy', 'Utilities', 'Net 15', 'LUMEN ENERGY'],
  ['Cobalt Security Systems', 'Facilities', 'Net 30', 'COBALT SECURITY'],
  ['Fieldstone Insurance', 'Insurance', 'Net 30', 'FIELDSTONE INS'],
  ['Orchard Catering', 'Hospitality', 'Net 15', 'ORCHARD CATERING'],
  ['Nimbus Telecom', 'Telecom', 'Net 30', 'NIMBUS TELECOM'],
  ['Ridgeway Consulting', 'Professional services', 'Net 30', 'RIDGEWAY CONSULT'],
  ['Tidewater Freight', 'Freight', 'Net 30', 'TIDEWATER FRT'],
  ['Helix Software Inc.', 'Software', 'Net 30', 'HELIX SOFTWARE'],
  ['Arbor Print Studio', 'Marketing', 'Net 15', 'ARBOR PRINT'],
  ['Sable Analytics', 'Software', 'Net 30', 'SABLE ANALYTICS'],
  ['Juniper Travel', 'Travel', 'Net 15', 'JUNIPER TRAVEL'],
  ['Copperfield Equipment', 'Materials', 'Net 45', 'COPPERFIELD EQUIP'],
].map(([name, category, terms, descriptor], i) => ({
  id: `VND-${String(101 + i)}`,
  name,
  category,
  terms,
  descriptor,
}))

const vendorBase: Record<string, number> = {}
vendors.forEach((v) => (vendorBase[v.id] = between(18000, 760000)))

const LINE_ITEMS: Record<string, string[]> = {
  Freight: ['Linehaul — Mumbai to Delhi', 'Fuel surcharge', 'Liftgate service', 'Pallet storage (weekly)'],
  Infrastructure: ['Compute — reserved instances', 'Object storage', 'Egress bandwidth', 'Support plan — business'],
  Office: ['Ergonomic chairs', 'Paper & consumables', 'Monitor arms', 'Breakroom supplies'],
  'Professional services': ['Advisory hours', 'Contract review', 'Filing & disbursements', 'Design development phase'],
  Software: ['Annual subscription — seats', 'Implementation services', 'API usage overage', 'Premium support'],
  Marketing: ['Campaign production', 'Media buying fee', 'Print run — 5,000 units', 'Creative retainer'],
  Facilities: ['Janitorial — monthly', 'HVAC maintenance', 'Access control service', 'Repairs & materials'],
  Materials: ['Corrugated cartons', 'Protective inserts', 'Custom tooling', 'Freight-in'],
  Staffing: ['Contract staff — weekly hours', 'Overtime hours', 'Placement fee'],
  Utilities: ['Electricity — commercial', 'Demand charge', 'Renewable energy credit'],
  Insurance: ['General liability premium', 'Cyber policy premium', 'Policy fee'],
  Hospitality: ['Team offsite catering', 'Weekly lunch program', 'Event staffing'],
  Telecom: ['SIP trunks', 'Dedicated fiber 1 Gbps', 'Mobile lines'],
  Travel: ['Airfare — client visit', 'Hotel — 3 nights', 'Agency service fee'],
}

function makeLineItems(category: string, total: number): LineItem[] {
  const pool = LINE_ITEMS[category] ?? ['Services rendered']
  const count = Math.min(pool.length, int(1, 3))
  const items: LineItem[] = []
  let remaining = total
  for (let i = 0; i < count; i++) {
    const last = i === count - 1
    if (last) {
      items.push({ description: pool[i], quantity: 1, unitPrice: cents(remaining) })
      break
    }
    const quantity = pick([1, 1, 2, 4, 10, 12])
    const unitPrice = cents((remaining * between(0.35, 0.7)) / quantity)
    remaining = cents(remaining - unitPrice * quantity)
    items.push({ description: pool[i], quantity, unitPrice })
  }
  return items
}

const ALNUM = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const code = (n: number) => Array.from({ length: n }, () => ALNUM[Math.floor(rng() * ALNUM.length)]).join('')
function bankRef(date: string) {
  const d = new Date(toMs(date))
  const start = Date.UTC(d.getUTCFullYear(), 0, 0)
  const doy = Math.floor((toMs(date) - start) / DAY)
  return `FT${String(d.getUTCFullYear()).slice(2)}${String(doy).padStart(3, '0')}${code(4)}`
}

/* ── generation ──────────────────────────────────────────────── */
type MismatchKind = 'discount' | 'fee' | 'fx' | 'partial'
const mismatchReason = new Map<string, { kind: MismatchKind; delta: number }>()

export const invoices: Invoice[] = []
export const transactions: Transaction[] = []

let seq = 4100
let txSeq = 0
const START = '2026-06-22'
const SPAN = diffDays('2026-12-12', START)
const N = 340

function pushTx(t: Omit<Transaction, 'id' | 'currency' | 'account'>) {
  const tx: Transaction = {
    id: `TX-${String(++txSeq).padStart(5, '0')}`,
    currency: 'INR',
    account: pick(['Operating ••4821', 'Operating ••4821', 'Payables ••0937']),
    ...t,
  }
  transactions.push(tx)
  return tx
}

const issueOffsets = Array.from({ length: N }, () => Math.floor(Math.pow(rng(), 0.82) * SPAN)).sort((a, b) => a - b)

for (let i = 0; i < N; i++) {
  const v = pick(vendors)
  const issueDate = addDays(START, issueOffsets[i])
  const dueDate = addDays(issueDate, TERMS[v.terms])
  const amount = cents(vendorBase[v.id] * between(0.55, 1.45))
  const number = `INV-26-${String(++seq).padStart(5, '0')}`
  const inv: Invoice = {
    id: `IN-${String(i + 1).padStart(4, '0')}`,
    number,
    vendorId: v.id,
    vendor: v.name,
    category: v.category,
    issueDate,
    dueDate,
    amount,
    currency: 'INR',
    status: 'open',
    terms: v.terms,
    poNumber: `PO-${int(30000, 39999)}`,
    lineItems: makeLineItems(v.category, amount),
    reconStatus: 'pending',
  }
  invoices.push(inv)

  const notYetDue = diffDays(dueDate, DEMO_TODAY) > 0
  const ref = number.slice(-5)
  const descriptorFor = (withRef: boolean) =>
    `${pick(['ACH DEBIT', 'ACH DEBIT', 'WIRE OUT', 'ACH CCD'])} ${v.descriptor}${withRef ? ` INV ${ref}` : ''}`

  if (notYetDue) {
    if (rng() < 0.42) {
      const date = addDays(issueDate, int(3, Math.max(4, diffDays(DEMO_TODAY, issueDate))))
      if (diffDays(date, DEMO_TODAY) <= 0) {
        const tx = pushTx({ reference: bankRef(date), date, description: descriptorFor(true), direction: 'debit', amount, counterparty: v.name, invoiceId: inv.id, reconStatus: 'matched' })
        Object.assign(inv, { status: 'paid' as InvoiceStatus, reconStatus: 'matched', transactionId: tx.id })
      }
    }
    continue
  }

  const r = rng()
  if (r < 0.8) {
    const late = rng() < 0.13
    let date = addDays(dueDate, late ? int(6, 14) : int(-7, 2))
    if (diffDays(date, DEMO_TODAY) > 0) date = DEMO_TODAY
    const tx = pushTx({ reference: bankRef(date), date, description: descriptorFor(rng() < 0.86), direction: 'debit', amount, counterparty: v.name, invoiceId: inv.id, reconStatus: 'matched' })
    Object.assign(inv, { status: 'paid' as InvoiceStatus, reconStatus: 'matched', transactionId: tx.id })
  } else if (r < 0.885) {
    let kind: MismatchKind = pick(['fee', 'fx', 'partial', 'fee'] as const)
    if (v.terms.startsWith('2/10')) kind = 'discount'
    let paid = amount
    if (kind === 'discount') paid = cents(amount * 0.98)
    if (kind === 'fee') paid = cents(amount - pick([250, 350, 500, 750]))
    if (kind === 'fx') paid = cents(amount * between(0.983, 0.996))
    if (kind === 'partial') paid = cents(amount * pick([0.5, 0.6, 0.75]))
    const date = addDays(dueDate, int(-5, 4))
    const tx = pushTx({ reference: bankRef(date), date, description: descriptorFor(true), direction: 'debit', amount: paid, counterparty: v.name, invoiceId: inv.id, reconStatus: 'amount_mismatch' })
    mismatchReason.set(inv.id, { kind, delta: cents(paid - amount) })
    Object.assign(inv, { status: (kind === 'partial' ? 'disputed' : 'paid') as InvoiceStatus, reconStatus: 'amount_mismatch', transactionId: tx.id })
  } else if (r < 0.955) {
    Object.assign(inv, { status: 'overdue' as InvoiceStatus, reconStatus: 'missing_payment' })
  } else {
    // original is paid; a re-submitted duplicate arrives a few days later
    const date = addDays(dueDate, int(-4, 1))
    const tx = pushTx({ reference: bankRef(date), date, description: descriptorFor(true), direction: 'debit', amount, counterparty: v.name, invoiceId: inv.id, reconStatus: 'matched' })
    Object.assign(inv, { status: 'paid' as InvoiceStatus, reconStatus: 'matched', transactionId: tx.id })
    const dupIssue = addDays(issueDate, int(2, 9))
    invoices.push({
      ...inv,
      id: `IN-${String(i + 1).padStart(4, '0')}D`,
      number: rng() < 0.5 ? `${number}-R` : `INV-26-${String(++seq).padStart(5, '0')}`,
      issueDate: dupIssue,
      dueDate: addDays(dupIssue, TERMS[v.terms]),
      status: 'open',
      reconStatus: 'duplicate',
      transactionId: undefined,
      duplicateOf: inv.id,
      lineItems: inv.lineItems.map((l) => ({ ...l })),
    })
  }
}

/* unmatched bank lines — no corresponding invoice */
const UNMATCHED: Array<[string, string, 'debit' | 'credit', number]> = [
  ['CARD 4821 AMZN BUS IN*2K4', 'Amazon Marketplace', 'debit', 18420.5],
  ['WIRE IN REF 77810 ORIG UNKNOWN', 'Unknown originator', 'credit', 250000],
  ['NEFT DEBIT PIONEER STAFF', 'Pioneer Staffing', 'debit', 124800],
  ['REFUND NORTHWIND LOGIST', 'Northwind Logistics', 'credit', 17208],
  ['CARD 4821 FIGMA INC', 'Figma', 'debit', 27000],
  ['RTGS DEBIT TAX CHALLAN', 'GST Portal', 'debit', 368440],
  ['WIRE OUT HALCYON CLOUD', 'Halcyon Cloud Services', 'debit', 197400],
  ['CHK 10482 DEPOSITED', 'Cheque deposit', 'credit', 64000],
  ['NEFT DEBIT BRIGHTLN MDA', 'Brightline Media', 'debit', 89510],
  ['CARD 4821 INDIGO CORPRTE', 'IndiGo Corporate', 'debit', 25764],
  ['ACH DEBIT SABLE ANALYTICS', 'Sable Analytics', 'debit', 59980],
  ['SERVICE FEE ANALYSIS', 'Bank', 'debit', 1850],
  ['WIRE IN ACME RETAIL GRP', 'Acme Retail Group', 'credit', 549000],
  ['NEFT DEBIT GRANITE PAYROLL', 'Granite Payroll', 'debit', 964210],
  ['CARD 4821 ZOOM.IN', 'Zoom', 'debit', 15998],
  ['NEFT DEBIT TIDEWATER FRT', 'Tidewater Freight', 'debit', 66255],
]
UNMATCHED.forEach(([description, counterparty, direction, amount], idx) => {
  const date = addDays('2026-07-06', Math.floor((idx / UNMATCHED.length) * 158) + int(0, 6))
  pushTx({ reference: bankRef(date), date, description, direction, amount, counterparty, reconStatus: 'unmatched' })
})

/* credits to customers' accounts for realism (matched receipts are out of scope) */
transactions.sort((a, b) => (a.date < b.date ? 1 : -1))
invoices.sort((a, b) => (a.issueDate < b.issueDate ? 1 : -1))

const invById = new Map(invoices.map((i) => [i.id, i]))
const txById = new Map(transactions.map((t) => [t.id, t]))
export const getInvoice = (id?: string) => (id ? invById.get(id) : undefined)
export const getTransaction = (id?: string) => (id ? txById.get(id) : undefined)

/* ── simulated reconciliation results ───────────────────────── */
export const reconResults: ReconResult[] = []
for (const inv of invoices) {
  if (inv.reconStatus === 'pending') continue
  const tx = getTransaction(inv.transactionId)
  const amountDelta = tx ? cents(tx.amount - inv.amount) : 0
  const dateDelta = tx ? diffDays(tx.date, inv.dueDate) : 0
  const hasRef = tx?.description.includes('INV') ?? false
  reconResults.push({
    id: `RR-${inv.id}`,
    status: inv.reconStatus as ReconResult['status'],
    invoice: inv,
    transaction: tx,
    amountDelta,
    dateDelta,
    confidence:
      inv.reconStatus === 'matched' ? (hasRef ? 0.99 : 0.91) - Math.min(0.08, Math.abs(dateDelta) * 0.004)
      : inv.reconStatus === 'amount_mismatch' ? 0.82
      : inv.reconStatus === 'duplicate' ? 0.94
      : 0,
  })
}
for (const tx of transactions) {
  if (tx.reconStatus !== 'unmatched') continue
  reconResults.push({ id: `RR-${tx.id}`, status: 'unmatched', transaction: tx, amountDelta: 0, dateDelta: 0, confidence: 0 })
}

/* ── exceptions with static example explanations ─────────────── */
const inr = (n: number) => '₹' + Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fmtDate = (iso: string) => new Date(toMs(iso)).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const sevByAmount = (n: number): Severity => (n >= 250000 ? 'high' : n >= 60000 ? 'medium' : 'low')

export const exceptions: ExceptionItem[] = []
let exSeq = 0
const exId = () => `EX-${String(++exSeq).padStart(4, '0')}`

for (const r of reconResults) {
  const inv = r.invoice
  const tx = r.transaction
  if (r.status === 'amount_mismatch' && inv && tx) {
    const reason = mismatchReason.get(inv.id)!
    const d = Math.abs(reason.delta)
    const explanations: Record<MismatchKind, [string, string, string[]]> = {
      discount: [
        `The payment of ${inr(tx.amount)} on ${fmtDate(tx.date)} references ${inv.number} but is ${inr(d)} below the invoiced ${inr(inv.amount)}. The difference is exactly 2.00% — consistent with the 2/10 Net 30 early-payment discount in ${inv.vendor}'s terms. No credit memo is on file to support the deduction.`,
        'Request a credit memo from the vendor, or post the discount to 4910 · Purchase discounts.',
        ['Difference = 2.00% of invoice', 'Vendor terms: 2/10 Net 30', 'Invoice reference present in bank line'],
      ],
      fee: [
        `${inv.vendor} received ${inr(tx.amount)} against ${inv.number} (${inr(inv.amount)}). The ${inr(d)} shortfall matches a typical outgoing wire or intermediary bank fee and appears as a round amount, which is uncommon for commercial pricing differences.`,
        'Post the difference to 6120 · Bank charges and mark the invoice settled.',
        [`Round difference of ${inr(d)}`, 'Payment method: wire', 'Same-day value date'],
      ],
      fx: [
        `The settled amount of ${inr(tx.amount)} differs from the invoice by ${inr(d)} (${((d / inv.amount) * 100).toFixed(2)}%). The variance falls within the historical FX conversion range for this vendor's cross-border payments.`,
        'Record an FX variance to 7810 · Realized FX gain/loss.',
        [`Variance ${((d / inv.amount) * 100).toFixed(2)}% (< 2%)`, 'Cross-border payment rail', 'Non-round difference'],
      ],
      partial: [
        `Only ${inr(tx.amount)} of ${inr(inv.amount)} has been paid against ${inv.number} — ${Math.round((tx.amount / inv.amount) * 100)}% of the total. The invoice is marked disputed, which suggests a deliberate partial payment pending resolution.`,
        'Keep the remaining balance open and attach the dispute note to the invoice.',
        [`Paid ${Math.round((tx.amount / inv.amount) * 100)}% of invoice`, 'Invoice status: disputed', 'Reference matches invoice'],
      ],
    }
    const [explanation, suggestedAction, signals] = explanations[reason.kind]
    exceptions.push({
      id: exId(), type: 'amount_mismatch', severity: d >= 10000 ? 'high' : d >= 2500 ? 'medium' : 'low',
      title: `${inr(d)} short on ${inv.number}`, amount: d, detectedAt: tx.date, invoice: inv, transaction: tx,
      explanation, suggestedAction, signals,
    })
  } else if (r.status === 'missing_payment' && inv) {
    const days = diffDays(DEMO_TODAY, inv.dueDate)
    const lastPaid = transactions.find((t) => t.counterparty === inv.vendor && t.reconStatus === 'matched')
    exceptions.push({
      id: exId(), type: 'missing_payment', severity: days > 45 ? 'high' : sevByAmount(inv.amount),
      title: `No payment for ${inv.number}`, amount: inv.amount, detectedAt: addDays(inv.dueDate, 1), invoice: inv,
      explanation: `${inv.number} from ${inv.vendor} (${inr(inv.amount)}) was due on ${fmtDate(inv.dueDate)} and is now ${days} days overdue. No bank debit within ±2% of the amount to this vendor was found in the statement period.${lastPaid ? ` The most recent payment to ${inv.vendor} was ${inr(lastPaid.amount)} on ${fmtDate(lastPaid.date)}, against a different invoice.` : ''}`,
      suggestedAction: 'Confirm the invoice was approved for payment and schedule it in the next payment run.',
      signals: [`${days} days past due`, 'No candidate bank line ±2%', `Terms: ${inv.terms}`],
    })
  } else if (r.status === 'duplicate' && inv) {
    const original = getInvoice(inv.duplicateOf)
    exceptions.push({
      id: exId(), type: 'duplicate_invoice', severity: sevByAmount(inv.amount),
      title: `Possible duplicate of ${original?.number ?? 'an existing invoice'}`, amount: inv.amount, detectedAt: inv.issueDate,
      invoice: inv, relatedInvoice: original, transaction: getTransaction(original?.transactionId),
      explanation: `${inv.number} has the same vendor, amount (${inr(inv.amount)}) and line items as ${original?.number}, issued ${original ? diffDays(inv.issueDate, original.issueDate) : 'a few'} days earlier. The original has already been paid${original?.transactionId ? ` via ${getTransaction(original.transactionId)?.reference}` : ''}. ${inv.number.endsWith('-R') ? 'The "-R" suffix indicates a vendor re-submission.' : 'The sequential invoice number suggests the vendor re-issued the document.'}`,
      suggestedAction: 'Hold the duplicate from payment and request the vendor void it.',
      signals: ['Identical amount and line items', 'Same vendor & PO', 'Original already settled'],
    })
  } else if (r.status === 'unmatched' && tx) {
    const isCredit = tx.direction === 'credit'
    const knownVendor = vendors.some((v) => v.name === tx.counterparty)
    exceptions.push({
      id: exId(), type: 'unmatched_transaction', severity: sevByAmount(tx.amount),
      title: `${isCredit ? 'Unidentified credit' : 'Unmatched debit'} · ${tx.counterparty}`, amount: tx.amount, detectedAt: tx.date, transaction: tx,
      explanation: isCredit
        ? `A ${inr(tx.amount)} credit on ${fmtDate(tx.date)} ("${tx.description}") has no corresponding receivable or refund request. ${tx.description.includes('REFUND') ? 'The descriptor indicates a vendor refund, which may relate to a previously disputed invoice.' : 'The originator could not be resolved from the descriptor.'}`
        : `The ${inr(tx.amount)} debit on ${fmtDate(tx.date)} ("${tx.description}") does not reference an invoice${knownVendor ? `, although ${tx.counterparty} is in the vendor master. No open invoice from this vendor carries the same amount.` : ' and the counterparty is not in the vendor master — likely a card or tax payment that needs a receipt.'}`,
      suggestedAction: isCredit ? 'Identify the originator and apply the credit, or book as a suspense receipt.' : knownVendor ? 'Ask the vendor for the related invoice or check for an unrecorded bill.' : 'Attach a receipt and code the expense directly.',
      signals: [isCredit ? 'Credit without receivable' : 'No invoice reference', knownVendor ? 'Known vendor' : 'Counterparty not in vendor master', tx.account],
    })
  }
}
exceptions.sort((a, b) => (a.detectedAt < b.detectedAt ? 1 : -1))

/* ── processing history ─────────────────────────────────────── */
export const runs: ReconRun[] = Array.from({ length: 12 }, (_, i) => {
  const startedAt = addDays(DEMO_TODAY, -i * 14 - int(0, 3))
  const records = int(180, 420)
  const matched = Math.round(records * between(0.86, 0.97))
  const month = new Date(toMs(startedAt)).toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' }).toLowerCase()
  return {
    id: `RUN-${String(212 - i)}`,
    startedAt,
    invoiceFile: `ap_invoices_${month}_${startedAt.slice(8)}.csv`,
    statementFile: pick([`operating_4821_${month}.csv`, `stmt_4821_${month}.xlsx`, `bank_statement_${month}.pdf`]),
    records,
    matched,
    exceptions: records - matched,
    durationSec: int(18, 96),
    runBy: pick(['Maya Okafor', 'Daniel Reyes', 'Scheduled', 'Scheduled', 'Priya Nair']),
  }
})

export const notifications: NotificationItem[] = [
  { id: 'N1', title: 'Reconciliation run completed', body: 'RUN-212 · 94.1% matched, 21 exceptions to review.', at: '2026-12-16T08:42:00Z', to: '/app/reconciliation', unread: true },
  { id: 'N2', title: 'High-severity exception', body: 'Missing payment on a ₹6,24,800.00 invoice past 45 days.', at: '2026-12-16T07:10:00Z', to: '/app/exceptions', unread: true },
  { id: 'N3', title: 'Duplicate held', body: 'A re-submitted Northwind Logistics invoice was held from payment.', at: '2026-12-15T16:25:00Z', to: '/app/exceptions', unread: true },
  { id: 'N4', title: 'Monthly report ready', body: 'November close summary is available to export.', at: '2026-12-01T09:00:00Z', to: '/app/reports', unread: false },
]
