import type { ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, Check, X } from 'lucide-react'
import { cn } from '../../lib/format'
import { useToasts } from '../../state/review'
import { Button } from './Button'
import { GlassSurface, type GlassVariant } from './GlassSurface'

/** A layered liquid-glass panel suspended above the striped certificate canvas. */
export function Panel({
  title,
  meta,
  actions,
  children,
  className,
  bodyClassName,
  surface = 'ledger',
  interactive = false,
  id,
}: {
  title?: ReactNode
  meta?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
  surface?: GlassVariant
  interactive?: boolean
  id?: string
}) {
  return (
    <GlassSurface id={id} variant={surface} interactive={interactive} className={cn('min-w-0', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-ink/[0.07] px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
            {title && <h2 className="text-[14px] font-semibold tracking-[-0.015em]">{title}</h2>}
            {meta && <span className="text-[12px] leading-snug opacity-70">{meta}</span>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </GlassSurface>
  )
}

export function EmptyState({ title, body, action, className }: { title: string; body?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-14 text-center', className)}>
      <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden className="mb-4 text-line-3">
        <circle cx="22" cy="22" r="13" stroke="currentColor" strokeWidth="1.25" />
        <ellipse cx="22" cy="22" rx="20" ry="6.5" stroke="currentColor" strokeWidth="1.25" strokeDasharray="2 3" transform="rotate(-22 22 22)" />
      </svg>
      <p className="text-[14px] font-medium text-ink">{title}</p>
      {body && <p className="mt-1 max-w-[340px] text-[13px] leading-relaxed text-ink-3">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-14 text-center">
      <AlertTriangle size={22} className="mb-3 text-bad" aria-hidden />
      <p className="text-[14px] font-medium text-ink">Couldn’t load this view</p>
      <p className="mt-1 max-w-[340px] text-[13px] text-ink-3">{message}</p>
      {onRetry && (
        <Button className="mt-4" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn('inline-flex h-[22px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-dashed border-line-3 px-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-3', className)}
      title="All figures in this workspace are generated sample data. No real financial processing takes place."
    >
      <span className="size-1.5 rounded-full bg-accent" aria-hidden />
      Sample data
    </span>
  )
}

export function Toaster() {
  const { toasts, dismiss } = useToasts()
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[80] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:items-end sm:pr-6" aria-live="polite" role="status">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto flex w-full max-w-[380px] items-start gap-3 rounded-[10px] bg-ink px-4 py-3 text-paper shadow-float"
          >
            <span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full', t.tone === 'bad' ? 'bg-bad' : 'bg-[#3a3a42]')} aria-hidden>
              {t.tone === 'bad' ? <X size={12} /> : <Check size={12} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium">{t.title}</p>
              {t.body && <p className="mt-0.5 text-[12px] text-[#c9c8cd]">{t.body}</p>}
            </div>
            {t.action && (
              <button
                className="shrink-0 rounded px-1.5 py-0.5 text-[12.5px] font-medium text-ice hover:text-white focus-ring"
                onClick={() => {
                  t.action!.run()
                  dismiss(t.id)
                }}
              >
                {t.action.label}
              </button>
            )}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

/** Key/value list used in drawers. */
export function Facts({ items, className }: { items: Array<[string, ReactNode]>; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-2 gap-x-6 gap-y-4', className)}>
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="eyebrow mb-1.5 text-ink-3">{k}</dt>
          <dd className="truncate text-[13.5px] text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  )
}
