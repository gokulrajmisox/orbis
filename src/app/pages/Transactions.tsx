import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Download } from 'lucide-react'
import { getInvoice } from '../../data/mock/dataset'
import type { Direction, ReconStatus, Transaction } from '../../data/types'
import { downloadCsv } from '../../lib/csv'
import { cn, date, integer, money } from '../../lib/format'
import { useDebounced, useResource, useTable } from '../../lib/hooks'
import { repository } from '../../services/repository'
import { toast } from '../../state/review'
import { Button } from '../../components/ui/Button'
import { Segmented, Select } from '../../components/ui/Menus'
import { EmptyState, ErrorState, Panel } from '../../components/ui/Primitives'
import { GlassSurface } from '../../components/ui/GlassSurface'
import { PageHeader } from '../components/PageHeader'
import { ReconPill } from '../../components/ui/Status'
import { DataTable, Pagination, SearchField, type Column } from '../../components/ui/Table'
import { TransactionDrawer } from '../components/TransactionDrawer'

type ReconTab = 'all' | 'matched' | 'unmatched' | 'amount_mismatch'

export default function Transactions() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { data, loading, error, reload } = useResource(repository.getTransactions)
  const [status, setStatus] = useState<ReconTab>(() => {
    const p = params.get('status')
    return p === 'matched' || p === 'unmatched' || p === 'amount_mismatch' ? p : 'all'
  })
  const [direction, setDirection] = useState<'all' | Direction>('all')
  const [account, setAccount] = useState<string>('all')
  const [search, setSearch] = useState('')
  const dq = useDebounced(search, 160)
  const [openTx, setOpenTx] = useState<Transaction | undefined>(undefined)

  useEffect(() => {
    const id = params.get('open')
    if (id && data) {
      const found = data.find((t) => t.id === id)
      if (found) setOpenTx(found)
    }
  }, [params, data])

  const closeDrawer = () => {
    setOpenTx(undefined)
    if (params.has('open')) {
      const next = new URLSearchParams(params)
      next.delete('open')
      setParams(next, { replace: true })
    }
  }

  const summary = useMemo(() => {
    const list = data ?? []
    return {
      debits: list.filter((t) => t.direction === 'debit').reduce((s, t) => s + t.amount, 0),
      credits: list.filter((t) => t.direction === 'credit').reduce((s, t) => s + t.amount, 0),
      matched: list.filter((t) => t.reconStatus === 'matched').length,
      unmatched: list.filter((t) => t.reconStatus === 'unmatched').length,
    }
  }, [data])

  const counts = useMemo(() => {
    const list = data ?? []
    return {
      all: list.length,
      matched: list.filter((t) => t.reconStatus === 'matched').length,
      unmatched: list.filter((t) => t.reconStatus === 'unmatched').length,
      amount_mismatch: list.filter((t) => t.reconStatus === 'amount_mismatch').length,
    }
  }, [data])

  const table = useTable<Transaction>({
    rows: data ?? [],
    search: dq,
    searchFields: (t) => `${t.reference} ${t.description} ${t.counterparty} ${t.account}`,
    filter: (t) =>
      (status === 'all' || t.reconStatus === (status as ReconStatus)) &&
      (direction === 'all' || t.direction === direction) &&
      (account === 'all' || t.account === account),
    filterKey: `${status}|${direction}|${account}`,
    sorters: {
      reference: (t) => t.reference,
      date: (t) => t.date,
      counterparty: (t) => t.counterparty,
      amount: (t) => t.amount,
      status: (t) => t.reconStatus,
    },
    initialSort: { key: 'date', dir: 'desc' },
    pageSize: 14,
  })

  const exportCsv = () => {
    downloadCsv('orbis-transactions-sample.csv', table.all, [
      { header: 'Reference', value: (t) => t.reference },
      { header: 'Date', value: (t) => t.date },
      { header: 'Counterparty', value: (t) => t.counterparty },
      { header: 'Description', value: (t) => t.description },
      { header: 'Direction', value: (t) => t.direction },
      { header: 'Amount', value: (t) => t.amount },
      { header: 'Account', value: (t) => t.account },
      { header: 'Status', value: (t) => t.reconStatus },
    ])
    toast({ title: 'Exported transactions CSV', body: `${integer(table.all.length)} sample rows downloaded.` })
  }

  const columns: Column<Transaction>[] = [
    {
      key: 'reference',
      header: 'Reference',
      sortable: true,
      cell: (t) => <span className="font-mono text-[12.5px] font-medium text-ink">{t.reference}</span>,
    },
    {
      key: 'date',
      header: 'Date',
      sortable: true,
      cell: (t) => <span className="tnum text-ink-3">{date(t.date)}</span>,
    },
    {
      key: 'counterparty',
      header: 'Description',
      sortable: true,
      cell: (t) => (
        <div className="max-w-[260px]">
          <p className="truncate font-medium text-ink">{t.counterparty}</p>
          <p className="truncate font-mono text-[11px] text-ink-3">{t.description}</p>
        </div>
      ),
    },
    {
      key: 'direction',
      header: 'Type',
      cell: (t) => <span className="capitalize text-ink-2">{t.direction}</span>,
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      sortable: true,
      cell: (t) => (
        <span className={cn('tnum font-medium', t.direction === 'credit' ? 'text-ok' : 'text-ink')}>
          {t.direction === 'credit' ? '+' : ''}
          {money(t.amount)}
        </span>
      ),
    },
    {
      key: 'invoice',
      header: 'Matching invoice',
      cell: (t) => {
        const inv = getInvoice(t.invoiceId)
        return inv ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              navigate(`/app/invoices?open=${inv.id}`)
            }}
            className="font-mono text-[12px] text-accent hover:underline focus-ring"
          >
            {inv.number}
          </button>
        ) : (
          <span className="text-ink-4">—</span>
        )
      },
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      cell: (t) => <ReconPill status={t.reconStatus} />,
    },
  ]

  if (error) return <ErrorState message={error} onRetry={reload} />

  return (
    <div className="space-y-5">
      <PageHeader
        index="05"
        section="Transactions"
        title="Cash"
        accent="statement."
        subtitle="Operating and payables bank lines mapped against the invoice ledger."
        actions={
          <Button variant="secondary" size="sm" icon={<Download />} onClick={exportCsv}>
            Export CSV
          </Button>
        }
      />
      <div className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-2 lg:grid-cols-4">
        {[
          ['Total debits', money(summary.debits)],
          ['Total credits', money(summary.credits)],
          ['Matched lines', integer(summary.matched)],
          ['Unmatched lines', integer(summary.unmatched)],
        ].map(([label, val]) => (
          <GlassSurface key={label} variant="primary" interactive className="min-w-0 p-4">
            <span className="eyebrow text-ink-3">{label}</span>
            <p className="tnum mt-2 text-[18px] font-semibold tracking-[-0.025em] text-ink sm:text-[20px]">{loading ? '—' : val}</p>
          </GlassSurface>
        ))}
      </div>

      <Panel
        title="Bank statement lines"
        meta={`${integer(table.total)} entries`}
        actions={
          <Button variant="secondary" size="sm" icon={<Download />} onClick={exportCsv}>
            Export CSV
          </Button>
        }
      >
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 lg:flex-row lg:items-center lg:justify-between sm:px-5">
          <Segmented<ReconTab>
            label="Filter bank transactions"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'all', label: 'All', count: counts.all },
              { value: 'matched', label: 'Matched', count: counts.matched },
              { value: 'unmatched', label: 'Unmatched', count: counts.unmatched },
              { value: 'amount_mismatch', label: 'Mismatch', count: counts.amount_mismatch },
            ]}
          />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Select
              label="Type"
              value={direction}
              onChange={setDirection}
              className="w-full sm:w-[140px]"
              options={[
                { value: 'all', label: 'All' },
                { value: 'debit', label: 'Debit' },
                { value: 'credit', label: 'Credit' },
              ]}
            />
            <Select
              label="Account"
              value={account}
              onChange={setAccount}
              className="w-full sm:w-[180px]"
              options={[
                { value: 'all', label: 'All accounts' },
                { value: 'Operating ••4821', label: 'Operating ••4821' },
                { value: 'Payables ••0937', label: 'Payables ••0937' },
              ]}
            />
            <SearchField value={search} onChange={setSearch} placeholder="Reference or descriptor…" className="w-full sm:w-[210px]" />
          </div>
        </div>

        <DataTable
          caption="Bank transactions"
          columns={columns}
          rows={table.rows}
          rowKey={(t) => t.id}
          sort={table.sort}
          onSort={table.toggleSort}
          onRowClick={setOpenTx}
          selectedKey={openTx?.id}
          loading={loading}
          empty={
            <EmptyState
              title="No matching transactions"
              body="Clear your search or filters to view all sample statement entries."
              action={
                <Button
                  size="sm"
                  onClick={() => {
                    setStatus('all')
                    setDirection('all')
                    setAccount('all')
                    setSearch('')
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          }
          mobileRow={(t) => (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-[12.5px] font-medium text-ink">{t.reference}</p>
                <p className="mt-0.5 truncate text-[12.5px] text-ink-3">{t.counterparty}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className={cn('tnum text-[13px] font-medium', t.direction === 'credit' ? 'text-ok' : 'text-ink')}>
                  {t.direction === 'credit' ? '+' : ''}
                  {money(t.amount)}
                </p>
                <div className="mt-1">
                  <ReconPill status={t.reconStatus} />
                </div>
              </div>
            </div>
          )}
        />

        <Pagination page={table.page} pageCount={table.pageCount} total={table.total} pageSize={table.pageSize} onPage={table.setPage} noun="transactions" />
      </Panel>

      <TransactionDrawer transaction={openTx} onClose={closeDrawer} />
    </div>
  )
}
