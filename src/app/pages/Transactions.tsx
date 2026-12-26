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

export default function Transactions() {
  const [params, setParams] = useSearchParams()
  const page = Math.min(100000, Math.max(1, Math.floor(Number(params.get('page'))) || 1))
  const search = params.get('search') ?? ''
  const status = params.get('status') ?? ''
  const direction = params.get('direction') ?? ''
  const accountId = params.get('accountId') ?? ''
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

  const listRequest = useCallback(
    (signal: AbortSignal) =>
      financialRepository.transactions(
        { page, limit: 25, search: delayedSearch, status, direction, accountId, from, to, sort, order },
        signal,
      ),
    [page, delayedSearch, status, direction, accountId, from, to, sort, order],
  )
  const list = useApiResource(
    `transactions:${page}:${delayedSearch}:${status}:${direction}:${accountId}:${from}:${to}:${sort}:${order}`,
    listRequest,
  )
  const detailRequest = useCallback(
    (signal: AbortSignal) =>
      openId
        ? financialRepository.transaction(openId, signal).then((result) => result.transaction)
        : Promise.resolve(undefined),
    [openId],
  )
  const detail = useApiResource(`transaction-detail:${openId ?? ''}`, detailRequest)
  const items = list.data?.items ?? []
  const columns = useMemo<Column<(typeof items)[number]>[]>(
    () => [
      {
        key: 'reference',
        header: 'Reference',
        sortable: true,
        cell: (item) => (
          <span className="block max-w-[170px] truncate font-mono text-xs font-medium" title={item.reference}>
            {item.reference}
          </span>
        ),
      },
      {
        key: 'date',
        header: 'Date',
        sortable: true,
        cell: (item) => <span className="tnum whitespace-nowrap text-xs text-ink-3">{date(item.posted)}</span>,
      },
      {
        key: 'description',
        header: 'Narration',
        cell: (item) => (
          <div className="max-w-[260px]">
            <p className="truncate font-medium">{item.vendor_name ?? 'Unassigned counterparty'}</p>
            <p className="truncate text-[11px] text-ink-3" title={item.description}>
              {item.description}
            </p>
          </div>
        ),
      },
      {
        key: 'account',
        header: 'Account',
        cell: (item) => (
          <span className="block max-w-[150px] truncate text-xs" title={item.account_label ?? ''}>
            {item.account_label ?? 'Unavailable'}
          </span>
        ),
      },
      {
        key: 'direction',
        header: 'Direction',
        cell: (item) => (
          <span className={`capitalize ${item.direction === 'credit' ? 'text-ok' : 'text-ink-2'}`}>{item.direction}</span>
        ),
      },
      {
        key: 'amount',
        header: 'Amount',
        align: 'right',
        sortable: true,
        cell: (item) => (
          <span className={`tnum whitespace-nowrap font-medium ${item.direction === 'credit' ? 'text-ok' : 'text-ink'}`}>
            {formatPaise(item.amount, item.currency)}
          </span>
        ),
      },
      {
        key: 'invoice',
        header: 'Linked invoice',
        cell: (item) =>
          item.linked_invoice_number ? (
            <span className="whitespace-nowrap font-mono text-xs">{item.linked_invoice_number}</span>
          ) : (
            <span className="text-ink-4">—</span>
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
  const clearFilters = () => setParams({}, { replace: true })
  const closeDetail = () => update('open', '')

  return (
    <div className="space-y-5">
      <PageHeader
        index="05"
        section="Financial records"
        title="Bank transactions"
        subtitle="Credits and debits from confirmed bank statements."
      />
      <Panel
        title="Bank transaction ledger"
        meta={
          list.data ? `${formatCount(list.data.total)} ${list.data.total === 1 ? 'record' : 'records'}` : list.error ? 'Records unavailable' : 'Loading records'
        }
        bodyClassName="p-0"
      >
        <div className="grid items-end gap-2 border-b border-line px-4 py-3 sm:grid-cols-2 lg:grid-cols-4 sm:px-5">
          <SearchField
            value={search}
            onChange={(value) => update('search', value.slice(0, 120))}
            placeholder="Reference or narration"
            label="Search bank transactions"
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
            Direction
            <select
              value={direction}
              onChange={(event) => update('direction', event.target.value)}
              className="h-9 min-w-0 rounded-[7px] border border-line-2 bg-surface px-2 text-sm text-ink"
            >
              <option value="">All directions</option>
              <option value="credit">Credit</option>
              <option value="debit">Debit</option>
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-xs text-ink-3">
            Bank account
            <select
              value={accountId}
              onChange={(event) => update('accountId', event.target.value)}
              className="h-9 min-w-0 rounded-[7px] border border-line-2 bg-surface px-2 text-sm text-ink"
            >
              <option value="">All accounts</option>
              {(list.data?.accounts ?? []).map((account) => (
                <option key={account.id} value={account.id}>
                  {account.label} ··{account.last_four}
                </option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-xs text-ink-3">
            Posted from
            <input
              aria-label="Posted from"
              type="date"
              value={from}
              onChange={(event) => update('from', event.target.value)}
              className="h-9 min-w-0 rounded-[7px] border border-line-2 bg-surface px-2 text-sm text-ink"
            />
          </label>
          <label className="grid min-w-0 gap-1 text-xs text-ink-3">
            Posted to
            <input
              aria-label="Posted to"
              type="date"
              value={to}
              onChange={(event) => update('to', event.target.value)}
              className="h-9 min-w-0 rounded-[7px] border border-line-2 bg-surface px-2 text-sm text-ink"
            />
          </label>
          {(status || direction || accountId || search || from || to) && (
            <Button size="sm" variant="secondary" className="self-end justify-self-start" onClick={clearFilters}>
              Clear filters
            </Button>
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
            caption="Bank transactions"
            columns={columns}
            rows={items}
            rowKey={(item) => item.id}
            sort={{ key: sort, dir: order === 'asc' ? 'asc' : 'desc' }}
            onSort={toggleSort}
            onRowClick={(item) => update('open', item.id)}
            loading={list.loading}
            minWidth={1040}
            skeletonRows={6}
            empty={
              <EmptyState
                title={list.data?.total ? 'No transactions on this page' : 'No transactions found'}
                body={
                  status || direction || accountId || search || from || to
                    ? 'Try another search or clear filters.'
                    : 'Confirmed statement records will appear here.'
                }
                action={
                  <Button size="sm" variant="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            }
            mobileRow={(item) => (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-mono text-xs font-medium">{item.reference}</p>
                  <p className="mt-1 truncate text-xs text-ink-3">{item.description}</p>
                  <p className="mt-1 text-[11px] text-ink-3">
                    {item.account_label ?? 'Account unavailable'} · {date(item.posted)}
                  </p>
                  <div className="mt-2">
                    <FinancialStatus value={item.reconciliation_status} />
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p
                    className={`tnum whitespace-nowrap text-sm font-medium ${item.direction === 'credit' ? 'text-ok' : ''}`}
                  >
                    {formatPaise(item.amount, item.currency)}
                  </p>
                  <p className="mt-1 text-[11px] capitalize text-ink-3">{item.direction}</p>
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
            noun={list.data.total === 1 ? 'transaction' : 'transactions'}
          />
        )}
      </Panel>

      {openId && (
        <Drawer
          open
          onClose={closeDetail}
          eyebrow="Transaction details"
          title={detail.data?.reference ?? 'Transaction details'}
        >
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
                <Fact label="Bank account" value={detail.data.account_label ?? 'Unavailable'} />
                <Fact
                  label="Direction and amount"
                  value={`${detail.data.direction} · ${formatPaise(detail.data.amount, detail.data.currency)}`}
                />
                <Fact label="Posted date" value={date(detail.data.posted)} />
                <Fact label="Narration" value={detail.data.description || 'Unavailable'} />
                <Fact label="Vendor evidence" value={detail.data.vendor_name ?? 'Unavailable'} />
                <Fact label="Source" value={`${detail.data.source_filename} · row ${detail.data.row_no}`} />
              </dl>
              <h3 className="mt-5 text-sm font-semibold">Reconciliation evidence</h3>
              {detail.data.reconciliation_results.length ? (
                <ul className="mt-2 divide-y divide-line">
                  {detail.data.reconciliation_results.map((result) => (
                    <li key={result.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <FinancialStatus value={result.status} />
                        <p className="mt-2 text-xs text-ink-3">
                          Invoice {result.invoice_number ?? 'unavailable'}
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
                <p className="mt-2 text-sm text-ink-3">
                  No completed reconciliation result is recorded for this transaction.
                </p>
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
