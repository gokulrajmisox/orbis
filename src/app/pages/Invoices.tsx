import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download } from 'lucide-react'
import { vendors } from '../../data/mock/dataset'
import type { Invoice, InvoiceStatus } from '../../data/types'
import { downloadCsv } from '../../lib/csv'
import { date, integer, money } from '../../lib/format'
import { useDebounced, useResource, useTable } from '../../lib/hooks'
import { repository } from '../../services/repository'
import { toast } from '../../state/review'
import { Button } from '../../components/ui/Button'
import { Segmented, Select } from '../../components/ui/Menus'
import { EmptyState, ErrorState, Panel } from '../../components/ui/Primitives'
import { GlassSurface } from '../../components/ui/GlassSurface'
import { PageHeader } from '../components/PageHeader'
import { InvoicePill, ReconPill } from '../../components/ui/Status'
import { DataTable, Pagination, SearchField, type Column } from '../../components/ui/Table'
import { InvoiceDrawer } from '../components/InvoiceDrawer'

type StatusTab = 'all' | InvoiceStatus

export default function Invoices() {
  const [params, setParams] = useSearchParams()
  const { data, loading, error, reload } = useResource(repository.getInvoices)
  const [status, setStatus] = useState<StatusTab>('all')
  const [vendor, setVendor] = useState<string>('all')
  const [search, setSearch] = useState('')
  const dq = useDebounced(search, 160)
  const [openInv, setOpenInv] = useState<Invoice | undefined>(undefined)

  useEffect(() => {
    const id = params.get('open')
    if (id && data) {
      const found = data.find((i) => i.id === id)
      if (found) setOpenInv(found)
    }
  }, [params, data])

  const closeDrawer = () => {
    setOpenInv(undefined)
    if (params.has('open')) {
      const next = new URLSearchParams(params)
      next.delete('open')
      setParams(next, { replace: true })
    }
  }

  const summary = useMemo(() => {
    const list = data ?? []
    const sum = (fn: (i: Invoice) => boolean) => list.filter(fn).reduce((s, i) => s + i.amount, 0)
    return {
      total: sum(() => true),
      open: sum((i) => i.status === 'open'),
      overdue: sum((i) => i.status === 'overdue'),
      paid: sum((i) => i.status === 'paid'),
    }
  }, [data])

  const counts = useMemo(() => {
    const list = data ?? []
    return {
      all: list.length,
      open: list.filter((i) => i.status === 'open').length,
      paid: list.filter((i) => i.status === 'paid').length,
      overdue: list.filter((i) => i.status === 'overdue').length,
      disputed: list.filter((i) => i.status === 'disputed').length,
    }
  }, [data])

  const table = useTable<Invoice>({
    rows: data ?? [],
    search: dq,
    searchFields: (i) => `${i.number} ${i.vendor} ${i.poNumber} ${i.category}`,
    filter: (i) => (status === 'all' || i.status === status) && (vendor === 'all' || i.vendorId === vendor),
    filterKey: `${status}|${vendor}`,
    sorters: {
      number: (i) => i.number,
      vendor: (i) => i.vendor,
      issueDate: (i) => i.issueDate,
      dueDate: (i) => i.dueDate,
      amount: (i) => i.amount,
      status: (i) => i.status,
    },
    initialSort: { key: 'issueDate', dir: 'desc' },
    pageSize: 14,
  })

  const exportCsv = () => {
    downloadCsv('orbis-invoices-sample.csv', table.all, [
      { header: 'Invoice #', value: (i) => i.number },
      { header: 'Vendor', value: (i) => i.vendor },
      { header: 'PO Number', value: (i) => i.poNumber },
      { header: 'Issue Date', value: (i) => i.issueDate },
      { header: 'Due Date', value: (i) => i.dueDate },
      { header: 'Amount', value: (i) => i.amount },
      { header: 'Status', value: (i) => i.status },
      { header: 'Reconciliation', value: (i) => i.reconStatus },
    ])
    toast({ title: 'Exported invoices CSV', body: `${integer(table.all.length)} sample rows downloaded.` })
  }

  const columns: Column<Invoice>[] = [
    {
      key: 'number',
      header: 'Invoice #',
      sortable: true,
      cell: (i) => <span className="font-mono text-[12.5px] font-medium text-ink">{i.number}</span>,
    },
    {
      key: 'vendor',
      header: 'Vendor',
      sortable: true,
      cell: (i) => (
        <div>
          <p className="max-w-[210px] truncate font-medium text-ink">{i.vendor}</p>
          <p className="text-[11.5px] text-ink-3">{i.category}</p>
        </div>
      ),
    },
    {
      key: 'issueDate',
      header: 'Issued',
      sortable: true,
      cell: (i) => <span className="tnum text-ink-3">{date(i.issueDate)}</span>,
    },
    {
      key: 'dueDate',
      header: 'Due',
      sortable: true,
      cell: (i) => <span className="tnum text-ink-2">{date(i.dueDate)}</span>,
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      sortable: true,
      cell: (i) => <span className="tnum font-medium text-ink">{money(i.amount)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      cell: (i) => <InvoicePill status={i.status} />,
    },
    {
      key: 'recon',
      header: 'Reconciliation',
      cell: (i) => <ReconPill status={i.reconStatus} />,
    },
  ]

  if (error) return <ErrorState message={error} onRetry={reload} />

  return (
    <div className="space-y-5">
      <PageHeader
        index="04"
        section="Invoices"
        title="Payables"
        accent="ledger."
        subtitle="Inspect vendor bills, payment terms, line items, and reconciliation states."
        actions={
          <Button variant="secondary" size="sm" icon={<Download />} onClick={exportCsv}>
            Export CSV
          </Button>
        }
      />
      {/* Compact summary strip */}
      <div className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-2 lg:grid-cols-4">
        {[
          ['Total invoiced', money(summary.total)],
          ['Paid', money(summary.paid)],
          ['Open', money(summary.open)],
          ['Overdue', money(summary.overdue)],
        ].map(([label, val]) => (
          <GlassSurface key={label} variant="primary" interactive className="min-w-0 p-4">
            <span className="eyebrow text-ink-3">{label}</span>
            <p className="tnum mt-2 text-[18px] font-semibold tracking-[-0.025em] text-ink sm:text-[20px]">{loading ? '—' : val}</p>
          </GlassSurface>
        ))}
      </div>

      <Panel
        title="Payables ledger"
        meta={`${integer(table.total)} invoices`}
        actions={
          <Button variant="secondary" size="sm" icon={<Download />} onClick={exportCsv}>
            Export CSV
          </Button>
        }
      >
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 lg:flex-row lg:items-center lg:justify-between sm:px-5">
          <Segmented<StatusTab>
            label="Filter invoice status"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'all', label: 'All', count: counts.all },
              { value: 'open', label: 'Open', count: counts.open },
              { value: 'paid', label: 'Paid', count: counts.paid },
              { value: 'overdue', label: 'Overdue', count: counts.overdue },
              { value: 'disputed', label: 'Disputed', count: counts.disputed },
            ]}
          />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Select
              label="Vendor"
              value={vendor}
              onChange={setVendor}
              className="w-full sm:w-[220px]"
              options={[{ value: 'all', label: 'All vendors' }, ...vendors.map((v) => ({ value: v.id, label: v.name }))]}
            />
            <SearchField value={search} onChange={setSearch} placeholder="Invoice # or PO…" className="w-full sm:w-[210px]" />
          </div>
        </div>

        <DataTable
          caption="Invoices"
          columns={columns}
          rows={table.rows}
          rowKey={(i) => i.id}
          sort={table.sort}
          onSort={table.toggleSort}
          onRowClick={setOpenInv}
          selectedKey={openInv?.id}
          loading={loading}
          empty={
            <EmptyState
              title="No matching invoices"
              body="Adjust your vendor or status filters to see all sample invoices."
              action={
                <Button
                  size="sm"
                  onClick={() => {
                    setStatus('all')
                    setVendor('all')
                    setSearch('')
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          }
          mobileRow={(i) => (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-[12.5px] font-medium text-ink">{i.number}</p>
                <p className="mt-0.5 truncate text-[12.5px] text-ink-3">{i.vendor}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="tnum text-[13px] font-medium text-ink">{money(i.amount)}</p>
                <div className="mt-1">
                  <InvoicePill status={i.status} />
                </div>
              </div>
            </div>
          )}
        />

        <Pagination page={table.page} pageCount={table.pageCount} total={table.total} pageSize={table.pageSize} onPage={table.setPage} noun="invoices" />
      </Panel>

      <InvoiceDrawer invoice={openInv} onClose={closeDrawer} />
    </div>
  )
}
