import { useCallback, useId, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '../../lib/format'
import { useOnClickOutside } from '../../lib/hooks'

export interface Option<V extends string> {
  value: V
  label: string
  count?: number
}

/** Accessible listbox-style select with keyboard support. */
export function Select<V extends string>({
  value,
  onChange,
  options,
  label,
  className,
  align = 'left',
}: {
  value: V
  onChange: (v: V) => void
  options: Option<V>[]
  label: string
  className?: string
  align?: 'left' | 'right'
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const id = useId()
  const close = useCallback(() => setOpen(false), [])
  useOnClickOutside(root, close, open)
  const current = options.find((o) => o.value === value)

  const openMenu = () => {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)))
    setOpen(true)
  }
  const choose = (i: number) => {
    onChange(options[i].value)
    setOpen(false)
    btn.current?.focus()
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      openMenu()
      return
    }
    if (!open) return
    if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => (a + 1) % options.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (a - 1 + options.length) % options.length)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      choose(active)
    } else if (e.key === 'Tab') setOpen(false)
  }

  return (
    <div ref={root} className={cn('relative', className)}>
      <button
        ref={btn}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`${label}: ${current?.label}`}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onKey}
        className="flex h-9 w-full items-center gap-2 rounded-[7px] border border-line-2 bg-surface pl-3 pr-2.5 text-left text-[13px] shadow-[0_1px_1px_rgb(23_23_26/0.04)] transition-colors hover:border-line-3 focus-ring"
      >
        <span className="eyebrow shrink-0 text-ink-3">{label}</span>
        <span className="min-w-0 flex-1 truncate font-medium text-ink">{current?.label}</span>
        <ChevronDown size={14} className={cn('shrink-0 text-ink-3 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            id={id}
            role="listbox"
            aria-label={label}
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className={cn(
              'absolute z-40 mt-1.5 min-w-full origin-top overflow-hidden rounded-[9px] border border-line bg-surface p-1 shadow-float',
              align === 'right' ? 'right-0' : 'left-0',
            )}
          >
            {options.map((o, i) => (
              <li
                key={o.value}
                role="option"
                aria-selected={o.value === value}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
                className={cn(
                  'flex cursor-pointer items-center gap-3 whitespace-nowrap rounded-[6px] px-2.5 py-2 text-[13px] text-ink-2',
                  i === active && 'bg-paper-2 text-ink',
                )}
              >
                <Check size={14} className={cn('shrink-0', o.value === value ? 'text-accent' : 'opacity-0')} aria-hidden />
                <span className="flex-1">{o.label}</span>
                {o.count !== undefined && <span className="tnum font-mono text-[11px] text-ink-3">{o.count}</span>}
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Generic popover menu used by the top bar. */
export function Popover({
  open,
  onClose,
  anchor,
  children,
  className,
  mobileFullWidth = false,
}: {
  open: boolean
  onClose: () => void
  anchor: ReactNode
  children: ReactNode
  className?: string
  mobileFullWidth?: boolean
}) {
  const root = useRef<HTMLDivElement>(null)
  useOnClickOutside(root, onClose, open)
  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation()
          onClose()
          ;(root.current?.querySelector('button') as HTMLButtonElement | null)?.focus()
        }
      }}
    >
      {anchor}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className={cn(
              'z-50 rounded-[10px] border border-line bg-surface shadow-float',
              mobileFullWidth
                ? 'max-sm:fixed max-sm:inset-x-3 max-sm:top-16 sm:absolute sm:right-0 sm:mt-2 sm:origin-top-right'
                : 'absolute right-0 mt-2 origin-top-right',
              className,
            )}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Segmented control (tabs) with sliding indicator. */
export function Segmented<V extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: V
  onChange: (v: V) => void
  options: Option<V>[]
  label: string
  className?: string
}) {
  const layoutId = useId()
  const wrapMobile = options.length > 3
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        'app-scroll flex max-w-full rounded-[8px] bg-paper-2 p-[3px]',
        wrapMobile ? 'flex-wrap gap-1 sm:flex-nowrap sm:gap-0.5 sm:overflow-x-auto' : 'gap-0.5 overflow-x-auto',
        className,
      )}
    >
      {options.map((o) => {
        const selected = o.value === value
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              const i = options.findIndex((x) => x.value === value)
              let n = -1
              if (e.key === 'ArrowRight') n = (i + 1) % options.length
              if (e.key === 'ArrowLeft') n = (i - 1 + options.length) % options.length
              if (n < 0) return
              e.preventDefault()
              onChange(options[n].value)
              ;(e.currentTarget.parentElement?.children[n] as HTMLElement | undefined)?.focus()
            }}
            tabIndex={selected ? 0 : -1}
            className={cn(
              'relative flex h-[28px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[6px] px-2.5 text-[12.5px] font-medium transition-colors focus-ring',
              selected ? 'text-ink' : 'text-ink-3 hover:text-ink-2',
            )}
          >
            {selected && (
              <motion.span
                layoutId={layoutId}
                className="absolute inset-0 rounded-[6px] bg-surface shadow-[0_1px_2px_rgb(23_23_26/0.08),0_0_0_1px_rgb(23_23_26/0.04)]"
                transition={{ type: 'spring', stiffness: 520, damping: 40 }}
              />
            )}
            <span className="relative">{o.label}</span>
            {o.count !== undefined && <span className="tnum relative font-mono text-[10.5px] text-ink-3">{o.count}</span>}
          </button>
        )
      })}
    </div>
  )
}
