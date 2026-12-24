import { cloneElement, Suspense, useCallback, useEffect, useMemo, useState, type ReactElement } from 'react'
import { useLocation, useOutlet } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { exceptions } from '../../data/mock/dataset'
import { cn } from '../../lib/format'
import { useMediaQuery } from '../../lib/hooks'
import { usePrefs } from '../../state/prefs'
import { reviewStateOf, useReview } from '../../state/review'
import { Toaster } from '../../components/ui/Primitives'
import { CommandPalette } from './CommandPalette'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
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
  const location = useLocation()
  const outlet = useOutlet()
  const collapsedPref = usePrefs((s) => s.sidebarCollapsed)
  const setPrefs = usePrefs((s) => s.set)
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const isTabletUp = useMediaQuery('(min-width: 768px)')
  const collapsed = isDesktop ? collapsedPref : true
  const [sheet, setSheet] = useState(false)
  const [palette, setPalette] = useState(false)
  const states = useReview((s) => s.states)
  const openExceptions = useMemo(() => exceptions.filter((e) => reviewStateOf(states, e.id) === 'open').length, [states])
  const current = titleFor(location.pathname)

  useEffect(() => {
    document.title = `${current?.label ?? 'ORBIS'} — ORBIS`
    const meta = document.querySelector('meta[name="theme-color"]')
    meta?.setAttribute('content', '#f6f4ef')
    return () => meta?.setAttribute('content', '#07070a')
  }, [current])

  useEffect(() => setSheet(false), [location.pathname])
  useEffect(() => {
    if (isTabletUp) setSheet(false)
  }, [isTabletUp])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette((p) => !p)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const toggle = useCallback(() => setPrefs({ sidebarCollapsed: !collapsedPref }), [collapsedPref, setPrefs])
  const openSheet = useCallback(() => setSheet(true), [])
  const openPalette = useCallback(() => setPalette(true), [])
  const closeSheet = useCallback(() => setSheet(false), [])

  // entrance from the immersive experience
  const [fromLanding] = useState(() => {
    const v = sessionStorage.getItem('orbis.enter') === '1'
    sessionStorage.removeItem('orbis.enter')
    return v
  })

  // Keep demo balances, mock profiles and notifications out of live imports.
  if (current?.to === '/app/reconciliation') {
    return <main id="main" className="workspace-stripes min-h-dvh text-ink">
      <Suspense fallback={<PageFallback />}>{outlet}</Suspense>
    </main>
  }

  return (
    <div className="workspace-stripes relative flex min-h-dvh overflow-x-clip text-ink">
      <a href="#main" className="sr-only z-[90] rounded bg-ink px-3 py-2 text-paper focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>

      {/* Desktop / tablet rail */}
      <aside
        className={cn(
          'glass-secondary sticky top-0 hidden h-dvh shrink-0 !rounded-none !border-y-0 !border-l-0 border-r border-ink/[0.08] transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] md:block',
          collapsed ? 'w-[64px]' : 'w-[236px]',
        )}
      >
        <Sidebar collapsed={collapsed} onToggle={isDesktop ? toggle : undefined} openExceptions={openExceptions} />
      </aside>

      {/* Mobile sheet */}
      <AnimatePresence>
        {sheet && (
          <div className="fixed inset-0 z-[65] md:hidden">
            <motion.div className="absolute inset-0 bg-ink/30" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={closeSheet} />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label="Navigation"
              className="absolute inset-y-0 left-0 w-[min(300px,86vw)] border-r border-line bg-paper shadow-float"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
              onKeyDown={(e) => e.key === 'Escape' && closeSheet()}
            >
              <button onClick={closeSheet} className="absolute right-3 top-3 z-10 grid size-8 place-items-center rounded-md text-ink-3 hover:bg-paper-2 focus-ring" aria-label="Close navigation" autoFocus>
                <X size={17} />
              </button>
              <Sidebar collapsed={false} openExceptions={openExceptions} onNavigate={closeSheet} variant="sheet" />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar current={current} onMenu={openSheet} onSearch={openPalette} />
        <main id="main" className="min-w-0 flex-1 px-3 pb-16 pt-5 sm:px-5 sm:pt-6 lg:px-7 lg:pt-7">
          <div className="mx-auto w-full max-w-[1320px]">
            <AnimatePresence mode="wait" initial={fromLanding}>
              <motion.div
                key={location.pathname}
                initial={fromLanding ? { opacity: 0, y: 14 } : { opacity: 0 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: fromLanding ? 0.55 : 0.2, ease: [0.16, 1, 0.3, 1], delay: fromLanding ? 0.1 : 0 }}
              >
                <Suspense fallback={<PageFallback />}>{outlet && cloneElement(outlet as ReactElement)}</Suspense>
              </motion.div>
            </AnimatePresence>
          </div>
        </main>
      </div>

      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <Toaster />

      {fromLanding && (
        <motion.div
          className="pointer-events-none fixed inset-0 z-[100] bg-warm"
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1], delay: 0.05 }}
          aria-hidden
        />
      )}
    </div>
  )
}
