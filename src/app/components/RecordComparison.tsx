import { ArrowLeftRight, ArrowUpRight, CheckCircle2, Copy, TriangleAlert } from 'lucide-react'
import type { Invoice, ReconStatus, Transaction } from '../../data/types'
import { cn, date, money, pct, signedMoney } from '../../lib/format'
import { ReconPill } from '../../components/ui/Status'
import { GlassSurface } from '../../components/ui/GlassSurface'

export function RecordComparison({
  invoice,
  transaction,
  relatedInvoice,
  status,
  amountDelta = 0,
  dateDelta = 0,
  confidence,
  onOpenInvoice,
  onOpenTransaction,
}: {
  invoice?: Invoice
  transaction?: Transaction
  relatedInvoice?: Invoice
  status: ReconStatus
  amountDelta?: number
  dateDelta?: number
  confidence?: number
  onOpenInvoice?: (id: string) => void
  onOpenTransaction?: (id: string) => void
}) {
  const hasAmountDiff = Math.abs(amountDelta) > 0.005
  const hasDateDiff = dateDelta !== 0

  return (
    <div className="space-y-4">
      {/* Dark Glass Alignment Telemetry Bar */}
      <GlassSurface variant="dark" interactive className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <ReconPill status={status} />
          {confidence !== undefined && confidence > 0 && (
            <span className="tnum font-mono text-[11.5px] text-silver">Confidence {pct(confidence, 0)}</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
          {invoice && transaction ? (
            <>
              <span className={cn('tnum font-mono', hasAmountDiff ? 'font-medium text-[#f0b468]' : 'text-ice')}>
                Amount Δ {hasAmountDiff ? signedMoney(amountDelta) : '₹0.00'}
              </span>
              <span className="hidden text-warm/25 min-[440px]:inline" aria-hidden>
                ·
              </span>
              <span className="tnum font-mono text-silver">
                Timing {hasDateDiff ? `${dateDelta > 0 ? `+${dateDelta}` : dateDelta}d vs due` : 'On due date'}
              </span>
            </>
          ) : status === 'duplicate' && relatedInvoice ? (
            <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-ice">
              <Copy size={13} aria-hidden />
              HELD · Matches {relatedInvoice.number}
            </span>
          ) : status === 'missing_payment' ? (
            <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-[#f08b82]">
              <TriangleAlert size={13} aria-hidden />
              URGENT · No corresponding bank line
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-silver">
              <ArrowLeftRight size={13} aria-hidden />
              REVIEW · No matching invoice on file
            </span>
          )}
        </div>
      </GlassSurface>

      {/* Side-by-side record cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {/* Invoice side */}
        <GlassSurface variant="ledger" className="flex flex-col justify-between p-4">
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
              <span className="eyebrow text-ink-3">Invoice record</span>
              {invoice && onOpenInvoice && (
                <button
                  onClick={() => onOpenInvoice(invoice.id)}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-accent hover:text-accent-2 focus-ring"
                >
                  Open <ArrowUpRight size={13} aria-hidden />
                </button>
              )}
            </div>
            {invoice ? (
              <div className="mt-3.5 space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-[13.5px] font-semibold text-ink">{invoice.number}</span>
                  <span className="tnum text-[17px] font-semibold tracking-[-0.02em] text-ink">{money(invoice.amount)}</span>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[12.5px]">
                  <div>
                    <dt className="text-ink-3">Vendor</dt>
                    <dd className="truncate font-medium text-ink">{invoice.vendor}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-3">Terms</dt>
                    <dd className="text-ink">{invoice.terms}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-3">Issued</dt>
                    <dd className="tnum text-ink">{date(invoice.issueDate)}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-3">Due date</dt>
                    <dd className="tnum text-ink">{date(invoice.dueDate)}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-3">PO Number</dt>
                    <dd className="font-mono text-ink-2">{invoice.poNumber}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-3">Category</dt>
                    <dd className="text-ink-2">{invoice.category}</dd>
                  </div>
                </dl>
              </div>
            ) : (
              <div className="py-10 text-center">
                <p className="text-[13px] font-medium text-ink-2">Missing invoice</p>
                <p className="mt-1 text-[12px] text-ink-3">No invoice in the payables ledger matches this bank entry.</p>
              </div>
            )}
          </div>
          {invoice && status === 'matched' && (
            <div className="mt-4 flex items-center gap-1.5 border-t border-line pt-2.5 text-[12px] text-ok">
              <CheckCircle2 size={13} aria-hidden />
              Exact amount & vendor alignment
            </div>
          )}
        </GlassSurface>

        {/* Bank transaction side */}
        <GlassSurface variant="ledger" className="flex flex-col justify-between p-4">
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5">
              <span className="eyebrow text-ink-3">Bank statement line</span>
              {transaction && onOpenTransaction && (
                <button
                  onClick={() => onOpenTransaction(transaction.id)}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-accent hover:text-accent-2 focus-ring"
                >
                  Open <ArrowUpRight size={13} aria-hidden />
                </button>
              )}
            </div>
            {transaction ? (
              <div className="mt-3.5 space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-[13.5px] font-semibold text-ink">{transaction.reference}</span>
                  <span className={cn('tnum text-[17px] font-semibold tracking-[-0.02em]', hasAmountDiff ? 'text-warn' : 'text-ink')}>
                    {money(transaction.amount)}
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[12.5px]">
                  <div>
                    <dt className="text-ink-3">Counterparty</dt>
                    <dd className="truncate font-medium text-ink">{transaction.counterparty}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-3">Direction</dt>
                    <dd className="capitalize text-ink">{transaction.direction}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-3">Value date</dt>
                    <dd className="tnum text-ink">{date(transaction.date)}</dd>
                  </div>
                  <div>
                    <dt className="text-ink-3">Account</dt>
                    <dd className="text-ink-2">{transaction.account}</dd>
                  </div>
                </dl>
                <div className="rounded-[6px] border border-line bg-paper px-2.5 py-2 font-mono text-[11.5px] text-ink-2">
                  {transaction.description}
                </div>
              </div>
            ) : (
              <div className="py-10 text-center">
                <p className="text-[13px] font-medium text-ink-2">
                  {status === 'duplicate' ? 'Duplicate held from payment' : 'No payment settled'}
                </p>
                <p className="mt-1 text-[12px] text-ink-3">
                  {status === 'duplicate' && relatedInvoice
                    ? `Original ${relatedInvoice.number} was already paid; this re-submission has no bank line.`
                    : 'No outgoing debit within tolerance was found in the statement window.'}
                </p>
              </div>
            )}
          </div>
          {hasAmountDiff && invoice && transaction && (
            <div className="mt-4 flex items-center justify-between border-t border-line pt-2.5 text-[12px] text-warn">
              <span>Discrepancy detected</span>
              <span className="tnum font-mono font-medium">{signedMoney(amountDelta)}</span>
            </div>
          )}
        </GlassSurface>
      </div>
    </div>
  )
}
