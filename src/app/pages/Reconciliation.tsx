import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, Play, RefreshCw } from 'lucide-react'
import { getInvoice } from '../../data/mock/dataset'
import type { ReconResult, ReconStatus } from '../../data/types'
import { downloadCsv } from '../../lib/csv'
import { dateShort, money, pct, signedMoney } from '../../lib/format'
import { useDebounced, useResource, useTable } from '../../lib/hooks'
import { repository } from '../../services/repository'
import { toast } from '../../state/review'
import { Button } from '../../components/ui/Button'
import { Segmented } from '../../components/ui/Menus'
import { Drawer } from '../../components/ui/Overlay'
import { EmptyState, ErrorState, Panel } from '../../components/ui/Primitives'
import { PageHeader } from '../components/PageHeader'
import { ReconPill } from '../../components/ui/Status'
import { DataTable, Pagination, SearchField, type Column } from '../../components/ui/Table'
import { RecordComparison } from '../components/RecordComparison'
import { UploadZone, type UploadedFileState } from '../components/UploadZone'

type FilterTab = 'all' | Exclude<ReconStatus, 'pending'>

export default function Reconciliation() {
  const navigate = useNavigate()
  const { data, loading, error, reload } = useResource(repository.getReconciliation)
  const [invoiceFile, setInvoiceFile] = useState<UploadedFileState | null>(null)
  const [statementFile, setStatementFile] = useState<UploadedFileState | null>(null)
  const [running, setRunning] = useState(false)
  const [tab, setTab] = useState<FilterTab>('all')
  const [search, setSearch] = useState('')
  const dq = useDebounced(search, 160)
  const [selected, setSelected] = useState<ReconResult | null>(null)

  const pinnedRecord = useMemo(() => {
    if (selected) return selected
    return (
      data?.find((r) => r.status === 'amount_mismatch') ??
      data?.find((r) => r.status !== 'matched') ??
      data?.[0]
    )
  }, [selected, data])

  const counts = useMemo(() => {
    const rows = data ?? []
    return {
      all: rows.length,
      matched: rows.filter((r) => r.status === 'matched').length,
      amount_mismatch: rows.filter((r) => r.status === 'amount_mismatch').length,
      missing_payment: rows.filter((r) => r.status === 'missing_payment').length,
      duplicate: rows.filter((r) => r.status === 'duplicate').length,
      unmatched: rows.filter((r) => r.status === 'unmatched').length,
    }
  }, [data])

  const table = useTable<ReconResult>({
    rows: data ?? [],
    search: dq,
    searchFields: (r) =>
      [
        r.invoice?.number,
        r.invoice?.vendor,
        r.transaction?.reference,
        r.transaction?.counterparty,
        r.transaction?.description,
      ]
        .filter(Boolean)
        .join(' '),
    filter: (r) => (tab === 'all' ? true : r.status === tab),
    filterKey: tab,
    sorters: {
      record: (r) => r.invoice?.number ?? r.transaction?.reference ?? '',
      vendor: (r) => r.invoice?.vendor ?? r.transaction?.counterparty ?? '',
      invoice: (r) => r.invoice?.amount ?? 0,
      payment: (r) => r.transaction?.amount ?? 0,
      delta: (r) => Math.abs(r.amountDelta),
      status: (r) => r.status,
    },
    initialSort: { key: 'delta', dir: 'desc' },
    pageSize: 12,
  })

  const runSimulation = () => {
    setRunning(true)
    window.setTimeout(() => {
      setRunning(false)
      reload()
      toast({
        title: 'Simulated reconciliation complete',
        body: 'Displayed results come from the local ORBIS sample dataset.',
        tone: 'ok',
      })
    }, 850)
  }

  const exportCsv = () => {
    downloadCsv('orbis-reconciliation-sample.csv', table.all, [
      { header: 'Result ID', value: (r) => r.id },
      { header: 'Status', value: (r) => r.status },
      { header: 'Invoice #', value: (r) => r.invoice?.number ?? '' },
      { header: 'Vendor / Counterparty', value: (r) => r.invoice?.vendor ?? r.transaction?.counterparty ?? '' },
      { header: 'Invoice Amount', value: (r) => r.invoice?.amount ?? '' },
      { header: 'Bank Reference', value: (r) => r.transaction?.reference ?? '' },
      { header: 'Payment Amount', value: (r) => r.transaction?.amount ?? '' },
      { header: 'Amount Delta', value: (r) => r.amountDelta },
      { header: 'Confidence', value: (r) => (r.confidence ? pct(r.confidence, 0) : '') },
    ])
    toast({ title: 'Exported CSV', body: `${table.all.length} sample rows downloaded.` })
  }

  const columns: Column<ReconResult>[] = [
    {
      key: 'record',
      header: 'Invoice / Ref',
      sortable: true,
      cell: (r) => (
        <div>
          <p className="font-mono text-[12.5px] font-medium text-ink">{r.invoice?.number ?? r.transaction?.reference}</p>
          {r.invoice && r.transaction && <p className="mt-0.5 font-mono text-[11px] text-ink-3">{r.transaction.reference}</p>}
        </div>
      ),
    },
    {
      key: 'vendor',
      header: 'Counterparty',
      sortable: true,
      cell: (r) => <span className="block max-w-[200px] truncate text-ink">{r.invoice?.vendor ?? r.transaction?.counterparty}</span>,
    },
    {
      key: 'invoice',
      header: 'Invoice',
      align: 'right',
      sortable: true,
      cell: (r) => <span className="tnum text-ink">{r.invoice ? money(r.invoice.amount) : '—'}</span>,
    },
    {
      key: 'payment',
      header: 'Payment',
      align: 'right',
      sortable: true,
      cell: (r) => <span className="tnum text-ink-2">{r.transaction ? money(r.transaction.amount) : '—'}</span>,
    },
    {
      key: 'delta',
      header: 'Delta',
      align: 'right',
      sortable: true,
      cell: (r) =>
        Math.abs(r.amountDelta) > 0.005 ? (
          <span className="tnum font-mono text-[12px] font-medium text-warn">{signedMoney(r.amountDelta)}</span>
        ) : (
          <span className="tnum font-mono text-[12px] text-ink-3">$0.00</span>
        ),
    },
    {
      key: 'date',
      header: 'Settled / Due',
      cell: (r) => (
        <span className="tnum text-ink-3">{dateShort(r.transaction?.date ?? r.invoice?.dueDate ?? '2026-12-16')}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      cell: (r) => <ReconPill status={r.status} />,
    },
  ]

  if (error) return <ErrorState message={error} onRetry={reload} />

  return (
    <div className="space-y-6">
      <PageHeader
        index="02"
        section="Reconciliation"
        title="Ledger alignment"
        accent="workspace."
        subtitle="Select or drop files to simulate intake. No server upload or live matching runs — results below use local sample records."
        showDemoBadge
        actions={
          <Button
            variant="accent"
            size="sm"
            icon={running ? <RefreshCw className="animate-spin" /> : <Play />}
            disabled={running}
            onClick={runSimulation}
          >
            {running ? 'Simulating…' : 'Run simulated match'}
          </Button>
        }
      />

      {/* Dual upload zones */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <UploadZone kind="invoices" file={invoiceFile} onSelect={setInvoiceFile} onRemove={() => setInvoiceFile(null)} />
        <UploadZone kind="statement" file={statementFile} onSelect={setStatementFile} onRemove={() => setStatementFile(null)} />
      </div>

      {/* Pinned Side-by-Side Comparison Stage */}
      {pinnedRecord && (
        <Panel
          title="Side-by-side record comparison"
          meta={selected ? `Inspecting ${pinnedRecord.id}` : 'Featured discrepancy · click any row below to compare'}
          bodyClassName="p-4 sm:p-5"
        >
          <RecordComparison
            invoice={pinnedRecord.invoice}
            transaction={pinnedRecord.transaction}
            relatedInvoice={pinnedRecord.invoice?.duplicateOf ? getInvoice(pinnedRecord.invoice.duplicateOf) : undefined}
            status={pinnedRecord.status}
            amountDelta={pinnedRecord.amountDelta}
            dateDelta={pinnedRecord.dateDelta}
            confidence={pinnedRecord.confidence}
            onOpenInvoice={(id) => navigate(`/app/invoices?open=${id}`)}
            onOpenTransaction={(id) => navigate(`/app/transactions?open=${id}`)}
          />
        </Panel>
      )}

      {/* Results table */}
      <Panel
        title="Reconciliation results"
        meta={`${table.total} records`}
        actions={
          <Button variant="secondary" size="sm" icon={<Download />} onClick={exportCsv}>
            Export CSV
          </Button>
        }
      >
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <Segmented<FilterTab>
            label="Filter reconciliation status"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'all', label: 'All', count: counts.all },
              { value: 'matched', label: 'Matched', count: counts.matched },
              { value: 'amount_mismatch', label: 'Mismatch', count: counts.amount_mismatch },
              { value: 'missing_payment', label: 'Missing', count: counts.missing_payment },
              { value: 'duplicate', label: 'Duplicate', count: counts.duplicate },
              { value: 'unmatched', label: 'Unmatched', count: counts.unmatched },
            ]}
          />
          <SearchField value={search} onChange={setSearch} placeholder="Invoice, vendor, or reference…" className="w-full sm:w-[250px]" />
        </div>

        <DataTable
          caption="Reconciliation results"
          columns={columns}
          rows={table.rows}
          rowKey={(r) => r.id}
          sort={table.sort}
          onSort={table.toggleSort}
          onRowClick={setSelected}
          selectedKey={selected?.id}
          loading={loading || running}
          empty={
            <EmptyState
              title="No records match these filters"
              body="Clear the search query or switch status tabs to inspect all sample results."
              action={
                <Button
                  size="sm"
                  onClick={() => {
                    setSearch('')
                    setTab('all')
                  }}
                >
                  Reset filters
                </Button>
              }
            />
          }
          mobileRow={(r) => (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-mono text-[12.5px] font-medium text-ink">{r.invoice?.number ?? r.transaction?.reference}</p>
                <p className="mt-0.5 truncate text-[12.5px] text-ink-3">{r.invoice?.vendor ?? r.transaction?.counterparty}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="tnum text-[13px] font-medium text-ink">{money(r.invoice?.amount ?? r.transaction?.amount ?? 0)}</p>
                <div className="mt-1">
                  <ReconPill status={r.status} />
                </div>
              </div>
            </div>
          )}
        />

        <Pagination page={table.page} pageCount={table.pageCount} total={table.total} pageSize={table.pageSize} onPage={table.setPage} />
      </Panel>

      {/* Side-by-side comparison drawer */}
      <Drawer
        open={!!selected}
        onClose={() => setSelected(null)}
        eyebrow={selected ? `Comparison · ${selected.id}` : undefined}
        title={selected?.invoice?.number ?? selected?.transaction?.reference ?? ''}
        width={760}
        footer={
          <Button variant="primary" size="sm" onClick={() => setSelected(null)}>
            Close
          </Button>
        }
      >
        {selected && (
          <RecordComparison
            invoice={selected.invoice}
            transaction={selected.transaction}
            relatedInvoice={selected.invoice?.duplicateOf ? getInvoice(selected.invoice.duplicateOf) : undefined}
            status={selected.status}
            amountDelta={selected.amountDelta}
            dateDelta={selected.dateDelta}
            confidence={selected.confidence}
            onOpenInvoice={(id) => {
              setSelected(null)
              navigate(`/app/invoices?open=${id}`)
            }}
            onOpenTransaction={(id) => {
              setSelected(null)
              navigate(`/app/transactions?open=${id}`)
            }}
          />
        )}
      </Drawer>
    </div>
  )
}
