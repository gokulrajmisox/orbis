import { ArrowUpRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { getInvoice } from '../../data/mock/dataset'
import type { Transaction } from '../../data/types'
import { cn, date, money } from '../../lib/format'
import { Button } from '../../components/ui/Button'
import { Drawer } from '../../components/ui/Overlay'
import { Facts } from '../../components/ui/Primitives'
import { ReconPill } from '../../components/ui/Status'

export function TransactionDrawer({ transaction, onClose }: { transaction?: Transaction; onClose: () => void }) {
  const navigate = useNavigate()
  const inv = transaction ? getInvoice(transaction.invoiceId) : undefined

  return (
    <Drawer
      open={!!transaction}
      onClose={onClose}
      eyebrow={transaction ? `Bank transaction · ${transaction.id}` : undefined}
      title={transaction?.reference ?? ''}
      footer={
        transaction && (
          <>
            {inv && (
              <Button
                variant="secondary"
                size="sm"
                iconRight={<ArrowUpRight />}
                onClick={() => {
                  onClose()
                  navigate(`/app/invoices?open=${inv.id}`)
                }}
              >
                View invoice
              </Button>
            )}
            <Button variant="primary" size="sm" onClick={onClose}>
              Done
            </Button>
          </>
        )
      }
    >
      {transaction && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
            <div>
              <p className="text-[14px] font-medium text-ink">{transaction.counterparty}</p>
              <div className="mt-2 flex items-center gap-2">
                <ReconPill status={transaction.reconStatus} />
                <span className="rounded-full bg-paper-2 px-2.5 py-0.5 text-[11.5px] font-medium capitalize text-ink-2">{transaction.direction}</span>
              </div>
            </div>
            <div className="text-right">
              <p className="eyebrow text-ink-3">Amount</p>
              <p className={cn('tnum mt-1 text-[24px] font-semibold tracking-[-0.03em]', transaction.direction === 'credit' ? 'text-ok' : 'text-ink')}>
                {transaction.direction === 'credit' ? '+' : ''}
                {money(transaction.amount)}
              </p>
            </div>
          </div>

          <Facts
            items={[
              ['Value date', <span key="Value date" className="tnum">{date(transaction.date)}</span>],
              ['Account', transaction.account],
              ['Direction', <span key="Direction" className="capitalize">{transaction.direction}</span>],
              ['Currency', transaction.currency],
            ]}
          />

          <div>
            <p className="eyebrow mb-2 text-ink-3">Raw bank descriptor</p>
            <div className="rounded-[8px] border border-line bg-paper px-3.5 py-3 font-mono text-[12px] leading-relaxed text-ink">
              {transaction.description}
            </div>
          </div>

          {inv ? (
            <div className="rounded-[9px] border border-line bg-paper/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow text-ink-3">Linked invoice</span>
                <span className="tnum font-mono text-[11.5px] text-ink-3">Due {date(inv.dueDate)}</span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-3">
                <span className="font-mono text-[13px] font-medium text-ink">{inv.number}</span>
                <span className="tnum font-semibold text-ink">{money(inv.amount)}</span>
              </div>
              <p className="mt-1 text-[12.5px] text-ink-3">{inv.vendor} · {inv.terms}</p>
            </div>
          ) : (
            <div className="rounded-[9px] border border-dashed border-line-2 bg-paper/40 p-4 text-[13px] text-ink-3">
              No invoice in the payables ledger is linked to this statement entry.
            </div>
          )}
        </div>
      )}
    </Drawer>
  )
}
