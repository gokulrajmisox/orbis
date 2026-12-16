import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import { useReducedMotion } from './lib/hooks'

const Landing = lazy(() => import('./landing/Landing'))
const AppShell = lazy(() => import('./app/layout/AppShell'))
const Overview = lazy(() => import('./app/pages/Overview'))
const Reconciliation = lazy(() => import('./app/pages/Reconciliation'))
const Invoices = lazy(() => import('./app/pages/Invoices'))
const Transactions = lazy(() => import('./app/pages/Transactions'))
const Exceptions = lazy(() => import('./app/pages/Exceptions'))
const Reports = lazy(() => import('./app/pages/Reports'))
const Settings = lazy(() => import('./app/pages/Settings'))
const NotFound = lazy(() => import('./app/pages/NotFound'))

function BootScreen() {
  return <div className="fixed inset-0 bg-obsidian" aria-hidden />
}

export default function App() {
  const reduced = useReducedMotion()
  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reduced)
  }, [reduced])

  return (
    <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>
      <Suspense fallback={<BootScreen />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/app" element={<AppShell />}>
            <Route index element={<Overview />} />
            <Route path="reconciliation" element={<Reconciliation />} />
            <Route path="invoices" element={<Invoices />} />
            <Route path="transactions" element={<Transactions />} />
            <Route path="exceptions" element={<Exceptions />} />
            <Route path="reports" element={<Reports />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="*" element={<NotFound standalone />} />
        </Routes>
      </Suspense>
    </MotionConfig>
  )
}
