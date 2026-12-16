import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Check, RotateCcw, Sparkles } from 'lucide-react'
import type { ExceptionItem, ExceptionState, ExceptionType, ReconStatus, Severity } from '../../data/types'
import { dateShort, integer, money } from '../../lib/format'
import { useDebounced, useResource, useTable } from '../../lib/hooks'
import { repository } from '../../services/repository'
import { reviewStateOf, toast, useReview } from '../../state/review'
import { Button } from '../../components/ui/Button'
import { Segmented, Select } from '../../components/ui/Menus'
import { Drawer } from '../../components/ui/Overlay'
import { EmptyState, ErrorState, Panel } from '../../components/ui/Primitives'
import { GlassSurface } from '../../components/ui/GlassSurface'
import { PageHeader } from '../components/PageHeader'
import { Pill, ReviewPill, SeverityMark, exceptionMeta } from '../../components/ui/Status'
import { DataTable, Pagination, SearchField, type Column } from '../../components/ui/Table'
import { RecordComparison } from '../components/RecordComparison'

type TypeFilter = 'all' | ExceptionType

const STATUS_MAP: Record<ExceptionType, ReconStatus> = {
  duplicate_invoice: 'duplicate',
  missing_payment: 'missing_payment',
  amount_mismatch: 'amount_mismatch',
  unmatched_transaction: 'unmatched',
}

