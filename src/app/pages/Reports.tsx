import { useFilters } from '../../lib/useFilters'
import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, Printer } from 'lucide-react'
import { api, type Identity } from '../../services/imports'
import { query } from '../../services/financial'
import { categories, states, WorkspaceIdentity, type Summary } from '../../services/investigations'
import { useApiResource, useDebounced } from '../../lib/hooks'
import { formatPaise, formatCount } from '../../lib/financial'
import { date } from '../../lib/format'
import { Panel, ErrorState, EmptyState } from '../../components/ui/Primitives'
import { Button } from '../../components/ui/Button'
import { FinancialStatus } from '../../components/ui/FinancialStatus'
import { DataTable, Pagination, type Column } from '../../components/ui/Table'
import { PageHeader } from '../components/PageHeader'
import { Filters, State, Loading, amount } from '../components/InvestigationControls'

type Row = Summary['items'][number]
const money = (v: string | null) => (v === null ? '—' : formatPaise(v))
const records: Column<Row>[] = [
  {
    key: 'invoice',
    header: 'Invoice / vendor',
    cell: (r) => (
      <div className="max-w-48 break-words">
        {r.invoice ?? '—'}
        <div className="text-xs text-ink-3">{r.vendor}</div>
      </div>
    ),
  },
  {
    key: 'invoice_amount',
    header: 'Invoice value',
    align: 'right',
    cell: (r) => <span className={amount}>{money(r.invoice_amount)}</span>,
  },
  {
    key: 'reference',
    header: 'Bank reference',
    cell: (r) => (
      <div className="max-w-48 break-words">
        {r.reference ?? '—'}
        <div className="text-xs capitalize text-ink-3">{r.direction}</div>
      </div>
    ),
  },
  ...(
    [
      ['bank_amount', 'Bank value'],
      ['allocation', 'Allocated'],
      ['difference', 'Difference'],
    ] as const
  ).map(([key, header]) => ({
    key,
    header,
    align: 'right' as const,
    cell: (r: Row) => <span className={amount}>{money(r[key])}</span>,
  })),
  { key: 'classification', header: 'Classification', cell: (r) => <FinancialStatus value={r.status} /> },
  { key: 'state', header: 'Investigation', cell: (r) => <Review row={r} /> },
]
function Review({ row: r }: { row: Row }) {
  return r.state ? (
    <Link className="focus-ring inline-grid gap-1 text-xs" to={'/app/exceptions?open=' + r.exception_id}>
      <State value={r.state} />
      {r.reviewed_at && (
        <span>
          {r.reviewer} · {date(r.reviewed_at.slice(0, 10))}
        </span>
      )}
      <span className="text-accent underline">View history</span>
    </Link>
  ) : (
    <>—</>
  )
}
function Actions({ run, params }: { run: string; params: string }) {
  const identity = useContext(WorkspaceIdentity)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  async function download(print: boolean) {
    if (active.current) return
    const request = new AbortController()
    active.current = request
    setBusy(true)
    setError('')
    try {
      if (print) {
        const user = await api<Identity>('me', 'GET', undefined, undefined, request.signal)
        if (
          user.id !== identity?.id ||
          user.workspaceId !== identity.workspaceId ||
          !user.permissions.includes('export')
        )
          throw new Error('Refresh your workspace before printing.')
        if (!request.signal.aborted) window.print()
      } else {
        const args = new URLSearchParams(params)
        args.set('runId', run)
        const blob = await api<Blob>('reports/export?' + args, 'GET', undefined, undefined, request.signal)
        if (request.signal.aborted) return
        const link = document.createElement('a')
        const url = URL.createObjectURL(blob)
        link.href = url
        link.download = 'orbis-reconciliation.csv'
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 30000)
      }
    } catch (e) {
      if (!request.signal.aborted) setError(e instanceof Error ? e.message : 'Please retry.')
    } finally {
      active.current = null
      setBusy(false)
    }
  }
  if (!identity?.permissions.includes('export')) return null
  return (
    <div className="no-print flex max-w-full flex-wrap items-center gap-2">
      <Button variant="primary" icon={<Download size={15} />} disabled={busy} onClick={() => void download(false)}>
        Download CSV
      </Button>
      <Button icon={<Printer size={15} />} disabled={busy} onClick={() => void download(true)}>
        Print summary
      </Button>
      {busy && (
        <span role="status" className="text-xs">
          Preparing report…
        </span>
      )}
      {error && (
        <span className="max-w-xs text-xs text-bad" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}
export default function Reports() {
  const filters = useFilters()
  const { get, update, page } = filters
  const vendor = useDebounced(get('vendor'), 300)
  const historyPage = Number(get('historyPage')) || 1
  const args = query({
    page,
    limit: 20,
    historyPage,
    from: get('from'),
    to: get('to'),
    status: get('status'),
    type: get('type'),
    accountId: get('accountId'),
    vendor,
    runId: get('runId'),
  })
  const load = useCallback(
    (signal: AbortSignal) => api<Summary>('reports/summary' + args, 'GET', undefined, undefined, signal),
    [args],
  )
  const { data: s, error, reload } = useApiResource('report:' + args, load)
  const run = s?.run
  const cards = s
    ? [
        ['Invoice value', formatPaise(s.invoices), formatCount(s.invoiceCount) + (s.invoiceCount === 1 ? ' invoice' : ' invoices')],
        ['Bank debits', formatPaise(s.debits), 'Money out'],
        ['Bank credits', formatPaise(s.credits), 'Money in'],
        ['Confirmed allocations', formatPaise(s.allocated), formatCount(s.matched) + (s.matched === 1 ? ' matched invoice' : ' matched invoices')],
        ['Amount differences', formatPaise(s.discrepancies), 'Absolute mismatches'],
        ['Unresolved differences', formatPaise(s.unresolved), 'Investigations still active'],
      ]
    : []
  return (
    <div className="run-report space-y-5">
      <PageHeader
        index="06"
        section="Reporting"
        title="Reconciliation summary"
        subtitle="One completed run at a time. Choose a cutoff range and account, then select a run below."
        actions={
          run && vendor === get('vendor') ? <Actions key={args + run.id} run={run.id} params={args} /> : undefined
        }
      />
      <div className="case-fields no-print rounded-xl border border-line bg-surface p-4">
        <label>
          Bank account
          <select value={get('accountId')} onChange={(e) => update('accountId', e.target.value)}>
            <option value="">All accounts</option>
            {s?.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Vendor
          <input
            type="search"
            placeholder="Name or code"
            maxLength={100}
            value={get('vendor')}
            onChange={(e) => update('vendor', e.target.value)}
          />
        </label>
        <Filters filters={filters} report />
      </div>
      {error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !s || vendor !== get('vendor') ? (
        <Loading />
      ) : !run ? (
        <EmptyState
          title="No completed runs in this period"
          body="Clear the filters or finish a reconciliation to prepare a report."
          action={
            <Link className="focus-ring text-accent underline" to="/app/reconciliation">
              Open reconciliation
            </Link>
          }
        />
      ) : (
        <>
          <section className="space-y-1 text-sm">
            <h2 className="break-words font-semibold">
              {s.workspace} · {run.account} · Cutoff {date(run.cutoff)}
            </h2>
            <p className="break-words text-ink-2">
              {run.invoice_file} + {run.statement_file} · Completed {new Date(run.finished_at).toLocaleString()}
            </p>
            <p className="text-xs text-ink-3">
              Generated {new Date(s.generated).toLocaleString()} · Cutoffs {get('from') || 'any start'} to{' '}
              {get('to') || 'any end'} · {vendor || 'All vendors'} · {categories[get('type')] || 'All categories'} ·{' '}
              {states[get('status')] || 'All statuses'}
            </p>
          </section>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {cards.map(([label, value, caption]) => (
              <div key={label} className="glass-primary min-w-0 rounded-xl p-4">
                <p className="eyebrow text-ink-3">{label}</p>
                <p className="tnum my-2 overflow-x-auto whitespace-nowrap text-xl font-semibold">{value}</p>
                <small className="text-ink-3">{caption}</small>
              </div>
            ))}
          </section>
          <section className="rounded-lg border border-line bg-surface p-4 text-sm">
            <p className="font-semibold">
              {formatCount(s.transactionCount)} bank transactions · {formatCount(s.exceptions)} exceptions ·{' '}
              {formatCount(s.resolved)} resolved · {formatCount(s.exceptions - s.resolved)} active
            </p>
            <p className="mt-1 text-xs text-ink-3">
              Totals reflect the selected results. Closing an investigation does not allocate payment or remove the
              original difference.
            </p>
          </section>
          <div className="no-print space-y-5">
            <Panel
              title="Reconciliation records"
              meta={formatCount(s.total) + ' results'}
              actions={
                <Link className="focus-ring text-sm text-accent" to={'/app/exceptions?runId=' + run.id}>
                  Inspect exceptions →
                </Link>
              }
            >
              <DataTable
                caption="Reconciliation records"
                columns={records}
                rows={s.items}
                rowKey={(r) => r.id}
                empty={
                  <EmptyState
                    title="No results match these filters"
                    body="Try a different vendor, investigation status or category."
                  />
                }
                mobileRow={(r) => (
                  <div className="space-y-2 break-words text-sm">
                    <FinancialStatus value={r.status} />
                    <p>
                      {r.invoice ?? 'No invoice'} · {r.vendor} <span className={amount}>{money(r.invoice_amount)}</span>
                    </p>
                    <p>
                      {r.reference ?? 'No bank reference'} · {r.direction}{' '}
                      <span className={amount}>{money(r.bank_amount)}</span>
                    </p>
                    <p>
                      Allocated {money(r.allocation)} · Difference {money(r.difference)}
                    </p>
                    <Review row={r} />
                  </div>
                )}
              />
              <Pagination
                page={page}
                pageCount={s.pages}
                total={s.total}
                pageSize={20}
                onPage={(n) => update('page', String(n))}
              />
            </Panel>
            <Panel title="Run history" meta="Filtered by cutoff and account">
              {s.runs.map((r) => (
                <button
                  key={r.id}
                  className="focus-ring grid w-full gap-2 border-b border-line px-4 py-3 text-left text-sm hover:bg-paper-2 sm:grid-cols-[1fr_2fr_auto]"
                  aria-pressed={r.id === run.id}
                  onClick={() => update('runId', r.id)}
                >
                  <span>
                    {date(r.cutoff)} · {r.account}
                  </span>
                  <span className="min-w-0 break-words">
                    {r.invoice_file} + {r.statement_file}
                  </span>
                  <span className="text-xs text-accent">
                    {r.id === run.id ? 'Selected' : 'View'} · {new Date(r.finished_at).toLocaleString()}
                  </span>
                </button>
              ))}
              <Pagination
                page={historyPage}
                pageCount={Math.ceil(s.historyTotal / 10)}
                total={s.historyTotal}
                pageSize={10}
                noun="runs"
                onPage={(n) => update('historyPage', String(n))}
              />
            </Panel>
          </div>
        </>
      )}
    </div>
  )
}
