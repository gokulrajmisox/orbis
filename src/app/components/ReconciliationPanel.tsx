import { evidenceReason } from '../../lib/financial'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  api,
  type HistoryPage,
  type Identity,
  type ReconciliationRun,
  type ReconciliationResult,
  RequestError,
} from '../../services/imports'
import { Button } from '../../components/ui/Button'

const statusLabel: Record<string, string> = {
  queued: 'Queued',
  running: 'Processing',
  completed: 'Completed',
  failed: 'Failed',
  matched: 'Matched',
  amount_mismatch: 'Amount mismatch',
  duplicate: 'Duplicate candidate',
  missing_payment: 'Missing payment',
  unmatched: 'Unmatched transaction',
  pending: 'Pending reconciliation',
  manual_review: 'Manual review',
}
function money(paise: string | null, currency = 'INR') {
  if (paise === null) return 'Unavailable'
  const n = BigInt(paise),
    negative = n < 0n,
    abs = negative ? -n : n
  const whole = new Intl.NumberFormat('en-IN').format(abs / 100n)
  const fraction = String(abs % 100n).padStart(2, '0')
  return `${negative ? '-' : ''}${currency === 'INR' ? '₹' : `${currency} `}${whole}.${fraction}`
}

export function ReconciliationPanel({ history, user }: { history: HistoryPage; user: Identity }) {
  const [invoice, setInvoice] = useState(''),
    [statement, setStatement] = useState('')
  const [run, setRun] = useState<ReconciliationRun>(),
    [runs, setRuns] = useState<ReconciliationRun[]>([])
  const [results, setResults] = useState<ReconciliationResult[]>([]),
    [page, setPage] = useState(1)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [detail, setDetail] = useState<ReconciliationResult>()
  const current = useRef(0)
  const [loading, setLoading] = useState(false)
  const [last, setLast] = useState(false)
  const confirmed = history.items.filter((x) => x.status === 'confirmed')
  const refreshRuns = useCallback(async () => {
    const response = await api<{ items: ReconciliationRun[] }>('reconciliation/runs?limit=20')
    setRuns(response.items)
    return response.items
  }, [])
  const loadResults = useCallback(async (id: string, nextPage = 1) => {
    const generation = ++current.current
    setLoading(true)
    try {
      const response = await api<{ items: ReconciliationResult[]; status: string }>(
        `reconciliation/runs/${id}/results?page=${nextPage}&limit=50`,
      )
      if (generation !== current.current) return
      setLast(response.items.length < 50)
      if (response.items.length || nextPage === 1) {
        setResults(response.items)
        setPage(nextPage)
      }
    } catch (e) {
      if (generation === current.current) setError(e instanceof Error ? e.message : 'Unable to load results.')
    } finally {
      if (generation === current.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    const initial = current.current
    let live = true
    void api<{ items: ReconciliationRun[] }>('reconciliation/runs?limit=20')
      .then(async (response) => {
        if (!live) return
        setRuns(response.items)
        const requested = new URLSearchParams(window.location.search).get('runId')
        const selected = requested
          ? (response.items.find((item) => item.id === requested) ??
            (await api<{ run: ReconciliationRun }>('reconciliation/runs/' + encodeURIComponent(requested))).run)
          : (response.items.find((item) => item.status === 'queued' || item.status === 'running') ?? response.items[0])
        if (!live || initial !== current.current || !selected) return
        setRun(selected)
        if (selected.status === 'completed') await loadResults(selected.id)
      })
      .catch((e) => {
        if (live) setError(e instanceof Error ? e.message : 'Could not load reconciliation history.')
      })
    return () => {
      live = false
    }
  }, [loadResults])

  const runId = run?.id,
    runStatus = run?.status
  useEffect(() => {
    if (!runId || !runStatus || !['queued', 'running'].includes(runStatus)) return
    let live = true,
      timer = 0,
      busyPoll = false,
      attempts = 0
    const generation = current.current
    const poll = async () => {
      if (!live || busyPoll) return
      busyPoll = true
      try {
        const response = await api<{ run: ReconciliationRun }>('reconciliation/runs/' + runId)
        if (!live || generation !== current.current) return
        setRun(response.run)
        setRuns(items=>items.map(item=>item.id===response.run.id?response.run:item))
        if (response.run.status === 'completed' || response.run.status === 'failed') {
          if (response.run.status === 'completed') await loadResults(runId)
          await refreshRuns()
        } else if (++attempts >= 60) setError('Still processing. Refresh runs to check progress.')
        else timer = window.setTimeout(() => void poll(), 1500)
      } catch (e) {
        if (live) {
          setError(e instanceof Error ? e.message : 'Could not refresh status.')
        }
      } finally {
        busyPoll = false
      }
    }
    timer = window.setTimeout(() => void poll(), 700)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [runId, runStatus, refreshRuns, loadResults])

  async function start() {
    if (busy || !invoice || !statement) return
    setBusy(true)
    setError('')
    try {
      const response = await api<{ run: ReconciliationRun }>(
        'reconciliation/runs',
        'POST',
        { invoiceImport: invoice, statementImport: statement, requestKey: crypto.randomUUID() },
        user.csrfToken,
      )
      await openRun(response.run)
      await refreshRuns()
    } catch (e) {
      if (e instanceof RequestError && e.status === 409) {
        const items = await refreshRuns().catch(() => [])
        const active = items.find((item) => item.status === 'queued' || item.status === 'running')
        if (active) {
          setRun(active)
          setError('Following the workspace’s active reconciliation run.')
        } else setError('Those imports cannot start a run. Check their status and try again.')
      } else setError(e instanceof Error ? e.message : 'Could not start reconciliation.')
    } finally {
      setBusy(false)
    }
  }
  async function openRun(item: ReconciliationRun) {
    current.current++
    setLoading(false)
    setDetail(undefined)
    setRun(item)
    setResults([])
    setPage(1)
    setError('')
    if (item.status === 'completed')
      try {
        await loadResults(item.id)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load results.')
      }
  }

  return (
    <section className="import-card grid gap-4" aria-label="Reconciliation runs">
      <h2 className="font-semibold">Reconciliation</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          Confirmed invoice import
          <select value={invoice} onChange={(e) => setInvoice(e.target.value)}>
            <option value="">Select invoice CSV</option>
            {confirmed
              .filter((x) => x.kind === 'invoices')
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.filename} · {x.rows} rows
                </option>
              ))}
          </select>
        </label>
        <label>
          Confirmed bank statement
          <select value={statement} onChange={(e) => setStatement(e.target.value)}>
            <option value="">Select statement CSV</option>
            {confirmed
              .filter((x) => x.kind === 'statement')
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.filename} · {x.rows} rows
                </option>
              ))}
          </select>
        </label>
      </div>
      <Button
        variant="primary"
        disabled={!invoice || !statement || busy || (!!run && ['queued', 'running'].includes(run.status))}
        onClick={() => void start()}
      >
        {busy ? 'Starting…' : 'Run reconciliation'}
      </Button>
      {error && (
        <p role="alert" className="text-bad">
          {error}
          <Button
            onClick={() => {
              setError('')
              void refreshRuns()
                .then((items) => {
                  const selected = items.find((i) => i.id === run?.id) ?? items[0]
                  if (selected) return openRun(selected)
                })
                .catch((e) => setError(e.message))
            }}
          >
            Refresh runs
          </Button>
        </p>
      )}
      {run && (
        <div role="status" className="rounded-lg border border-line p-3">
          <strong>
            Run {run.id.slice(0, 8)} · {statusLabel[run.status] ?? run.status}
          </strong>
          {run.failureCode && <p>Run failed. Review the inputs before retrying.</p>}
          {run.status === 'completed' && (
            <p>Completed results · invoice and transaction records are displayed separately.</p>
          )}
        </div>
      )}
      {loading && (
        <div role="status" className="skeleton h-16">
          Loading results…
        </div>
      )}
      {!loading && !error && run?.status === 'completed' && !results.length && (
        <p className="rounded-lg border border-line p-4 text-sm text-ink-3">This completed run has no result rows.</p>
      )}
      {run && results.length > 0 && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Invoice / reference</th>
                  <th>Invoice amount</th>
                  <th>Bank amount</th>
                  <th>Difference</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {results.map((item) => (
                  <tr key={item.id} className="border-t border-line">
                    <td>
                      <span className="rounded-full border border-line px-2 py-1">
                        {statusLabel[item.status] ?? item.status}
                      </span>
                    </td>
                    <td>{item.invoice_number ?? item.transaction_reference ?? 'Unavailable'}</td>
                    <td>{money(item.invoice_amount, item.invoice_currency ?? 'INR')}</td>
                    <td>{money(item.transaction_amount, item.transaction_currency ?? 'INR')}</td>
                    <td>{money(item.amount_delta)}</td>
                    <td>
                      <Button onClick={() => setDetail(item)}>Evidence</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex gap-2">
            <Button disabled={loading || page <= 1} onClick={() => void loadResults(run.id, page - 1)}>
              Previous
            </Button>
            <span>Page {page}</span>
            <Button disabled={loading || last} onClick={() => void loadResults(run.id, page + 1)}>
              Next
            </Button>
          </div>
        </>
      )}
      {detail && (
        <dialog
          ref={(node) => {
            if (node && !node.open) node.showModal()
          }}
          onCancel={() => setDetail(undefined)}
          aria-modal="true"
          aria-label="Financial matching evidence"
          className="m-auto max-h-[90dvh] w-full max-w-xl overflow-auto break-words rounded-xl bg-paper p-4 backdrop:bg-black/50"
          onClick={() => setDetail(undefined)}
        >
          <div className="import-card w-full max-w-xl space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between">
              <h3 className="font-semibold">Matching evidence</h3>
              <Button onClick={() => setDetail(undefined)}>Close</Button>
            </div>
            <p>
              {statusLabel[detail.status] ?? detail.status} · {evidenceReason(detail.evidence.reason)}
            </p>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <dt>Invoice</dt>
              <dd>{detail.invoice_number ?? 'Unavailable'}</dd>
              <dt>Vendor</dt>
              <dd>{detail.vendor_name ?? 'Unavailable'}</dd>
              <dt>Invoice amount</dt>
              <dd>{money(detail.invoice_amount, detail.invoice_currency ?? 'INR')}</dd>
              <dt>Issue / due</dt>
              <dd>
                {detail.invoice_issue_date ?? 'Unavailable'} / {detail.invoice_due_date ?? 'Unavailable'}
              </dd>
              <dt>Bank reference</dt>
              <dd>{detail.transaction_reference ?? 'Unavailable'}</dd>
              <dt>Description</dt>
              <dd>{detail.transaction_description ?? 'Unavailable'}</dd>
              <dt>Bank amount</dt>
              <dd>{money(detail.transaction_amount, detail.transaction_currency ?? 'INR')}</dd>
              <dt>Posting date</dt>
              <dd>{detail.transaction_date ?? 'Unavailable'}</dd>
              <dt>Difference</dt>
              <dd>{money(detail.amount_delta)}</dd>
              <dt>Rule</dt>
              <dd>{String(detail.evidence.rule ?? run?.engine ?? 'Unavailable')}</dd>
            </dl>
            <p>
              Review recommendation:{' '}
              {detail.status === 'matched'
                ? 'No review indicated by this rule.'
                : 'Review source records and evidence before taking action.'}
            </p>
          </div>
        </dialog>
      )}
      <div>
        <h3 className="mb-2 font-medium">Run history</h3>
        {runs.length ? (
          runs.map((item) => (
            <button
              className="focus-ring block w-full border-t border-line py-2 text-left"
              key={item.id}
              onClick={() => void openRun(item)}
            >
              {new Date(item.createdAt).toLocaleString()} · {statusLabel[item.status] ?? item.status} ·{' '}
              {item.id.slice(0, 8)}
            </button>
          ))
        ) : (
          <p>No reconciliation runs yet.</p>
        )}
      </div>
    </section>
  )
}
