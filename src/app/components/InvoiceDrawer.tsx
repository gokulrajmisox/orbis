import { ArrowUpRight, Copy } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { getInvoice, getTransaction } from '../../data/mock/dataset'
import type { Invoice } from '../../data/types'
import { date, money } from '../../lib/format'
import { Button } from '../../components/ui/Button'
import { Drawer } from '../../components/ui/Overlay'
import { Facts } from '../../components/ui/Primitives'
import { InvoicePill, ReconPill } from '../../components/ui/Status'

export function InvoiceDrawer({ invoice, onClose }: { invoice?: Invoice; onClose: () => void }) {
  const navigate = useNavigate()
  const tx = invoice ? getTransaction(invoice.transactionId) : undefined
  const original = invoice?.duplicateOf ? getInvoice(invoice.duplicateOf) : undefined

  return (
    <Drawer
      open={!!invoice}
      onClose={onClose}
      eyebrow={invoice ? `Invoice · ${invoice.id}` : undefined}
      title={invoice?.number ?? ''}
      footer={
        invoice && (
          <>
            {tx && (
              <Button
                variant="secondary"
                size="sm"
                iconRight={<ArrowUpRight />}
                onClick={() => {
                  onClose()
                  navigate(`/app/transactions?open=${tx.id}`)
                }}
              >
                View bank transaction
              </Button>
            )}
            <Button variant="primary" size="sm" onClick={onClose}>
              Done
            </Button>
          </>
        )
      }
    >
      {invoice && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
            <div>
              <p className="text-[14px] font-medium text-ink">{invoice.vendor}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <InvoicePill status={invoice.status} />
                <ReconPill status={invoice.reconStatus} />
              </div>
            </div>
            <div className="text-right">
              <p className="eyebrow text-ink-3">Total</p>
              <p className="tnum mt-1 text-[24px] font-semibold tracking-[-0.03em] text-ink">{money(invoice.amount)}</p>
            </div>
          </div>

          {original && (
            <div className="flex items-start gap-3 rounded-[9px] border border-dup/25 bg-dup-soft/60 p-3.5 text-[13px] text-ink">
              <Copy size={16} className="mt-0.5 shrink-0 text-dup" aria-hidden />
              <div>
                <p className="font-medium">Possible duplicate of {original.number}</p>
                <p className="mt-0.5 text-[12.5px] text-ink-2">
                  Issued {date(original.issueDate)} for {money(original.amount)}. Held from payment pending review.
                </p>
              </div>
            </div>
          )}

          <Facts
            items={[
              ['Issue date', <span key="Issue date" className="tnum">{date(invoice.issueDate)}</span>],
              ['Due date', <span key="Due date" className="tnum">{date(invoice.dueDate)}</span>],
              ['Terms', invoice.terms],
              ['PO number', <span key="PO number" className="font-mono">{invoice.poNumber}</span>],
              ['Category', invoice.category],
              ['Currency', invoice.currency],
            ]}
          />

          <div>
            <h3 className="eyebrow mb-2.5 text-ink-3">Line items</h3>
            <div className="overflow-hidden rounded-[8px] border border-line">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr className="border-b border-line bg-paper/70 text-ink-3">
                    <th className="px-3 py-2 text-left font-mono text-[10px] font-normal uppercase tracking-[0.12em]">Description</th>
                    <th className="px-3 py-2 text-right font-mono text-[10px] font-normal uppercase tracking-[0.12em]">Qty</th>
                    <th className="px-3 py-2 text-right font-mono text-[10px] font-normal uppercase tracking-[0.12em]">Unit</th>
                    <th className="px-3 py-2 text-right font-mono text-[10px] font-normal uppercase tracking-[0.12em]">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {invoice.lineItems.map((item, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2.5 text-ink">{item.description}</td>
                      <td className="tnum px-3 py-2.5 text-right text-ink-3">{item.quantity}</td>
                      <td className="tnum px-3 py-2.5 text-right text-ink-3">{money(item.unitPrice)}</td>
                      <td className="tnum px-3 py-2.5 text-right font-medium text-ink">{money(item.quantity * item.unitPrice)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line bg-paper/50">
                    <td colSpan={3} className="px-3 py-2.5 text-right text-[12px] font-medium text-ink-2">
                      Invoice total
                    </td>
                    <td className="tnum px-3 py-2.5 text-right font-semibold text-ink">{money(invoice.amount)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {tx && (
            <div className="rounded-[9px] border border-line bg-paper/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow text-ink-3">Matched bank entry</span>
                <span className="tnum font-mono text-[11.5px] text-ink-3">{date(tx.date)}</span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-3">
                <span className="font-mono text-[13px] font-medium text-ink">{tx.reference}</span>
                <span className="tnum font-semibold text-ink">{money(tx.amount)}</span>
              </div>
              <p className="mt-1.5 font-mono text-[11.5px] text-ink-3">{tx.description}</p>
            </div>
          )}
        </div>
      )}
    </Drawer>
  )
}
