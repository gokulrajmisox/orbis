import { useCallback, useContext, useState } from 'react'
import { Link } from 'react-router-dom'
import { WorkspaceIdentity } from '../../services/investigations'
import { api } from '../../services/imports'
import { useApiResource, useDebounced } from '../../lib/hooks'
import { Button } from '../../components/ui/Button'
import { ErrorState } from '../../components/ui/Primitives'
import './imports.css'
import '../components/investigations.css'

type Entry = { id: string; name: string; code: string; last_four?: string; active: boolean; version: number }
type Directory = { items: Entry[]; more: boolean }
type Prefs = { motion: string; version: number }
const card = 'rounded-xl border border-line bg-surface p-5 space-y-4 min-w-0'
const input = 'focus-ring mt-1 block w-full rounded-lg border border-line bg-white p-2 text-sm'
export default function Settings() {
  const user = useContext(WorkspaceIdentity)!
  const [bank, setBank] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const prefs = useApiResource(
    'preferences',
    useCallback((signal: AbortSignal) => api<Prefs>('me/preferences', 'GET', undefined, undefined, signal), []),
  )
  return (
    <div className="space-y-5 text-sm">
      <h1 className="text-3xl font-semibold">Settings</h1>
      <section className={card}>
        <h2 className="text-lg font-semibold">
          {user.name} · {user.workspaces.find((w) => w.id === user.workspaceId)?.name}
        </h2>
        <Link to="/app/reconciliation" className="focus-ring text-accent underline">
          Switch workspace or sign out
        </Link>
        {prefs.error ? (
          <ErrorState message={prefs.error} onRetry={prefs.reload} />
        ) : !prefs.data ? (
          <div className="skeleton h-12" />
        ) : (
          <form
            key={prefs.data.version}
            className="flex flex-wrap items-end gap-3"
            onSubmit={async (e) => {
              e.preventDefault()
              if (busy || !prefs.data) return
              const motion = new FormData(e.currentTarget).get('motion')
              setBusy(true)
              setMessage('')
              try {
                await api('me/preferences', 'PATCH', { motion, version: prefs.data.version }, user.csrfToken)
                window.location.reload()
              } catch (err) {
                setMessage(err instanceof Error ? err.message : 'Refresh and retry.')
                prefs.reload()
                setBusy(false)
              }
            }}
          >
            <label>
              Workspace motion
              <select className={input} name="motion" defaultValue={prefs.data.motion}>
                <option value="system">Use device setting</option>
                <option value="reduced">Reduce motion</option>
                {prefs.data.motion === 'full' && <option value="full">Full motion</option>}
              </select>
            </label>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Save preference'}
            </Button>
          </form>
        )}
        {message && <p role="alert">{message}</p>}
      </section>
      <div className="flex gap-2">
        {['Vendors', 'Bank accounts'].map((name, i) => (
          <Button
            key={name}
            aria-pressed={bank === !!i}
            variant={bank === !!i ? 'primary' : 'secondary'}
            onClick={() => setBank(!!i)}
          >
            {name}
          </Button>
        ))}
      </div>
      <DirectoryList key={String(bank)} bank={bank} />
    </div>
  )
}
function DirectoryList({ bank }: { bank: boolean }) {
  const user = useContext(WorkspaceIdentity)!
  const admin = user.permissions.includes('admin')
  const path = 'directory/' + (bank ? 'accounts' : 'vendors'),
    noun = bank ? 'bank account' : 'vendor'
  const [search, setSearch] = useState(''),
    [page, setPage] = useState(1)
  const term = useDebounced(search, 300)
  const url = path + '?page=' + page + '&search=' + encodeURIComponent(term)
  const list = useApiResource(
    'directory:' + url,
    useCallback((signal: AbortSignal) => api<Directory>(url, 'GET', undefined, undefined, signal), [url]),
  )
  const [edit, setEdit] = useState<Entry | null>(),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('')
  return (
    <section className={card}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="grow">
          Search {noun}s
          <input
            type="search"
            maxLength={100}
            className={input}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
          />
        </label>
        {admin ? (
          <Button
            disabled={busy}
            onClick={() => {
              setNotice('')
              setEdit(null)
            }}
          >
            Add {noun}
          </Button>
        ) : (
          <span>Ask an administrator to change entries.</span>
        )}
      </div>
      {edit !== undefined && (
        <form
          key={edit?.id ?? 'new'}
          className="grid gap-4 rounded-lg bg-paper-2 p-4 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy) return
            const data = new FormData(e.currentTarget),
              name = String(data.get('name')).trim(),
              active = data.has('active')
            if (!name) {
              setNotice('Enter a display name.')
              return
            }
            if (
              !window.confirm(
                edit
                  ? 'Save changes to ' + edit.code + '? Inactive entries cannot be used for new imports.'
                  : 'Create this ' + noun + '? The code cannot be changed later.',
              )
            )
              return
            setBusy(true)
            setNotice('')
            try {
              const code = edit?.code ?? String(data.get('code')).toUpperCase()
              await api(
                path,
                edit ? 'PATCH' : 'POST',
                edit
                  ? { id: edit.id, version: edit.version, name, active }
                  : { code, name, ...(bank ? { lastFour: data.get('lastFour') } : {}) },
                user.csrfToken,
              )
              setEdit(undefined)
              setNotice('Saved ' + code)
              setPage(1)
              setSearch(code)
              if (page === 1 && term === code) list.reload()
            } catch (err) {
              setNotice(err instanceof Error ? err.message : 'Refresh and try again.')
              list.reload()
            } finally {
              setBusy(false)
            }
          }}
        >
          <label>
            Display name
            <input
              className={input}
              autoComplete="off"
              name="name"
              required
              maxLength={100}
              defaultValue={edit?.name}
            />
          </label>
          <label>
            Unique code
            <input
              className={input}
              name="code"
              required
              disabled={!!edit}
              defaultValue={edit?.code}
              maxLength={32}
              pattern="[A-Za-z0-9][A-Za-z0-9_\x2D]{0,31}"
              title="Letters, digits, underscore or hyphen. Start with a letter or digit."
            />
          </label>
          {bank && !edit && (
            <label>
              Last four digits only
              <input className={input} name="lastFour" required inputMode="numeric" maxLength={4} pattern="[0-9]{4}" />
            </label>
          )}
          {edit && (
            <label>
              <input type="checkbox" name="active" defaultChecked={edit.active} /> Active
            </label>
          )}
          <div className="flex items-end gap-2">
            <Button type="submit" disabled={busy} variant="primary">
              {busy ? 'Saving…' : 'Save entry'}
            </Button>
            <Button type="button" disabled={busy} onClick={() => setEdit(undefined)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      <p role="status">{notice}</p>
      {list.error ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : !list.data || term !== search ? (
        <div className="skeleton h-28" />
      ) : (
        <>
          <ul>
            {list.data.items.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center gap-3 border-t border-line py-3">
                <div className="min-w-0 grow break-all">
                  <strong>{entry.name}</strong> {entry.last_four && '•••• ' + entry.last_four}
                  <p>{entry.code}</p>
                </div>
                <span className={entry.active ? 'text-green-800' : 'text-ink-3'}>
                  {entry.active ? 'Active' : 'Inactive'}
                </span>
                {admin && (
                  <Button
                    disabled={busy}
                    aria-label={'Edit ' + entry.code}
                    onClick={() => {
                      setNotice('')
                      setEdit(entry)
                    }}
                  >
                    Edit
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {!list.data.items.length && <p>No {noun}s found. Check the code or ask an administrator.</p>}
          <div className="flex items-center gap-3">
            <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            Page {page}
            <Button disabled={!list.data.more} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </div>
        </>
      )}
    </section>
  )
}
