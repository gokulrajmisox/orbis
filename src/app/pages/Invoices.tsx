import { Drawer } from '../../components/ui/Overlay'
import { useCallback, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { financialRepository } from '../../services/financial'
import { useApiResource, useDebounced } from '../../lib/hooks'
import { evidenceReason, formatCount, formatPaise } from '../../lib/financial'
import { date } from '../../lib/format'
import { Button } from '../../components/ui/Button'
import { EmptyState, ErrorState, Panel } from '../../components/ui/Primitives'
import { PageHeader } from '../components/PageHeader'
import { DataTable, Pagination, SearchField, type Column } from '../../components/ui/Table'
import { FinancialStatus } from '../../components/ui/FinancialStatus'
import { SessionRecovery } from '../../components/ui/SessionRecovery'

const STATUSES = ['', 'matched', 'amount_mismatch', 'duplicate', 'missing_payment', 'pending', 'unmatched', 'manual_review']

export default function Invoices() {
  const [params, setParams] = useSearchParams()
  const page = Math.min(100000, Math.max(1, Math.floor(Number(params.get('page'))) || 1))
  const search = params.get('search') ?? ''
  const status = params.get('status') ?? ''
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  const sort = params.get('sort') ?? 'date'
  const order = params.get('order') ?? 'desc'
  const openId = params.get('open')
  const delayedSearch = useDebounced(search, 300)
  const update = useCallback(
    (key: string, value: string) => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          if (value) next.set(key, value)
          else next.delete(key)
          if (key !== 'page' && key !== 'open') next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )
  const request = useCallback(
    (signal: AbortSignal) =>
      financialRepository.invoices({ page, limit: 25, search: delayedSearch, status, from, to, sort, order }, signal),
    [page, delayedSearch, status, from, to, sort, order],
  )
  const list = useApiResource(`invoices:${page}:${delayedSearch}:${status}:${from}:${to}:${sort}:${order}`, request)
  const detailRequest = useCallback(
    (signal: AbortSignal) =>
      openId ? financialRepository.invoice(openId, signal).then((result) => result.invoice) : Promise.resolve(undefined),
    [openId],
  )
  const detail = useApiResource(`invoice-detail:${openId ?? ''}`, detailRequest)
  const items = list.data?.items ?? []
  const columns = useMemo<Column<(typeof items)[number]>[]>(
    () => [
      {
        key: 'number',
        header: 'Invoice',
        sortable: true,
        cell: (item) => (
          <span className="block max-w-[170px] truncate font-mono text-[12px] font-medium" title={item.number}>
            {item.number}
          </span>
        ),
      },
      {
        key: 'vendor',
        header: 'Vendor',
        sortable: true,
        cell: (item) => (
          <span className="block max-w-[190px] truncate" title={item.vendor_name}>
            {item.vendor_name}
          </span>
        ),
      },
      {
        key: 'date',
        header: 'Issued / due',
        sortable: true,
        cell: (item) => (
          <span className="tnum whitespace-nowrap text-xs text-ink-3">
            {date(item.issue_date)} / {date(item.due_date)}
          </span>
        ),
      },
      {
        key: 'amount',
        header: 'Invoice value',
        align: 'right',
        sortable: true,
        cell: (item) => (
          <span className="tnum whitespace-nowrap font-medium">{formatPaise(item.amount, item.currency)}</span>
        ),
      },
      {
        key: 'allocation',
        header: 'Recorded allocation',
        align: 'right',
        cell: (item) => (
          <span className="tnum whitespace-nowrap text-xs">
            {item.allocated_amount === '0' ? '—' : formatPaise(item.allocated_amount, item.currency)}
          </span>
        ),
      },
      { key: 'status', header: 'Reconciliation', cell: (item) => <FinancialStatus value={item.reconciliation_status} /> },
      {
        key: 'inspect',
        header: '',
        align: 'right',
        cell: (item) => (
          <Button
            size="sm"
            variant="secondary"
            onClick={(event) => {
              event.stopPropagation()
              update('open', item.id)
            }}
          >
            Details
          </Button>
        ),
      },
    ],
    [update],
  )
  const toggleSort = (key: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.set('sort', key)
        next.set('order', sort === key ? (order === 'asc' ? 'desc' : 'asc') : 'asc')
        next.delete('page')
        return next
      },
      { replace: true },
    )
  const closeDetail = () => update('open', '')

  return (
    <div className="space-y-5">
      <PageHeader
        index="04"
        section="Financial records"
        title="Invoices"
        subtitle="Allocations come from each invoice’s latest completed reconciliation."
      />
      <Panel
        title="Invoice ledger"
        meta={
          list.data ? `${formatCount(list.data.total)} ${list.data.total === 1 ? 'record' : 'records'}` : list.error ? 'Records unavailable' : 'Loading records'
        }
        bodyClassName="p-0"
      >
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="grid items-end gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <SearchField
              value={search}
              onChange={(value) => update('search', value.slice(0, 120))}
              placeholder="Invoice or vendor"
              label="Search invoices and vendors"
            />
            <label className="grid min-w-0 gap-1 text-xs text-ink-3">
              Reconciliation status
              <select
                value={status}
                onChange={(event) => update('status', event.target.value)}
                className="h-9 min-w-0 rounded-[7px] border border-line-2 bg-surface px-2 text-sm text-ink"
              >
                <option value="">All statuses</option>
                {STATUSES.slice(1).map((value) => (
                  <option key={value} value={value}>
                    {value[0].toUpperCase() + value.slice(1).replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-xs text-ink-3">
              Issued from
              <input
                aria-label="Issued from"
                type="date"
                value={from}
                onChange={(event) => update('from', event.target.value)}
                className="h-9 min-w-0 rounded-[7px] border border-line-2 bg-surface px-2 text-sm text-ink"
              />
            </label>
            <label className="grid min-w-0 gap-1 text-xs text-ink-3">
              Issued to
              <input
                aria-label="Issued to"
                type="date"
                value={to}
                onChange={(event) => update('to', event.target.value)}
                className="h-9 min-w-0 rounded-[7px] border border-line-2 bg-surface px-2 text-sm text-ink"
              />
            </label>
          </div>
          {(from || to) && (
            <button
              type="button"
              onClick={() =>
                setParams(
                  (current) => {
                    const next = new URLSearchParams(current)
                    next.delete('from')
                    next.delete('to')
                    next.delete('page')
                    return next
                  },
                  { replace: true },
                )
              }
              className="focus-ring self-start text-xs text-accent underline"
            >
              Clear date range
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 px-4 py-2 text-xs sm:hidden">
          <label>
            Sort by{' '}
            <select
              value={sort}
              onChange={(e) => toggleSort(e.target.value)}
              className="rounded border border-line bg-surface p-2"
            >
              {columns
                .filter((c) => c.sortable)
                .map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.header}
                  </option>
                ))}
            </select>
          </label>
          <Button size="sm" onClick={() => toggleSort(sort)}>
            {order === 'asc' ? 'Ascending' : 'Descending'}
          </Button>
        </div>
        {list.error ? (
          <div>
            <ErrorState message={list.error} onRetry={list.reload} />
            <button
              className="focus-ring mx-auto mb-4 block text-sm text-accent underline"
              onClick={() => setParams({}, { replace: true })}
            >
              Reset filters
            </button>
            <SessionRecovery message={list.error} />
          </div>
        ) : (
          <DataTable
            caption="Invoices"
            columns={columns}
            rows={items}
            rowKey={(item) => item.id}
            sort={{ key: sort, dir: order === 'asc' ? 'asc' : 'desc' }}
            onSort={toggleSort}
            onRowClick={(item) => update('open', item.id)}
            loading={list.loading}
            minWidth={850}
            skeletonRows={6}
            empty={
              <EmptyState
                title={list.data?.total ? 'No invoices on this page' : 'No invoices found'}
                body={
                  status || search || from || to
                    ? 'Try another search or clear filters.'
                    : 'Confirmed invoice records will appear here.'
                }
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setParams({}, { replace: true })
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            }
            mobileRow={(item) => (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-mono text-xs font-medium">{item.number}</p>
                  <p className="mt-1 truncate text-xs text-ink-3">{item.vendor_name}</p>
                  <div className="mt-2">
                    <FinancialStatus value={item.reconciliation_status} />
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="tnum whitespace-nowrap text-sm font-medium">{formatPaise(item.amount, item.currency)}</p>
                  <p className="mt-1 text-[11px] text-ink-3">Issued {date(item.issue_date)}</p>
                </div>
              </div>
            )}
          />
        )}
        {list.data && list.data.page <= list.data.pages && (
          <Pagination
            page={list.data.page}
            pageCount={list.data.pages}
            total={list.data.total}
            pageSize={list.data.limit}
            onPage={(value) => update('page', String(value))}
            noun={list.data.total === 1 ? 'invoice' : 'invoices'}
          />
        )}
      </Panel>

      {openId && (
        <Drawer open onClose={closeDetail} eyebrow="Invoice details" title={detail.data?.number ?? 'Invoice details'}>
          {detail.loading && (
            <div className="space-y-3 py-6" aria-busy="true">
              <div className="skeleton h-5 w-40" />
              <div className="skeleton h-24 w-full" />
            </div>
          )}
          {detail.error && (
            <div className="py-5">
              <ErrorState message={detail.error} onRetry={detail.reload} />
              <SessionRecovery message={detail.error} />
            </div>
          )}
          {detail.data && (
            <>
              <dl className="mt-5 grid grid-cols-1 gap-3 border-y border-line py-4 text-sm sm:grid-cols-2">
                <Fact label="Vendor" value={`${detail.data.vendor_name} · ${detail.data.vendor_code}`} />
                <Fact label="Invoice value" value={formatPaise(detail.data.amount, detail.data.currency)} />
                <Fact
                  label="Recorded allocation"
                  value={
                    detail.data.allocated_amount === '0'
                      ? 'None recorded'
                      : formatPaise(detail.data.allocated_amount, detail.data.currency)
                  }
                />
                <Fact label="Issued / due" value={`${date(detail.data.issue_date)} / ${date(detail.data.due_date)}`} />
                <Fact label="Source" value={`${detail.data.source_filename} · row ${detail.data.row_no}`} />
                <Fact
                  label="Status"
                  value={detail.data.reconciliation_results[0]?.status.replaceAll('_', ' ') ?? 'Not reconciled'}
                />
              </dl>
              <h3 className="mt-5 text-sm font-semibold">Reconciliation evidence</h3>
              {detail.data.reconciliation_results.length ? (
                <ul className="mt-2 divide-y divide-line">
                  {detail.data.reconciliation_results.map((result) => (
                    <li key={result.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <FinancialStatus value={result.status} />
                        <p className="mt-2 break-words text-xs text-ink-3">
                          {result.transaction_reference ?? 'No transaction linked'}
                          {result.amount_delta !== null
                            ? ` · difference ${formatPaise(result.amount_delta, detail.data!.currency)}`
                            : ''}
                        </p>
                        <p className="mt-1 text-xs text-ink-3">
                          {evidenceReason(result.evidence.reason)}
                        </p>
                      </div>
                      <Link
                        to={`/app/reconciliation?runId=${result.run_id}`}
                        className="focus-ring inline-flex items-center gap-1 text-xs text-accent"
                      >
                        Open run <ArrowUpRight size={13} aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-ink-3">No completed reconciliation result is recorded for this invoice.</p>
              )}
            </>
          )}
        </Drawer>
      )}
    </div>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className="mt-1 [overflow-wrap:anywhere] font-medium">{value}</dd>
    </div>
  )
}
