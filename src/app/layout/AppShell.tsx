import { Suspense, useEffect, useState } from 'react'
import { useLocation, useOutlet } from 'react-router-dom'
import { LiveWorkspace } from './LiveWorkspace'
import { titleFor } from './nav'


function PageFallback() {
  return (
    <div className="space-y-4 p-1" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-5 w-48" />
      <div className="skeleton h-[120px] w-full" />
      <div className="skeleton h-[320px] w-full" />
    </div>
  )
}

export default function AppShell() {
  const [session, setSession] = useState(0)
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'orbis.session-change') setSession((n) => n + 1)
    }
    const onRestore = (event: PageTransitionEvent) => {
      if (event.persisted) setSession((n) => n + 1)
    }
    const channel = new BroadcastChannel('orbis.session-change')
    channel.onmessage = () => setSession((n) => n + 1)
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', onRestore)
    return () => {
      channel.close()
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', onRestore)
    }
  }, [])
  return <WorkspaceShell key={session} />
}

function WorkspaceShell() {
  const location = useLocation()
  const outlet = useOutlet()
  const current = titleFor(location.pathname)

  useEffect(() => {
    document.title = `${current?.label ?? 'ORBIS'} — ORBIS`
    const meta = document.querySelector('meta[name="theme-color"]')
    meta?.setAttribute('content', '#f6f4ef')
    return () => meta?.setAttribute('content', '#07070a')
  }, [current])

  if (current && ['/app', '/app/invoices', '/app/transactions', '/app/exceptions', '/app/reports', '/app/settings'].includes(current.to)) {
    return <LiveWorkspace fallback={<PageFallback />}>{outlet}</LiveWorkspace>
  }

  // Keep demo balances, mock profiles and notifications out of live imports.
  if (current?.to === '/app/reconciliation') {
    return (
      <main id="main" className="workspace-stripes min-h-dvh text-ink">
        <Suspense fallback={<PageFallback />}>{outlet}</Suspense>
      </main>
    )
  }

  return <Suspense fallback={<PageFallback />}>{outlet}</Suspense>
}
