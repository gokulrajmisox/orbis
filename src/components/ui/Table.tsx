import type { ReactNode } from 'react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Search, X } from 'lucide-react'
import { cn, integer } from '../../lib/format'
import type { SortDir } from '../../lib/hooks'

export interface Column<T> {
  key: string
  header: ReactNode
  cell: (row: T) => ReactNode
  sortable?: boolean
  align?: 'left' | 'right'
  className?: string
  width?: string
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  sort,
  onSort,
  onRowClick,
  selectedKey,
  loading,
  empty,
  mobileRow,
  minWidth = 760,
  caption,
  skeletonRows = 8,
}: {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  sort?: { key: string; dir: SortDir }
  onSort?: (key: string) => void
  onRowClick?: (row: T) => void
  selectedKey?: string
  loading?: boolean
  empty?: ReactNode
  mobileRow?: (row: T) => ReactNode
  minWidth?: number
  caption: string
  skeletonRows?: number
}) {
  if (!loading && rows.length === 0) return <>{empty}</>

  return (
    <>
      {mobileRow && (
        <ul className="divide-y divide-line sm:hidden" aria-label={caption}>
          {loading
            ? Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="space-y-2 px-4 py-4">
                  <div className="skeleton h-3.5 w-1/2" />
                  <div className="skeleton h-3 w-3/4" />
                </li>
              ))
            : rows.map((r, i) => (
                <li key={rowKey(r)} className="row-in" style={{ animationDelay: `${Math.min(i, 12) * 22}ms` }}>
                  {onRowClick ? (
                    <button className="block w-full px-4 py-3.5 text-left transition-colors active:bg-paper-2 focus-ring" onClick={() => onRowClick(r)}>
                      {mobileRow(r)}
                    </button>
                  ) : (
                    <div className="px-4 py-3.5">{mobileRow(r)}</div>
                  )}
                </li>
              ))}
        </ul>
      )}
      <div className={cn('app-scroll overflow-x-auto', mobileRow && 'hidden sm:block')}>
        <table className="w-full border-collapse text-[13px]" style={{ minWidth }}>
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line">
              {columns.map((c) => {
                const active = sort?.key === c.key
                const ariaSort = active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : c.sortable ? 'none' : undefined
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={ariaSort}
                    style={{ width: c.width }}
                    className={cn(
                      'h-10 whitespace-nowrap px-4 font-mono text-[10.5px] font-normal uppercase tracking-[0.12em] text-ink-3 first:pl-5 last:pr-5',
                      c.align === 'right' ? 'text-right' : 'text-left',
                    )}
                  >
                    {c.sortable && onSort ? (
                      <button
                        onClick={() => onSort(c.key)}
                        className={cn(
                          'group inline-flex items-center gap-1 uppercase tracking-[0.12em] transition-colors hover:text-ink focus-ring',
                          active && 'text-ink',
                          c.align === 'right' && 'flex-row-reverse',
                        )}
                      >
                        {c.header}
                        {active ? (
                          sort!.dir === 'asc' ? <ArrowUp size={11} aria-hidden /> : <ArrowDown size={11} aria-hidden />
                        ) : (
                          <ChevronsUpDown size={11} className="opacity-0 transition-opacity group-hover:opacity-60" aria-hidden />
                        )}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: skeletonRows }, (_, i) => (
                  <tr key={i} className="border-b border-line/70">
                    {columns.map((c, j) => (
                      <td key={c.key} className="h-[52px] px-4 first:pl-5 last:pr-5">
                        <div className={cn('skeleton h-3', c.align === 'right' && 'ml-auto')} style={{ width: `${40 + ((i * 7 + j * 13) % 45)}%` }} />
                      </td>
                    ))}
                  </tr>
                ))
              : rows.map((r, i) => {
                  const key = rowKey(r)
                  return (
                    <tr
                      key={key}
                      tabIndex={onRowClick ? 0 : undefined}
                      onClick={onRowClick ? () => onRowClick(r) : undefined}
                      onKeyDown={
                        onRowClick
                          ? (e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                onRowClick(r)
                              }
                            }
                          : undefined
                      }
                      aria-selected={selectedKey ? selectedKey === key : undefined}
                      className={cn(
                        'row-in group border-b border-line/70 transition-colors last:border-b-0',
                        onRowClick && 'cursor-pointer hover:bg-paper-2/60 focus-visible:bg-accent-faint focus-visible:outline-none',
                        selectedKey === key && 'bg-accent-faint',
                      )}
                      style={{ animationDelay: `${Math.min(i, 14) * 18}ms` }}
                    >
                      {columns.map((c) => (
                        <td
                          key={c.key}
                          className={cn('h-[52px] px-4 align-middle first:pl-5 last:pr-5', c.align === 'right' && 'text-right', c.className)}
                        >
                          {c.cell(r)}
                        </td>
                      ))}
                    </tr>
                  )
                })}
          </tbody>
        </table>
      </div>
    </>
  )
}

export function Pagination({
  page,
  pageCount,
  total,
  pageSize,
  onPage,
  noun = 'records',
}: {
  page: number
  pageCount: number
  total: number
  pageSize: number
  onPage: (p: number) => void
  noun?: string
}) {
  if (total === 0) return null
  const from = (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)
  return (
    <nav className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 sm:px-5" aria-label="Pagination">
      <p className="tnum text-[12px] text-ink-3">
        <span className="text-ink-2">
          {integer(from)}–{integer(to)}
        </span>{' '}
        of {integer(total)} {noun}
      </p>
      <div className="flex items-center gap-1">
        <button
          className="grid size-8 place-items-center rounded-md border border-line-2 bg-surface text-ink-2 transition-colors hover:border-line-3 disabled:opacity-40 focus-ring"
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page"
        >
          <ChevronLeft size={15} />
        </button>
        <span className="tnum min-w-[64px] text-center font-mono text-[11.5px] text-ink-3" aria-current="page">
          {page} / {pageCount}
        </span>
        <button
          className="grid size-8 place-items-center rounded-md border border-line-2 bg-surface text-ink-2 transition-colors hover:border-line-3 disabled:opacity-40 focus-ring"
          onClick={() => onPage(page + 1)}
          disabled={page >= pageCount}
          aria-label="Next page"
        >
          <ChevronRight size={15} />
        </button>
      </div>
    </nav>
  )
}

export function SearchField({
  value,
  onChange,
  placeholder = 'Search',
  className,
  label = 'Search',
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
  label?: string
}) {
  return (
    <label className={cn('group relative flex h-9 items-center', className)}>
      <span className="sr-only">{label}</span>
      <Search size={14} className="pointer-events-none absolute left-3 text-ink-3" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-full w-full rounded-[7px] border border-line-2 bg-surface pl-8 pr-8 text-[13px] text-ink shadow-[0_1px_1px_rgb(23_23_26/0.04)] outline-none transition-[border-color,box-shadow] placeholder:text-ink-3 hover:border-line-3 focus:border-accent focus:shadow-[0_0_0_3px_rgb(77_79_214/0.14)] [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute right-2 grid size-5 place-items-center rounded text-ink-3 hover:text-ink focus-ring"
          aria-label="Clear search"
        >
          <X size={13} />
        </button>
      )}
    </label>
  )
}
