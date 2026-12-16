import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeftRight, CornerDownLeft, FileText, Search, TriangleAlert } from 'lucide-react'
import { localIndex } from '../../services/repository'
import { cn, money } from '../../lib/format'
import { NAV } from './nav'

interface Result {
  id: string
  group: 'Pages' | 'Invoices' | 'Transactions' | 'Exceptions'
  label: string
  hint: string
  to: string
  icon: React.ComponentType<{ size?: number; className?: string }>
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (open) {
      setQ('')
      setActive(0)
      const prev = document.activeElement as HTMLElement | null
      setTimeout(() => input.current?.focus(), 20)
      return () => prev?.focus?.()
    }
  }, [open])

  const results = useMemo<Result[]>(() => {
    const s = q.trim().toLowerCase()
    const pages: Result[] = NAV.filter((n) => !s || n.label.toLowerCase().includes(s)).map((n) => ({
      id: n.to,
      group: 'Pages',
      label: n.label,
      hint: 'Go to page',
      to: n.to,
      icon: n.icon,
    }))
    if (!s) return pages
    const inv: Result[] = localIndex.invoices
      .filter((i) => i.number.toLowerCase().includes(s) || i.vendor.toLowerCase().includes(s))
      .slice(0, 5)
      .map((i) => ({ id: i.id, group: 'Invoices', label: `${i.number} · ${i.vendor}`, hint: money(i.amount), to: `/app/invoices?open=${i.id}`, icon: FileText }))
    const tx: Result[] = localIndex.transactions
      .filter((t) => t.reference.toLowerCase().includes(s) || t.description.toLowerCase().includes(s) || t.counterparty.toLowerCase().includes(s))
      .slice(0, 4)
      .map((t) => ({ id: t.id, group: 'Transactions', label: `${t.reference} · ${t.counterparty}`, hint: money(t.amount), to: `/app/transactions?open=${t.id}`, icon: ArrowLeftRight }))
    const ex: Result[] = localIndex.exceptions
      .filter((e) => e.title.toLowerCase().includes(s) || e.id.toLowerCase().includes(s))
      .slice(0, 3)
      .map((e) => ({ id: e.id, group: 'Exceptions', label: e.title, hint: e.id, to: `/app/exceptions?open=${e.id}`, icon: TriangleAlert }))
    return [...pages, ...inv, ...tx, ...ex]
  }, [q])

  useEffect(() => setActive(0), [q])
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const go = (r?: Result) => {
    if (!r) return
    onClose()
    navigate(r.to)
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(results.length - 1, a + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(0, a - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      go(results[active])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    } else if (e.key === 'Tab') e.preventDefault()
  }

  let lastGroup = ''
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[75] flex items-start justify-center px-3 pt-[12vh]">
          <motion.div className="absolute inset-0 bg-ink/25 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Search ORBIS"
            initial={{ opacity: 0, y: -10, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.985 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-[600px] overflow-hidden rounded-[12px] border border-line bg-surface shadow-float"
            onKeyDown={onKey}
          >
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Search size={16} className="shrink-0 text-ink-3" aria-hidden />
              <input
                ref={input}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search invoices, transactions, vendors, pages…"
                className="h-[52px] w-full bg-transparent text-[14.5px] outline-none placeholder:text-ink-3"
                role="combobox"
                aria-expanded="true"
                aria-controls="cmdk-list"
                aria-activedescendant={results[active] ? `cmdk-${results[active].id}` : undefined}
              />
              <kbd className="hidden shrink-0 rounded border border-line-2 px-1.5 py-0.5 font-mono text-[10.5px] text-ink-3 sm:block">ESC</kbd>
            </div>
            <ul ref={listRef} id="cmdk-list" role="listbox" className="app-scroll max-h-[min(420px,60vh)] overflow-y-auto p-2">
              {results.length === 0 && <li className="px-3 py-10 text-center text-[13px] text-ink-3">No results for “{q}”. Try a vendor name or invoice number.</li>}
              {results.map((r, i) => {
                const header = r.group !== lastGroup
                lastGroup = r.group
                const Icon = r.icon
                return (
                  <li key={r.group + r.id} role="presentation">
                    {header && <p className="eyebrow px-2.5 pb-1.5 pt-3 text-ink-3 first:pt-1.5">{r.group}</p>}
                    <div
                      id={`cmdk-${r.id}`}
                      role="option"
                      aria-selected={i === active}
                      data-index={i}
                      onMouseMove={() => setActive(i)}
                      onClick={() => go(r)}
                      className={cn('flex cursor-pointer items-center gap-3 rounded-[7px] px-2.5 py-2 text-[13.5px]', i === active ? 'bg-paper-2 text-ink' : 'text-ink-2')}
                    >
                      <Icon size={15} className="shrink-0 text-ink-3" />
                      <span className="min-w-0 flex-1 truncate">{r.label}</span>
                      <span className="tnum shrink-0 font-mono text-[11.5px] text-ink-3">{r.hint}</span>
                      {i === active && <CornerDownLeft size={13} className="shrink-0 text-ink-3" />}
                    </div>
                  </li>
                )
              })}
            </ul>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
