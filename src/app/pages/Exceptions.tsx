import { useFilters } from '../../lib/useFilters'
import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { financialRepository, type FinancialException as Issue } from '../../services/financial'
import { WorkspaceIdentity, categories, states, type Timeline } from '../../services/investigations'
import { api } from '../../services/imports'
import { useApiResource, useDebounced } from '../../lib/hooks'
import { evidenceReason, formatPaise } from '../../lib/financial'
import { date } from '../../lib/format'
import { Panel, ErrorState, EmptyState } from '../../components/ui/Primitives'
import { Drawer } from '../../components/ui/Overlay'
import { FinancialStatus } from '../../components/ui/FinancialStatus'
import { Button } from '../../components/ui/Button'
import { Pagination, DataTable, type Column } from '../../components/ui/Table'
import { PageHeader } from '../components/PageHeader'
import { Filters, State, Loading, amount } from '../components/InvestigationControls'

const ref = (x: Issue) => x.invoice_number || x.transaction_reference || 'No reference'
const money = (v: string | null) => (v === null ? '—' : formatPaise(v))
const columns: Column<Issue>[] = [
  {
    key: 'case',
    header: 'Category',
    cell: (x) => (
      <div className="min-w-40">
        <strong>{categories[x.type]}</strong>
        <div className="text-xs text-ink-3">{date(x.created_at.slice(0, 10))}</div>
      </div>
    ),
  },
  {
    key: 'reference',
    header: 'Invoice / bank reference',
    cell: (x) => (
      <div className="max-w-52 break-words">
        {x.invoice_number ?? '—'}
        <div className="text-xs text-ink-3">{x.transaction_reference ?? '—'}</div>
      </div>
    ),
  },
  { key: 'vendor', header: 'Vendor', cell: (x) => <div className="max-w-44 break-words">{x.vendor_name ?? '—'}</div> },
  ...(
    [
      ['invoice_amount', 'Invoice'],
      ['transaction_amount', 'Bank'],
      ['amount_delta', 'Difference'],
    ] as const
  ).map(([key, header]) => ({
    key,
    header,
    align: 'right' as const,
    cell: (x: Issue) => <span className={amount}>{money(x[key])}</span>,
  })),
  { key: 'state', header: 'Investigation', cell: (x) => <State value={x.state} /> },
]
export default function Exceptions() {
  const filters = useFilters()
  const { get, page, update } = filters
  const search = useDebounced(get('search'), 300),
    type = get('type'),
    status = get('status'),
    from = get('from'),
    to = get('to'),
    runId = get('runId'),
    open = get('open')
  const load = useCallback(
    (signal: AbortSignal) =>
      financialRepository.exceptions({ search, page, limit: 20, type, status, from, to, runId }, signal),
    [search, page, type, status, from, to, runId],
  )
  const list = useApiResource('exceptions:' + JSON.stringify([search, page, type, status, from, to, runId]), load)
  const show = (x: Issue) => update('open', x.id)
  const cols = [
    ...columns,
    {
      key: 'action',
      header: '',
      cell: (x: Issue) => (
        <Button
          size="sm"
          onClick={(e) => {
            e.stopPropagation()
            show(x)
          }}
        >
          Inspect
        </Button>
      ),
    },
  ]
  return (
    <div className="space-y-5">
      <PageHeader
        index="03"
        section="Reconciliation"
        title="Exceptions"
        subtitle="Investigate differences without changing invoices or payments. Difference is bank amount minus invoice value."
        actions={
          <Link className="focus-ring text-sm text-accent" to="/app/reports">
            Financial reports →
          </Link>
        }
      />
      <Panel title="Investigations" meta={list.data ? list.data.total + ' results' : undefined}>
        <div className="case-fields border-b border-line p-4">
          <label>
            Search exceptions
            <input
              type="search"
              value={get('search')}
              maxLength={120}
              onChange={(e) => update('search', e.target.value)}
              placeholder="Vendor or reference"
            />
          </label>
          <Filters filters={filters} />
        </div>
        {runId && (
          <p className="px-4 py-2 text-sm">
            Showing one run ·{' '}
            <button className="focus-ring underline" onClick={() => update('runId', '')}>
              Show all runs
            </button>
          </p>
        )}
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            caption="Investigations"
            columns={cols}
            rows={list.data?.items ?? []}
            loading={list.loading}
            rowKey={(x) => x.id}
            onRowClick={show}
            empty={
              <EmptyState
                title="No matching exceptions"
                body="Clear the filters or run reconciliation to check a new set of records."
              />
            }
            mobileRow={(x) => (
              <div className="space-y-2 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>{categories[x.type]}</strong>
                  <State value={x.state} />
                </div>
                <p className="break-words">
                  {ref(x)} · {x.vendor_name ?? 'No vendor'}
                </p>
                <p className="text-xs text-ink-3">
                  {date(x.created_at.slice(0, 10))} · Difference <span className={amount}>{money(x.amount_delta)}</span>
                </p>
              </div>
            )}
          />
        )}
        {list.data && (
          <Pagination
            page={page}
            pageSize={20}
            pageCount={list.data.pages}
            total={list.data.total}
            onPage={(n) => update('page', String(n))}
          />
        )}
      </Panel>
      {open && <Inspector key={open} id={open} close={() => update('open', '')} refresh={list.reload} />}
    </div>
  )
}