export default function Exceptions() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { data, loading, error, reload } = useResource(repository.getExceptions)
  const { states, notes, setState, setMany, setNote } = useReview()
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [stateFilter, setStateFilter] = useState<'all' | ExceptionState>('all')
  const [sevFilter, setSevFilter] = useState<'all' | Severity>('all')
  const [search, setSearch] = useState('')
  const dq = useDebounced(search, 160)
  const [selected, setSelected] = useState<ExceptionItem | undefined>(undefined)

  useEffect(() => {
    const id = params.get('open')
    if (id && data) {
      const found = data.find((e) => e.id === id)
      if (found) setSelected(found)
    }
  }, [params, data])

  const closeDrawer = () => {
    setSelected(undefined)
    if (params.has('open')) {
      const next = new URLSearchParams(params)
      next.delete('open')
      setParams(next, { replace: true })
    }
  }

  const progress = useMemo(() => {
    const all = data ?? []
    const reviewed = all.filter((e) => reviewStateOf(states, e.id) === 'reviewed').length
    return { total: all.length, reviewed, open: all.length - reviewed }
  }, [data, states])

  const counts = useMemo(() => {
    const all = data ?? []
    return {
      all: all.length,
      duplicate_invoice: all.filter((e) => e.type === 'duplicate_invoice').length,
      missing_payment: all.filter((e) => e.type === 'missing_payment').length,
      amount_mismatch: all.filter((e) => e.type === 'amount_mismatch').length,
      unmatched_transaction: all.filter((e) => e.type === 'unmatched_transaction').length,
    }
  }, [data])

  const table = useTable<ExceptionItem>({
    rows: data ?? [],
    search: dq,
    searchFields: (e) => `${e.id} ${e.title} ${e.invoice?.vendor ?? ''} ${e.transaction?.counterparty ?? ''}`,
    filter: (e) =>
      (typeFilter === 'all' || e.type === typeFilter) &&
      (stateFilter === 'all' || reviewStateOf(states, e.id) === stateFilter) &&
      (sevFilter === 'all' || e.severity === sevFilter),
    filterKey: `${typeFilter}|${stateFilter}|${sevFilter}|${Object.keys(states).length}`,
    sorters: {
      id: (e) => e.id,
      severity: (e) => (e.severity === 'high' ? 3 : e.severity === 'medium' ? 2 : 1),
      amount: (e) => e.amount,
      detectedAt: (e) => e.detectedAt,
      state: (e) => reviewStateOf(states, e.id),
    },
    initialSort: { key: 'detectedAt', dir: 'desc' },
    pageSize: 12,
  })

  const toggleReview = (ex: ExceptionItem) => {
    const cur = reviewStateOf(states, ex.id)
    const next: ExceptionState = cur === 'open' ? 'reviewed' : 'open'
    setState(ex.id, next)
    toast({
      title: next === 'reviewed' ? `${ex.id} marked reviewed` : `${ex.id} reopened`,
      body: 'Saved to local browser state.',
      tone: 'ok',
      action: { label: 'Undo', run: () => setState(ex.id, cur) },
    })
  }

  const markVisibleReviewed = () => {
    const openIds = table.rows.filter((e) => reviewStateOf(states, e.id) === 'open').map((e) => e.id)
    if (!openIds.length) return
    setMany(openIds, 'reviewed')
    toast({
      title: `${openIds.length} exceptions marked reviewed`,
      tone: 'ok',
      action: { label: 'Undo', run: () => setMany(openIds, 'open') },
    })
  }

  const columns: Column<ExceptionItem>[] = [
    {
      key: 'id',
      header: 'ID',
      sortable: true,
      cell: (e) => <span className="font-mono text-[12px] text-ink-3">{e.id}</span>,
    },
    {
      key: 'title',
      header: 'Exception',
      cell: (e) => (
        <div className="max-w-[290px]">
          <p className="truncate font-medium text-ink">{e.title}</p>
          <p className="truncate text-[11.5px] text-ink-3">{e.invoice?.vendor ?? e.transaction?.counterparty}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      cell: (e) => {
        const meta = exceptionMeta[e.type]
        return <Pill tone={meta.tone}>{meta.short}</Pill>
      },
    },
    {
      key: 'severity',
      header: 'Severity',
      sortable: true,
      cell: (e) => <SeverityMark severity={e.severity} />,
    },
    {
      key: 'amount',
      header: 'Exposure',
      align: 'right',
      sortable: true,
      cell: (e) => <span className="tnum font-medium text-ink">{money(e.amount)}</span>,
    },
    {
      key: 'detectedAt',
      header: 'Detected',
      sortable: true,
      cell: (e) => <span className="tnum text-ink-3">{dateShort(e.detectedAt)}</span>,
    },
    {
      key: 'state',
      header: 'Review',
      sortable: true,
      cell: (e) => <ReviewPill state={reviewStateOf(states, e.id)} />,
    },
  ]

  if (error) return <ErrorState message={error} onRetry={reload} />

  const selectedState = selected ? reviewStateOf(states, selected.id) : 'open'

  return (
    <div className="space-y-5">
      <PageHeader
        index="03"
        section="Exceptions"
        title="Anomaly"
        accent="review queue."
        subtitle="Inspect duplicate submissions, missing payments, amount mismatches, and unmatched bank lines."
        actions={
          <Button
            size="sm"
            variant="secondary"
            icon={<Check />}
            disabled={table.rows.every((e) => reviewStateOf(states, e.id) === 'reviewed')}
            onClick={markVisibleReviewed}
          >
            Mark page reviewed
          </Button>
        }
      />

      {/* Review progress bar */}
      <GlassSurface variant="primary" className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-5">
        <div className="min-w-[220px] flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="eyebrow text-ink-3">Queue completion</span>
            <span className="tnum font-mono text-[12px] text-ink-2">
              {integer(progress.reviewed)} / {integer(progress.total)} reviewed
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-paper-2">
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-300"
              style={{ width: `${progress.total ? (progress.reviewed / progress.total) * 100 : 0}%` }}
            />
          </div>
        </div>
      </GlassSurface>

      <Panel title="Exceptions" meta={`${integer(table.total)} matching`}>
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 2xl:flex-row 2xl:items-center 2xl:justify-between sm:px-5">
          <Segmented<TypeFilter>
            label="Filter exception type"
            value={typeFilter}
            onChange={setTypeFilter}
            options={[
              { value: 'all', label: 'All', count: counts.all },
              { value: 'duplicate_invoice', label: 'Duplicate', count: counts.duplicate_invoice },
              { value: 'missing_payment', label: 'Missing', count: counts.missing_payment },
              { value: 'amount_mismatch', label: 'Mismatch', count: counts.amount_mismatch },
              { value: 'unmatched_transaction', label: 'Unmatched', count: counts.unmatched_transaction },
            ]}
          />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Select
              label="State"
              value={stateFilter}
              onChange={setStateFilter}
              className="w-full sm:w-[150px]"
              options={[
                { value: 'all', label: 'All' },
                { value: 'open', label: 'Open' },
                { value: 'reviewed', label: 'Reviewed' },
              ]}
            />
            <Select
              label="Severity"
              value={sevFilter}
              onChange={setSevFilter}
              className="w-full sm:w-[150px]"
              options={[
                { value: 'all', label: 'All' },
                { value: 'high', label: 'High' },
                { value: 'medium', label: 'Medium' },
                { value: 'low', label: 'Low' },
              ]}
            />
            <SearchField value={search} onChange={setSearch} placeholder="ID, title, or vendor…" className="w-full sm:w-[210px]" />
          </div>
        </div>

        <DataTable
          caption="Exceptions"
          columns={columns}
          rows={table.rows}
          rowKey={(e) => e.id}
          sort={table.sort}
          onSort={table.toggleSort}
          onRowClick={setSelected}
          selectedKey={selected?.id}
          loading={loading}
          empty={
            <EmptyState
              title="No exceptions match these filters"
              body="Reset your filters to inspect all sample exceptions."
              action={
                <Button
                  size="sm"
                  onClick={() => {
                    setTypeFilter('all')
                    setStateFilter('all')
                    setSevFilter('all')
                    setSearch('')
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          }
          mobileRow={(e) => (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-ink-3">{e.id}</span>
                  <SeverityMark severity={e.severity} withLabel={false} />
                </div>
                <p className="mt-0.5 truncate text-[13px] font-medium text-ink">{e.title}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="tnum text-[13px] font-medium text-ink">{money(e.amount)}</p>
                <div className="mt-1">
                  <ReviewPill state={reviewStateOf(states, e.id)} />
                </div>
              </div>
            </div>
          )}
        />

        <Pagination page={table.page} pageCount={table.pageCount} total={table.total} pageSize={table.pageSize} onPage={table.setPage} noun="exceptions" />
      </Panel>

      <Drawer
        open={!!selected}
        onClose={closeDrawer}
        eyebrow={selected ? `Exception · ${selected.id}` : undefined}
        title={selected?.title ?? ''}
        width={680}
        footer={
          selected && (
            <>
              <Button
                variant={selectedState === 'open' ? 'accent' : 'secondary'}
                size="sm"
                icon={selectedState === 'open' ? <Check /> : <RotateCcw />}
                onClick={() => toggleReview(selected)}
              >
                {selectedState === 'open' ? 'Mark as reviewed' : 'Reopen exception'}
              </Button>
              <Button variant="primary" size="sm" onClick={closeDrawer}>
                Done
              </Button>
            </>
          )
        }
      >
        {selected && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={exceptionMeta[selected.type].tone}>{exceptionMeta[selected.type].label}</Pill>
                <SeverityMark severity={selected.severity} />
                <ReviewPill state={selectedState} />
              </div>
              <span className="tnum text-[20px] font-semibold tracking-[-0.025em] text-ink">{money(selected.amount)}</span>
            </div>

            {/* Static mock AI explanation block */}
            <div className="rounded-[10px] border border-accent/25 bg-accent-faint/70 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-accent-2">
                  <Sparkles size={12} aria-hidden />
                  Static example explanation
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-3">Mock copy · no AI</span>
              </div>
              <p className="mt-2.5 text-[13.5px] leading-relaxed text-ink">{selected.explanation}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {selected.signals.map((sig) => (
                  <span key={sig} className="rounded-full border border-line bg-surface px-2.5 py-0.5 font-mono text-[11px] text-ink-2">
                    {sig}
                  </span>
                ))}
              </div>
              <div className="mt-3 border-t border-accent/15 pt-2.5 text-[12.5px] text-ink-2">
                <span className="font-medium text-ink">Suggested action: </span>
                {selected.suggestedAction}
              </div>
            </div>

            <RecordComparison
              invoice={selected.invoice}
              transaction={selected.transaction}
              relatedInvoice={selected.relatedInvoice}
              status={STATUS_MAP[selected.type]}
              amountDelta={selected.invoice && selected.transaction ? selected.transaction.amount - selected.invoice.amount : 0}
              onOpenInvoice={(id) => {
                closeDrawer()
                navigate(`/app/invoices?open=${id}`)
              }}
              onOpenTransaction={(id) => {
                closeDrawer()
                navigate(`/app/transactions?open=${id}`)
              }}
            />

            <div>
              <label htmlFor="ex-note" className="eyebrow mb-2 block text-ink-3">
                Reviewer note (stored locally)
              </label>
              <textarea
                id="ex-note"
                rows={3}
                value={notes[selected.id] ?? ''}
                onChange={(e) => setNote(selected.id, e.target.value)}
                placeholder="Add an internal note or GL coding reference…"
                className="w-full rounded-[8px] border border-line-2 bg-surface px-3 py-2.5 text-[13px] text-ink outline-none transition-[border-color,box-shadow] placeholder:text-ink-3 focus:border-accent focus:shadow-[0_0_0_3px_rgb(77_79_214/0.14)]"
              />
            </div>
          </div>
        )}
      </Drawer>
    </div>
  )
}
