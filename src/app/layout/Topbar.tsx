import { memo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bell, ChevronDown, ChevronRight, LogOut, Menu, Search, Settings, Sparkles } from 'lucide-react'
import { Popover } from '../../components/ui/Menus'
import { DemoBadge } from '../../components/ui/Primitives'
import { notifications } from '../../data/mock/dataset'
import { cn, timeAgo } from '../../lib/format'
import { useReview } from '../../state/review'
import type { NavItem } from './nav'

export const Topbar = memo(function Topbar({ current, onMenu, onSearch }: { current: NavItem | null; onMenu: () => void; onSearch: () => void }) {
  const [openMenu, setOpenMenu] = useState<null | 'notif' | 'profile'>(null)
  const navigate = useNavigate()
  const read = useReview((s) => s.readNotifications)
  const markRead = useReview((s) => s.markRead)
  const unread = notifications.filter((n) => n.unread && !read[n.id])
  const close = () => setOpenMenu(null)

  return (
    <header className="glass-secondary sticky top-0 z-30 flex h-14 shrink-0 items-center gap-1.5 !rounded-none !border-x-0 !border-t-0 border-b border-ink/[0.08] px-2.5 sm:gap-3 sm:px-5 lg:px-7">
      <button onClick={onMenu} className="grid size-8 shrink-0 place-items-center rounded-md text-ink-2 hover:bg-paper-2 focus-ring sm:size-9 md:hidden" aria-label="Open navigation">
        <Menu size={18} />
      </button>

      <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
        <ol className="flex min-w-0 items-center gap-1.5 text-[13px]">
          <li className="hidden shrink-0 text-ink-3 sm:block">
            <Link to="/app" className="rounded hover:text-ink focus-ring">
              Halden & Co.
            </Link>
          </li>
          <li className="hidden text-line-3 sm:block" aria-hidden>
            <ChevronRight size={13} />
          </li>
          <li className="min-w-0 truncate">
            <h1 className="truncate text-[13.5px] font-semibold tracking-[-0.015em] text-ink sm:text-[14px]" aria-current="page">
              {current?.label ?? 'Not found'}
            </h1>
          </li>
        </ol>
      </nav>

      <Link to="/app/reconciliation" className="focus-ring shrink-0 rounded bg-ink px-3 py-2 text-xs text-paper">Import CSV</Link>
      <DemoBadge className="inline-flex" />

      <button
        onClick={onSearch}
        className="flex size-8 shrink-0 items-center justify-center gap-2 rounded-[7px] border border-line-2 bg-surface text-[13px] text-ink-3 shadow-[0_1px_1px_rgb(23_23_26/0.04)] transition-colors hover:border-line-3 hover:text-ink-2 focus-ring sm:h-9 sm:w-[220px] sm:justify-start sm:px-2.5 lg:w-[260px]"
        aria-label="Search (Ctrl K)"
      >
        <Search size={15} aria-hidden />
        <span className="hidden flex-1 text-left sm:block">Search records…</span>
        <kbd className="hidden rounded border border-line-2 bg-paper px-1.5 font-mono text-[10.5px] sm:block">⌘K</kbd>
      </button>

      <Popover
        open={openMenu === 'notif'}
        onClose={close}
        mobileFullWidth
        className="sm:w-[360px]"
        anchor={
          <button
            onClick={() => setOpenMenu(openMenu === 'notif' ? null : 'notif')}
            className="relative grid size-8 shrink-0 place-items-center rounded-md text-ink-2 transition-colors hover:bg-paper-2 focus-ring sm:size-9"
            aria-label={`Notifications${unread.length ? `, ${unread.length} unread` : ''}`}
            aria-expanded={openMenu === 'notif'}
          >
            <Bell size={17} strokeWidth={1.75} />
            {unread.length > 0 && <span data-status-dot className="absolute right-2 top-2 size-[7px] rounded-full bg-accent ring-2 ring-paper" />}
          </button>
        }
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <p className="text-[13px] font-semibold">Notifications</p>
          <button
            className="rounded text-[12px] text-accent hover:text-accent-2 disabled:text-ink-4 focus-ring"
            disabled={unread.length === 0}
            onClick={() => markRead(notifications.map((n) => n.id))}
          >
            Mark all read
          </button>
        </div>
        <ul className="max-h-[360px] overflow-y-auto p-1.5">
          {notifications.map((n) => {
            const isUnread = n.unread && !read[n.id]
            return (
              <li key={n.id}>
                <button
                  onClick={() => {
                    markRead([n.id])
                    close()
                    navigate(n.to)
                  }}
                  className="flex w-full gap-3 rounded-[7px] px-2.5 py-2.5 text-left transition-colors hover:bg-paper-2 focus-ring"
                >
                  <span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', isUnread ? 'bg-accent' : 'bg-transparent')} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={cn('truncate text-[13px]', isUnread ? 'font-medium text-ink' : 'text-ink-2')}>{n.title}</span>
                      <span className="shrink-0 text-[11px] text-ink-3">{timeAgo(n.at)}</span>
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-snug text-ink-3">{n.body}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </Popover>

      <Popover
        open={openMenu === 'profile'}
        onClose={close}
        className="w-[240px] p-1.5"
        anchor={
          <button
            onClick={() => setOpenMenu(openMenu === 'profile' ? null : 'profile')}
            className="flex size-8 shrink-0 items-center justify-center gap-2 rounded-md transition-colors hover:bg-paper-2 focus-ring sm:h-9 sm:w-auto sm:pl-1 sm:pr-1.5"
            aria-label="Account menu"
            aria-expanded={openMenu === 'profile'}
          >
            <span className="grid size-7 place-items-center rounded-full bg-ink text-[11px] font-semibold tracking-wide text-paper">MO</span>
            <ChevronDown size={14} className="hidden text-ink-3 sm:block" aria-hidden />
          </button>
        }
      >
        <div className="border-b border-line px-2.5 pb-2.5 pt-1.5">
          <p className="text-[13px] font-medium">Maya Okafor</p>
          <p className="text-[12px] text-ink-3">Finance Operations Lead</p>
        </div>
        <div className="pt-1.5">
          <MenuLink icon={<Settings size={15} />} onClick={() => (close(), navigate('/app/settings'))}>
            Settings
          </MenuLink>
          <MenuLink icon={<Sparkles size={15} />} onClick={() => (close(), navigate('/'))}>
            ORBIS experience
          </MenuLink>
          <MenuLink icon={<LogOut size={15} />} onClick={() => (close(), navigate('/'))}>
            Leave demo workspace
          </MenuLink>
        </div>
      </Popover>
    </header>
  )
})

function MenuLink({ icon, children, onClick }: { icon: React.ReactNode; children: React.ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-2.5 rounded-[6px] px-2.5 py-2 text-left text-[13px] text-ink-2 transition-colors hover:bg-paper-2 hover:text-ink focus-ring">
      <span className="text-ink-3" aria-hidden>
        {icon}
      </span>
      {children}
    </button>
  )
}
