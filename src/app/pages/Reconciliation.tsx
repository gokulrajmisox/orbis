import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, RefreshCw } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { PageHeader } from '../components/PageHeader'
import { UploadZone } from '../components/UploadZone'
import { ReconciliationPanel } from '../components/ReconciliationPanel'
import { api, RequestError, type Receipt, type Identity, type HistoryPage, type Issue } from '../../services/imports'
import { formatPaise } from '../../lib/financial'
import './imports.css'
import '../components/investigations.css'

export default function Reconciliation() {
  const navigate = useNavigate()
  const { state } = useLocation()
  const [user, setUser] = useState<Identity>()
  const [destination, setDestination] = useState<Identity['workspaces'][number]>()
  const [history, setHistory] = useState<HistoryPage>()
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Receipt>()
  const [busy, setBusy] = useState('Checking session')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const running = useRef(false)
  const [retry, setRetry] = useState<(() => void) | null>(null)
  const [reset, setReset] = useState(0)
  function clear() {
    setUser(undefined)
    setHistory(undefined)
    setSelected(undefined)
    setNotice('')
    setPage(1)
    setRetry(null)
  }
  async function run(label: string, task: () => Promise<void>, canRetry = true) {
    if (running.current) return
    running.current = true
    setBusy(label)
    setError('')
    setNotice('')
    setRetry(null)
    try {
      await task()
    } catch (e) {
      if (e instanceof RequestError && e.status === 401) clear()
      else if (canRetry && (!(e instanceof RequestError) || e.status === 0 || e.status >= 500))
        setRetry(() => () => void run(label, task))
      setError(e instanceof Error ? e.message : 'Please retry.')
    } finally {
      running.current = false
      setBusy('')
    }
  }
  async function load(n = 1) {
    const data = await api<HistoryPage>('imports?page=' + n)
    setHistory(data)
    setPage(n)
  }
  async function connect() {
    const me = await api<Identity>('me')
    setUser(me)
    if (me.permissions.includes('write')) await load()
  }
  useEffect(() => {
    window.addEventListener('orbis:expired', clear)
    void run('Checking session', async () => {
      try {
        await connect()
      } catch (e) {
        if (!(e instanceof RequestError && e.status === 401)) throw e
      }
    })
    return () => window.removeEventListener('orbis:expired', clear)
  }, [])
  function open(id: string, n = 1) {
    void run('Loading preview', async () => {
      setSelected(await api<Receipt>('imports/' + id + '?page=' + n))
      setIssuePage(n)
    })
  }
  const [issuePage, setIssuePage] = useState(1)
  useEffect(() => {
    if (selected?.status !== 'processing') return
    let stopped = false,
      attempts = 0
    let timer: number
    async function poll(id: string) {
      try {
        const current = await api<Receipt>('imports/' + id)
        if (stopped) return
        if (current.status === 'processing') {
          if (++attempts < 24) timer = window.setTimeout(() => void poll(id), 2500)
          else setNotice('Check progress or reopen this import from history.')
          return
        }
        setSelected(current)
        setHistory((h) => h && { ...h, items: h.items.map((i) => (i.id === id ? current : i)) })
        setNotice(
          current.status === 'confirmed'
            ? 'Import confirmed. ' + current.rows + ' records saved.'
            : 'Review this draft before retrying.',
        )
      } catch (e) {
        if (stopped) return
        if (e instanceof RequestError && e.status === 401) clear()
        setError(e instanceof Error ? e.message : 'Check progress from history.')
      }
    }
    timer = window.setTimeout(() => void poll(selected.id), 2500)
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [selected])
  function save(url: string, method: string, body: object, label: string) {
    void run(
      label,
      async () => {
        const data = await api<Receipt>(url, method, body, user?.csrfToken)
        setIssuePage(1)
        if (data.status === 'expired') {
          setSelected(undefined)
          setNotice('Draft discarded.')
        } else {
          setSelected(data)
          if (data.duplicate) setNotice('This file already exists. Opened the previous import.')
          else if (data.status === 'confirmed') setNotice('Import confirmed. ' + data.rows + ' records saved.')
          else if (data.status === 'processing')
            setNotice('Saving records in the background. Reopen from history to check progress.')
          else if (data.errors) setNotice('Review the highlighted issues before continuing.')
          else setNotice('Preview updated. Review before confirming.')
        }
        if (method === 'POST' && url.includes('?')) setReset((x) => x + 1)
        setHistory(
          (h) =>
            h && {
              ...h,
              more: h.more || (h.items.length === 50 && !h.items.some((x) => x.id === data.id)),
              items: [...(data.status === 'expired' ? [] : [data]), ...h.items.filter((x) => x.id !== data.id)].slice(
                0,
                50,
              ),
            },
        )
      },
      false,
    )
  }
  const locked = !!busy
  return (
    <div data-motion={user?.motion} className="imports mx-auto max-w-[1260px] px-4 pb-16 pt-5 sm:px-8">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
        <Link to="/app" className="focus-ring inline-flex items-center gap-2">
          <ArrowLeft size={15} />
          Workspace overview
        </Link>
        {user && (
          <div className="flex flex-wrap items-center gap-3">
            <span>
              {user.workspaces.find((w) => w.id === user.workspaceId)?.name} · {user.name}
            </span>
            {user.workspaces.length > 1 && (
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  const nextId = new FormData(event.currentTarget).get('destination')
                  const next = user.workspaces.find((item) => item.id === nextId)
                  if (!next || next.id === user.workspaceId) return
                  void run('Changing workspace', async () => {
                    await api('auth/logout', 'POST', undefined, user.csrfToken)
                    clear()
                    setDestination(next)
                  })
                }}
              >
                <select
                  name="destination"
                  aria-label="Choose workspace"
                  className="max-w-48"
                  required
                  defaultValue=""
                  disabled={locked}
                >
                  <option value="" disabled>
                    Choose workspace
                  </option>
                  {user.workspaces
                    .filter((item) => item.id !== user.workspaceId)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                </select>
                <Button type="submit" disabled={locked}>
                  Switch and sign in
                </Button>
              </form>
            )}
            <Button
              disabled={locked}
              onClick={() =>
                void run('Signing out', async () => {
                  await api('auth/logout', 'POST', undefined, user.csrfToken)
                  clear()
                })
              }
            >
              Sign out
            </Button>
          </div>
        )}
      </div>
      <PageHeader
        index="01"
        section="Reconciliation"
        title="Financial"
        accent="imports"
        subtitle="Import financial records, reconcile confirmed files, and review matching evidence."
      />
      <div className="sticky top-1 z-10 my-3 min-h-7" role="status" aria-live="polite">
        {busy ? (
          <div className="import-message">
            <progress aria-label={busy} />
            {busy}…
          </div>
        ) : error ? (
          <div className="import-message text-bad" role="alert">
            {error}
            {retry && <Button onClick={() => retry?.()}>Retry</Button>}
          </div>
        ) : notice ? (
          <div className="import-message">
            <CheckCircle2 size={16} />
            {notice}
          </div>
        ) : null}
      </div>
      {!user ? (
        busy === 'Checking session' ? (
          <div className="skeleton mx-auto h-64 max-w-sm" />
        ) : (
          <form
            className="import-card mx-auto mt-10 grid max-w-sm gap-5"
            onSubmit={(e) => {
              e.preventDefault()
              const form = new FormData(e.currentTarget)
              void run(
                'Signing in',
                async () => {
                  await api('auth/login', 'POST', {
                    email: form.get('email'),
                    password: form.get('password'),
                    workspaceId: destination?.id,
                  })
                  setDestination(undefined)
                  const target = state?.returnTo
                  if (
                    typeof target === 'string' &&
                    /^\/app(?:\/(?:invoices|transactions|reports|settings|exceptions))?(?:\?|$)/.test(target)
                  )
                    navigate(target, { replace: true })
                  else await connect()
                },
                false,
              )
            }}
          >
            <h2 className="text-xl font-semibold">Sign in to {destination?.name ?? 'your workspace'}</h2>
            {destination && (
              <button type="button" className="focus-ring text-accent" onClick={() => setDestination(undefined)}>
                Use default workspace
              </button>
            )}
            <label>
              Work email
              <input type="email" name="email" autoComplete="username" required />
            </label>
            <label>
              Password
              <input type="password" name="password" autoComplete="current-password" required />
            </label>
            <Button type="submit" variant="primary" disabled={locked}>
              Sign in
            </Button>
          </form>
        )
      ) : !user.permissions.includes('write') ? (
        <p>Contact your workspace administrator for import permission.</p>
      ) : !history ? (
        <div className="import-card">
          {busy ? (
            'Loading workspace…'
          ) : (
            <Button onClick={() => void run('Loading history', () => load())}>Load workspace</Button>
          )}
        </div>
      ) : (
        <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[350px_minmax(0,1fr)]">
          <UploadZone
            key={reset}
            accounts={history.accounts}
            busy={locked}
            upload={(url, file) => {
              const data = new FormData()
              data.append('file', file)
              save(url, 'POST', data, 'Uploading and validating')
            }}
          />
          <div className="grid min-w-0 gap-5">
            <ReconciliationPanel history={history} user={user} />
            {selected && (
              <Review
                key={selected.id + selected.preview?.version + selected.status}
                item={selected}
                account={history.accounts.find((a) => a.id === selected.account_id)?.label}
                busy={locked}
                save={save}
                close={() => setSelected(undefined)}
                page={issuePage}
                showPage={(n) => open(selected.id, n)}
              />
            )}
            <section className="import-card">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold">Import history</h2>
                <Button
                  icon={<RefreshCw />}
                  disabled={locked}
                  onClick={() => void run('Refreshing history', () => load(page))}
                >
                  Refresh
                </Button>
              </div>
              {!history.items.length && (
                <p className="py-12 text-center text-ink-3">No imports yet. Upload a CSV to preview its records.</p>
              )}
              {history.items.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  disabled={locked}
                  className="focus-ring flex w-full items-center justify-between gap-3 border-t border-line py-3 text-left hover:bg-paper-2"
                  onClick={() => open(item.id)}
                >
                  <span className="min-w-0">
                    <strong className="block truncate">{item.filename}</strong>
                    <small>
                      {new Date(item.created_at).toLocaleDateString()} · {item.kind} · {item.rows}{' '}
                      {item.rows === 1 ? 'row' : 'rows'} {item.parser === 'synthetic-v1' ? '· Synthetic fixture' : ''}
                    </small>
                  </span>
                  <span className="rounded bg-paper-2 px-2 py-1 text-xs capitalize">{item.status}</span>
                </button>
              ))}
              {(history.more || page > 1) && (
                <div className="flex justify-between">
                  <Button
                    disabled={locked || page === 1}
                    onClick={() => void run('Loading history', () => load(page - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    disabled={locked || !history.more}
                    onClick={() => void run('Loading history', () => load(page + 1))}
                  >
                    Next
                  </Button>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  )
}
function Review({
  item,
  account,
  busy,
  save,
  close,
  page,
  showPage,
}: {
  item: Receipt
  account?: string
  busy: boolean
  save: (path: string, method: string, body: object, label: string) => void
  close: () => void
  page: number
  showPage: (n: number) => void
}) {
  const preview = item.preview
  const [mapping, setMapping] = useState(preview?.mapping ?? {})
  const [ack, setAck] = useState(false)
  const [complete, setComplete] = useState<boolean>()
  const [discard, setDiscard] = useState(false)
  const [dirty, setDirty] = useState(false)
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    panel.current?.focus()
  }, [])
  const path = 'imports/' + item.id
  const confirmed = item.status === 'confirmed' || item.status === 'processing'
  const statement = item.kind === 'statement'
  const issues = (rows: Issue[]) =>
    rows.map((e, i) => (
      <li key={i}>
        Row {e.row} · {e.field.replaceAll('_', ' ')} — {e.message}
      </li>
    ))
  return (
    <section tabIndex={-1} ref={panel} aria-label="Import review" className="import-card grid gap-4 outline-none">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-all font-semibold">{item.filename}</h2>
          <p>
            {item.rows} {item.rows === 1 ? 'row' : 'rows'} · {item.status}{' '}
            {statement ? ' · ' + account + ' · ' + item.coverage_from + ' to ' + item.coverage_to : ''}
          </p>
        </div>
        <Button disabled={busy} onClick={close}>
          Close
        </Button>
      </div>
      {item.processingError && (
        <p role="alert">Save failed. {item.processingError.replaceAll('_', ' ').toLowerCase()}. Review and retry.</p>
      )}
      {item.status === 'processing' && <Button onClick={() => showPage(1)}>Check progress</Button>}
      {preview && (
        <>
          {!confirmed && (
            <details open={item.issues?.some((e) => e.row === 1)}>
              <summary className="cursor-pointer font-semibold">Column mapping</summary>
              <p className="mt-2 text-xs">
                Choose each source once. * Required.{' '}
                {statement
                  ? 'Also map debit/credit, signed amount or amount with direction.'
                  : 'Also map vendor name or vendor code.'}
              </p>
              <div className="my-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {preview.fields.map((f) => (
                  <label key={f}>
                    {f.replaceAll('_', ' ')}
                    {(statement
                      ? ['date', 'reference', 'currency', 'description']
                      : ['invoice_number', 'issue_date', 'due_date', 'amount', 'currency']
                    ).includes(f)
                      ? ' *'
                      : ''}
                    <select
                      disabled={busy}
                      value={mapping[f] ?? ''}
                      onChange={(e) => {
                        const next = { ...mapping }
                        if (e.target.value === '') delete next[f]
                        else next[f] = Number(e.target.value)
                        setMapping(next)
                        setDirty(true)
                      }}
                    >
                      <option value="">Not mapped</option>
                      {preview.headers.map((h, i) => (
                        <option value={i} key={i}>
                          {i + 1} · {h}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <Button
                disabled={busy}
                onClick={() =>
                  save(path + '/mapping', 'PATCH', { version: preview.version, mapping }, 'Validating columns')
                }
              >
                Apply mapping
              </Button>
            </details>
          )}
          {dirty && <p>Apply your changes to update the preview.</p>}
          {item.errors > 0 && (
            <div className="rounded-lg bg-bad-soft p-3 text-bad">
              <strong>{item.errors} issues · Correct the mapping or upload a corrected file.</strong>
              <ul className="my-2 max-h-48 overflow-auto">{issues(item.issues ?? [])}</ul>
              {item.errors > 1000 && <p>Showing the first 1,000 issues.</p>}
              {item.errors > 50 && (
                <div className="flex gap-3">
                  <Button disabled={busy || page === 1} onClick={() => showPage(page - 1)}>
                    Previous errors
                  </Button>
                  <Button
                    disabled={busy || page * 50 >= Math.min(1000, item.errors)}
                    onClick={() => showPage(page + 1)}
                  >
                    Next errors
                  </Button>
                </div>
              )}
            </div>
          )}
          <div className="min-w-0">
            <h3 className="mb-2 font-semibold">
              Source preview · {preview.values.length} of {item.rows}
            </h3>
            <div
              tabIndex={0}
              role="region"
              aria-label="Source rows"
              className="max-h-72 overflow-auto rounded-lg border border-line"
            >
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-paper">
                  <tr>
                    <th>Row</th>
                    {preview.headers.map((h, i) => (
                      <th key={i}>{h}</th>
                    ))}
                    <th>Amount (INR)</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.values.map((row, i) => (
                    <tr key={i}>
                      <td>{i + 2}</td>
                      {row.map((v, j) => (
                        <td key={j}>{v}</td>
                      ))}
                      <td>
                        {preview.normalized[i]?.direction}{' '}
                        {preview.normalized[i]?.amount ? formatPaise(preview.normalized[i].amount) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {preview.warningCount > 0 && (
            <div>
              <p>{preview.warningCount} possible duplicate invoices. All will be preserved.</p>
              <ul>{issues(preview.warnings)}</ul>
              {!confirmed && (
                <label>
                  <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I reviewed the
                  duplicate candidates
                </label>
              )}
            </div>
          )}
          {!confirmed && (
            <>
              {statement && (
                <label>
                  Statement coverage
                  <select
                    required
                    value={complete === undefined ? '' : String(complete)}
                    onChange={(e) => setComplete(e.target.value === '' ? undefined : e.target.value === 'true')}
                  >
                    <option value="">Choose coverage</option>
                    <option value="false">Partial or uncertain</option>
                    <option value="true">I confirm all payments for the full period are included</option>
                  </select>
                  Missing payments require confirmed complete coverage.
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  disabled={
                    busy ||
                    dirty ||
                    (statement && complete === undefined) ||
                    item.status !== 'ready' ||
                    (!!preview.warningCount && !ack)
                  }
                  onClick={() =>
                    save(
                      path + '/confirm',
                      'POST',
                      { version: preview.version, complete, acceptDuplicates: ack },
                      'Saving financial records',
                    )
                  }
                >
                  Confirm import
                </Button>
                <Button
                  disabled={busy}
                  onClick={() =>
                    discard ? save(path, 'DELETE', { version: preview.version }, 'Discarding draft') : setDiscard(true)
                  }
                >
                  {discard ? 'Confirm discard' : 'Discard draft'}
                </Button>
                {discard && <Button onClick={() => setDiscard(false)}>Cancel</Button>}
              </div>
            </>
          )}
        </>
      )}
    </section>
  )
}
