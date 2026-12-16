import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Button } from '../../components/ui/Button'

export default function NotFound({ standalone = false }: { standalone?: boolean }) {
  return (
    <div className={standalone ? 'grid min-h-dvh place-items-center bg-paper px-6 text-ink' : 'grid min-h-[60vh] place-items-center px-6'}>
      <div className="max-w-[420px] text-center">
        <p className="eyebrow text-ink-3">404 · Route not found</p>
        <h1 className="mt-3 text-[28px] font-semibold tracking-[-0.03em] text-ink">Nothing at this coordinate.</h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-ink-3">
          The page you requested does not exist in this ORBIS frontend workspace.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Link to="/app">
            <Button variant="primary" size="sm" icon={<ArrowLeft />}>
              Overview
            </Button>
          </Link>
          <Link to="/">
            <Button variant="secondary" size="sm">
              ORBIS experience
            </Button>
          </Link>
        </div>
      </div>
    </div>
  )
}
