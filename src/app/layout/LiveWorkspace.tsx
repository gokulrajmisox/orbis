import '../components/investigations.css'
import { WorkspaceIdentity } from '../../services/investigations'
import { Suspense, useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { OrbisWordmark } from '../../components/Brand'
import { ErrorState } from '../../components/ui/Primitives'
import { api, type Identity } from '../../services/imports'
import { ReadScope, useApiResource, type PendingReads } from '../../lib/hooks'
import { NAV } from './nav'

export function LiveWorkspace({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const [reads] = useState<PendingReads>(() => new Map())
  return (
    <ReadScope.Provider value={reads}>
      <WorkspaceContent fallback={fallback}>{children}</WorkspaceContent>
    </ReadScope.Provider>
  )
}

function WorkspaceContent({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const identify = useCallback((signal: AbortSignal) => api<Identity>('me', 'GET', undefined, undefined, signal), [])
  const { data, error, reload } = useApiResource('session', identify)
  useEffect(() => {
    window.addEventListener('orbis:expired', reload)
    return () => window.removeEventListener('orbis:expired', reload)
  }, [reload])
  const signIn = error?.includes('Session')
  return (
    <div data-motion={data?.motion} className="workspace-stripes min-h-dvh text-ink">
      <a href="#main" className="sr-only focus:not-sr-only">
        Skip to content
      </a>
      <header className="glass-secondary !rounded-none border-b border-line">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <OrbisWordmark />
          <nav
            aria-label="Workspace"
            className="order-last flex w-full flex-wrap justify-center gap-1 lg:order-none lg:w-auto"
          >
            {NAV.filter((item) =>
              [
                '/app',
                '/app/invoices',
                '/app/transactions',
                '/app/exceptions',
                '/app/reports',
                '/app/settings',
              ].includes(item.to),
            ).map(({ to, label }) => (
              <NavLink
                key={to}
                end
                to={to}
                className={({ isActive }) =>
                  'focus-ring rounded-md px-2 py-2 text-[13px] font-medium ' +
                  (isActive ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-paper-2')
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to="/app/reconciliation"
              title="Manage workspace or sign out"
              className="focus-ring max-w-48 truncate text-xs text-ink-2"
            >
              {data?.workspaces.find((w) => w.id === data.workspaceId)?.name}
              {data && ' · Account'}
            </Link>
            <Link
              to="/app/reconciliation"
              className="focus-ring shrink-0 rounded-md bg-ink px-3 py-2 text-xs text-paper"
            >
              {data && !data.permissions.includes('write') ? 'Manage access' : 'Import CSV'}
            </Link>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-[1360px] px-3 py-6 sm:px-6">
        {signIn ? (
          <div className="mx-auto mt-16 max-w-md rounded-xl border border-line bg-surface p-8 text-center">
            <h1 className="text-xl font-semibold">Sign in to your workspace</h1>
            <p className="my-4 text-sm text-ink-3">
              Sign in to view invoices, bank activity and reconciliation results.
            </p>
            <Link
              className="focus-ring inline-block rounded-md bg-accent px-5 py-2 text-sm text-white"
              to="/app/reconciliation"
              state={{ returnTo: location.pathname + location.search }}
            >
              Sign in
            </Link>
          </div>
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : !data ? (
          fallback
        ) : !data.permissions.includes('write') ? (
          <p role="status">
            Financial records require analyst or administrator access. Contact your workspace administrator.
          </p>
        ) : (
          <Suspense key={data.id + data.workspaceId} fallback={fallback}>
            <WorkspaceIdentity.Provider value={data}>{children}</WorkspaceIdentity.Provider>
          </Suspense>
        )}
      </main>
    </div>
  )
}