function Inspector({ id, close, refresh }: { id: string; close: () => void; refresh: () => void }) {
  const user = useContext(WorkspaceIdentity)
  const [page, setPage] = useState(1)
  const load = useCallback(
    async (signal: AbortSignal) => {
      const row = (await financialRepository.exceptions({ exceptionId: id, limit: 1 }, signal)).items[0]
      if (!row) throw new Error('This exception is unavailable. Close this panel and refresh the list.')
      return row
    },
    [id],
  )
  const issue = useApiResource('case:' + id, load)
  const history = useApiResource(
    'timeline:' + id + ':' + page,
    useCallback(
      (signal: AbortSignal) =>
        api<Timeline>(
          'exceptions/' + encodeURIComponent(id) + '/history?page=' + page + '&limit=10',
          'GET',
          undefined,
          undefined,
          signal,
        ),
      [id, page],
    ),
  )
  const x = issue.data,
    h = history.data
  const [body, setBody] = useState(''),
    [confirm, setConfirm] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  async function save(action: string) {
    if (active.current || !h || !user) return
    const request = new AbortController()
    active.current = request
    setBusy(true)
    setError('')
    try {
      await api(
        'exceptions/' + encodeURIComponent(id) + '/review',
        'POST',
        { version: h.version, reason: body.trim(), action, requestKey: crypto.randomUUID() },
        user.csrfToken,
        request.signal,
      )
      if (request.signal.aborted) return
      setBody('')
      setConfirm('')
      setPage(1)
      history.reload()
      refresh()
    } catch (e) {
      if (!request.signal.aborted) {
        setConfirm('')
        setError(e instanceof Error ? e.message : 'Check the latest history before retrying.')
      }
    } finally {
      active.current = null
      setBusy(false)
    }
  }
  const action =
    h?.state === 'under_review'
      ? 'resolved'
      : h && ['resolved', 'reviewed'].includes(h.state)
        ? 'reopened'
        : 'under_review'
  const label =
    action === 'resolved' ? 'Resolve investigation' : action === 'reopened' ? 'Reopen investigation' : 'Start review'
  return (
    <Drawer open title={x ? categories[x.type] : 'Investigation'} eyebrow="Investigation" onClose={()=>{if(!busy)close()}} width={640}>
      {issue.error ? (
        <ErrorState message={issue.error} onRetry={issue.reload} />
      ) : !x ? (
        <Loading />
      ) : (
        <div className="space-y-5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <FinancialStatus value={x.result_status} />
            <Link className="focus-ring text-accent underline" to={'/app/reconciliation?runId=' + x.run_id}>
              Open reconciliation run
            </Link>
          </div>
          <p>{evidenceReason(x.evidence.reason)}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <section className="min-w-0 rounded-lg border border-line p-3">
              <p className="eyebrow">Invoice</p>
              <strong className="block break-words">{x.invoice_number ?? 'No invoice linked'}</strong>
              <p className="break-words">{x.vendor_name}</p>
              <p className={amount}>{money(x.invoice_amount)}</p>
              {x.invoice_issue_date && (
                <small>
                  Issued {date(x.invoice_issue_date)} · Due {x.invoice_due_date && date(x.invoice_due_date)}
                </small>
              )}
            </section>
            <section className="min-w-0 rounded-lg border border-line p-3">
              <p className="eyebrow">Bank {x.transaction_direction}</p>
              <strong className="block break-words">{x.transaction_reference ?? 'No bank line linked'}</strong>
              <p className="break-words">{x.transaction_description}</p>
              <p className={amount}>{money(x.transaction_amount)}</p>
              {x.transaction_date && <small>{date(x.transaction_date)}</small>}
            </section>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <span>Bank minus invoice</span>
            <strong className={amount}>{x.amount_delta === null ? 'No comparison' : money(x.amount_delta)}</strong>
          </div>
          {history.error ? (
            <ErrorState message={history.error} onRetry={history.reload} />
          ) : !h ? (
            <Loading />
          ) : (
            <>
              <section className="case-action space-y-3 rounded-xl border border-line bg-paper-2 p-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <h3 className="font-semibold">Investigation status</h3>
                  <State value={h.state} />
                </div>
                {user?.permissions.includes('review') && (
                  <>
                    <label>
                      Investigation findings
                      <textarea
                        rows={3}
                        maxLength={1000}
                        disabled={busy || !!confirm}
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                        placeholder="Describe what you checked and why."
                      />
                    </label>
                    <p className="text-xs text-ink-3">
                      Notes need 3 characters. Resolution needs 15. Closing a case does not settle an invoice or change
                      payments.
                    </p>
                    {error ? (
                      <div role="alert">
                        <p className="text-bad">{error}</p>
                        <Button
                          onClick={() => {
                            setError('')
                            setPage(1)
                            history.reload()
                            refresh()
                          }}
                        >
                          Reload history
                        </Button>
                      </div>
                    ) : confirm ? (
                      <div role="group" aria-label="Confirm decision" className="space-y-2">
                        <p>{label}? This decision will stay in the history.</p>
                        <div className="flex flex-wrap gap-2">
                          <Button disabled={busy} variant="primary" onClick={() => void save(confirm)}>
                            Confirm decision
                          </Button>
                          <Button disabled={busy} onClick={() => setConfirm('')}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <Button disabled={busy || body.trim().length < 3} onClick={() => void save('note')}>
                          Save note
                        </Button>
                        <Button
                          variant="primary"
                          disabled={busy || body.trim().length < (action === 'resolved' ? 15 : 3)}
                          onClick={() => setConfirm(action)}
                        >
                          {label}
                        </Button>
                      </div>
                    )}
                    {busy && <p role="status">Saving findings…</p>}
                  </>
                )}
              </section>
              <section>
                <h3 className="font-semibold">Investigation history</h3>
                {!h.total && <p className="mt-2 text-ink-3">No findings recorded yet.</p>}
                {h.items.map((item, i) => (
                  <article key={i} className="space-y-1 border-b border-line py-3">
                    <strong>
                      {item.before_state && item.after_state
                        ? states[item.before_state] + ' → ' + states[item.after_state]
                        : 'Note'}
                    </strong>
                    <p className="whitespace-pre-wrap break-words">{item.body}</p>
                    <p className="text-xs text-ink-3">
                      {item.author_name ?? 'Workspace member'} · {new Date(item.created_at).toLocaleString()}
                    </p>
                  </article>
                ))}
                {h.pages > 1 && (
                  <Pagination page={page} total={h.total} pageCount={h.pages} pageSize={10} onPage={setPage} />
                )}
              </section>
            </>
          )}
        </div>
      )}
    </Drawer>
  )
}
