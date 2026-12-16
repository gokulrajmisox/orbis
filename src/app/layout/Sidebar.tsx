import { memo } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowUpRight, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { OrbisMark } from '../../components/Brand'
import { cn } from '../../lib/format'
import { NAV } from './nav'

export const Sidebar = memo(function Sidebar({
  collapsed,
  onToggle,
  openExceptions,
  onNavigate,
  variant = 'rail',
}: {
  collapsed: boolean
  onToggle?: () => void
  openExceptions: number
  onNavigate?: () => void
  variant?: 'rail' | 'sheet'
}) {
  const sections = ['Workspace', 'Records', 'Insight'] as const
  const layoutId = variant === 'rail' ? 'nav-active-rail' : 'nav-active-sheet'

  return (
    <div className="flex h-full flex-col">
      <div className={cn('flex h-14 shrink-0 items-center', collapsed ? 'justify-center px-0' : 'px-5')}>
        <Link to="/app" onClick={onNavigate} className="flex items-center gap-2.5 rounded focus-ring" aria-label="ORBIS overview">
          <OrbisMark size={24} />
          {!collapsed && <span className="text-[14px] font-semibold tracking-[0.24em] text-ink">ORBIS</span>}
        </Link>
      </div>

      <nav className="app-scroll flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4 pt-3" aria-label="Primary">
        {sections.map((section) => (
          <div key={section} className="mb-5 last:mb-0">
            {!collapsed ? (
              <p className="eyebrow mb-2 px-2.5 text-ink-3">{section}</p>
            ) : (
              <div className="mx-auto mb-2 h-px w-5 bg-line" aria-hidden />
            )}
            <ul className="space-y-0.5">
              {NAV.filter((n) => n.section === section).map((item) => {
                const Icon = item.icon
                const idx = String(NAV.findIndex((x) => x.to === item.to) + 1).padStart(2, '0')
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      onClick={onNavigate}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        cn(
                          'group relative flex h-9 items-center gap-3 rounded-[7px] text-[13.5px] transition-colors duration-150 focus-ring',
                          collapsed ? 'justify-center px-0' : 'px-2.5',
                          isActive ? 'font-medium text-ink' : 'text-ink-3 hover:bg-paper-2/70 hover:text-ink',
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && (
                            <motion.span
                              layoutId={layoutId}
                              className="absolute inset-0 rounded-[7px] border border-line bg-surface shadow-[0_1px_2px_rgb(23_23_26/0.05)]"
                              transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                            >
                              <span className="absolute -left-3 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-r bg-accent" />
                            </motion.span>
                          )}
                          <Icon size={16} strokeWidth={1.75} className={cn('relative shrink-0 transition-colors', isActive ? 'text-accent' : 'text-ink-3 group-hover:text-ink-2')} aria-hidden />
                          {!collapsed && (
                            <span className="relative flex flex-1 items-baseline gap-2 truncate">
                              <span className="font-mono text-[10px] text-ink-4">{idx}</span>
                              <span className="truncate">{item.label}</span>
                            </span>
                          )}
                          {item.label === 'Exceptions' && openExceptions > 0 && (
                            <span
                              className={cn(
                                'tnum relative rounded-full font-mono text-[10.5px]',
                                collapsed ? 'absolute right-1.5 top-1.5 size-1.5 bg-bad' : 'bg-paper-3 px-1.5 py-px text-ink-2',
                              )}
                              aria-label={`${openExceptions} open`}
                            >
                              {!collapsed && openExceptions}
                            </span>
                          )}
                        </>
                      )}
                    </NavLink>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className={cn('shrink-0 border-t border-line p-3', collapsed && 'flex flex-col items-center gap-1')}>
        {!collapsed && (
          <div className="mb-2 rounded-[8px] px-2.5 py-2">
            <p className="text-[12.5px] font-medium text-ink">Halden & Co.</p>
            <p className="text-[11.5px] text-ink-3">Demo workspace · INR</p>
          </div>
        )}
        <div className={cn('flex items-center gap-1', collapsed ? 'flex-col' : 'justify-between')}>
          <Link
            to="/"
            onClick={onNavigate}
            className={cn('flex h-8 items-center gap-1.5 rounded-md text-[12px] text-ink-3 transition-colors hover:bg-paper-2 hover:text-ink focus-ring', collapsed ? 'w-8 justify-center' : 'px-2.5')}
            title="Back to the ORBIS experience"
          >
            <ArrowUpRight size={14} aria-hidden />
            {!collapsed ? 'ORBIS experience' : <span className="sr-only">ORBIS experience</span>}
          </Link>
          {onToggle && (
            <button
              onClick={onToggle}
              className="grid size-8 place-items-center rounded-md text-ink-3 transition-colors hover:bg-paper-2 hover:text-ink focus-ring"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
            </button>
          )}
        </div>
      </div>
    </div>
  )
})
