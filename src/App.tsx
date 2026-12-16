import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import { Preloader } from './components/Preloader'
import { useReducedMotion } from './lib/hooks'
import { useBootStore } from './state/boot'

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

class RouteErrorBoundary extends Component<
  { children: ReactNode; onError: (msg: string) => void },
  { hasError: boolean }
> {
  state = { hasError: false }
  static getDerivedStateFromError() {
    return { hasError: true }
  }
  componentDidCatch(error: Error) {
    this.props.onError(error.message || 'Critical module failed to load.')
  }
  render() {
    return this.state.hasError ? <BootScreen /> : this.props.children
  }
}

function AppReadyReporter() {
  const { pathname } = useLocation()
  useEffect(() => {
    if (pathname !== '/') {
      useBootStore.getState().mark({
        routeReady: true,
        envReady: true,
        assetsReady: true,
        interactionsReady: true,
      })
    }
  }, [pathname])
  return null
}

export default function App() {
  const reduced = useReducedMotion()
  const retryCount = useBootStore((s) => s.retryCount)
  const setError = useBootStore((s) => s.setError)

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reduced)
  }, [reduced])

  return (
    <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>
      <Preloader />
      <RouteErrorBoundary key={retryCount} onError={(msg) => setError(msg)}>
        <Suspense fallback={<BootScreen />}>
          <Routes key={retryCount}>
            <Route path="/" element={<Landing />} />
            <Route
              path="/app"
              element={
                <>
                  <AppReadyReporter />
                  <AppShell />
                </>
              }
            >
              <Route index element={<Overview />} />
              <Route path="reconciliation" element={<Reconciliation />} />
              <Route path="invoices" element={<Invoices />} />
              <Route path="transactions" element={<Transactions />} />
              <Route path="exceptions" element={<Exceptions />} />
              <Route path="reports" element={<Reports />} />
              <Route path="settings" element={<Settings />} />
              <Route path="*" element={<NotFound />} />
            </Route>
            <Route
              path="*"
              element={
                <>
                  <AppReadyReporter />
                  <NotFound standalone />
                </>
              }
            />
          </Routes>
        </Suspense>
      </RouteErrorBoundary>
    </MotionConfig>
  )
}
