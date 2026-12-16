import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, GitCompareArrows } from 'lucide-react'
import { repository } from '../../services/repository'
import type { ReconResult } from '../../data/types'
import { dateShort, integer, money, pct, signedPct } from '../../lib/format'
import { useResource } from '../../lib/hooks'
import { reviewStateOf, useReview } from '../../state/review'
import { Button } from '../../components/ui/Button'
import { Drawer } from '../../components/ui/Overlay'
import { ErrorState, Panel } from '../../components/ui/Primitives'
import { GlassSurface } from '../../components/ui/GlassSurface'
import { PageHeader } from '../components/PageHeader'
import { ReconPill, SeverityMark, exceptionMeta } from '../../components/ui/Status'
import { DataTable, type Column } from '../../components/ui/Table'
import { ActivityChart } from '../components/ActivityChart'
import { MetricStrip, type MetricItem } from '../components/MetricStrip'
import { RecordComparison } from '../components/RecordComparison'

export default function Overview() {
  const navigate = useNavigate()
  const overview = useResource(repository.getOverview)
  const activity = useResource(() => repository.getActivity(26))
  const results = useResource(repository.getReconciliation)
  const exceptionsRes = useResource(repository.getExceptions)
  const reviewStates = useReview((s) => s.states)
  const [inspecting, setInspecting] = useState<ReconResult | null>(null)

  const metrics = useMemo<MetricItem[]>(() => {
    const d = overview.data
    if (!d) return []
    return [
      {
        id: 'total',
        label: 'Total invoices',
        value: integer(d.totalInvoices),
        trend: { label: signedPct(d.trends.invoices, 0), tone: 'neutral' },
        sub: `${money(d.outstanding)} open balance`,
        to: '/app/invoices',
      },
      {
        id: 'reconciled',
        label: 'Reconciled',
        value: integer(d.reconciled),
        trend: { label: pct(d.matchRate), tone: 'ok' },
        sub: 'Exact invoice & bank alignment',
        to: '/app/reconciliation',
      },
      {
        id: 'unmatched',
        label: 'Unmatched bank',
        value: integer(d.unmatchedTransactions),
        trend: { label: signedPct(d.trends.unmatched, 0), tone: 'neutral' },
        sub: 'Statement lines without invoice',
        to: '/app/transactions?status=unmatched',
      },
      {
        id: 'discrepancies',
        label: 'Discrepancies',
        value: integer(d.discrepancies),
        trend: { label: money(d.discrepancyAmount), tone: 'bad' },
        sub: 'Fee, discount, or partial delta',
        to: '/app/reconciliation',
      },
      {
        id: 'duplicates',
        label: 'Duplicates',
        value: integer(d.duplicates),
        trend: { label: money(d.duplicateAmount), tone: 'bad' },
        sub: 'Held from outgoing payment',
        to: '/app/exceptions',
      },
    ]
  }, [overview.data])

  const recentRows = useMemo(() => (results.data ?? []).slice(0, 8), [results.data])

  const openExceptions = useMemo(
    () => (exceptionsRes.data ?? []).filter((e) => reviewStateOf(reviewStates, e.id) === 'open').slice(0, 6),
    [exceptionsRes.data, reviewStates],
  )

  const columns: Column<ReconResult>[] = [
    {
      key: 'id',
      header: 'Invoice / Ref',
      cell: (r) => (
        <span className="font-mono text-[12.5px] font-medium text-ink">
          {r.invoice?.number ?? r.transaction?.reference}
        </span>
      ),
    },
    {
      key: 'vendor',
      header: 'Counterparty',
      cell: (r) => (
        <span className="block max-w-[180px] truncate text-ink-2">
          {r.invoice?.vendor ?? r.transaction?.counterparty}
        </span>
      ),
    },
    {
      key: 'invAmount',
      header: 'Invoice',
      align: 'right',
      cell: (r) => <span className="tnum text-ink">{r.invoice ? money(r.invoice.amount) : '—'}</span>,
    },
    {
      key: 'payAmount',
      header: 'Payment',
      align: 'right',
      cell: (r) => <span className="tnum text-ink-2">{r.transaction ? money(r.transaction.amount) : '—'}</span>,
    },
    {
      key: 'date',
      header: 'Date',
      cell: (r) => (
        <span className="tnum text-ink-3">
          {dateShort(r.transaction?.date ?? r.invoice?.dueDate ?? '2026-12-16')}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (r) => <ReconPill status={r.status} />,
    },
    {
      key: 'action',
      header: '',
      align: 'right',
      cell: (r) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setInspecting(r)
          }}
          className="rounded px-2 py-1 text-[12px] font-medium text-accent hover:bg-accent-soft/60 focus-ring"
        >
          Inspect
        </button>
      ),
    },
  ]

  if (overview.error) return <ErrorState message={overview.error} onRetry={overview.reload} />

  return (
    <div className="space-y-6">
      <PageHeader
        index="01"
        section="Overview · December close"
        title="Financial operations,"
        accent="in alignment."
        subtitle="Autonomous payables and cash-ledger alignment across 22 active vendors."
        showDemoBadge
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => navigate('/app/reports')}>
              Export summary
            </Button>
            <Button variant="primary" size="sm" icon={<GitCompareArrows />} onClick={() => navigate('/app/reconciliation')}>
              Open reconciliation
            </Button>
          </>
        }
      />

      <MetricStrip items={metrics} loading={overview.loading} />

      {/* Layered Dark-Glass Executive Close Summary + Primary Glass Chart */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <GlassSurface variant="dark" interactive refract className="flex flex-col justify-between p-5 sm:p-6 lg:col-span-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="eyebrow text-ice">Autonomous Close · Active</span>
              <span className="rounded-full border border-ice/30 bg-ice/15 px-2.5 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-ice">
                Synced
              </span>
            </div>
            <p className="mt-5 text-[13px] text-silver">December reconciliation match rate</p>
            <p className="tnum mt-1.5 text-[42px] font-light tracking-[-0.04em] text-warm">
              {overview.data ? pct(overview.data.matchRate) : '—'}
            </p>
          </div>
          <div className="mt-6 space-y-2.5 border-t border-warm/12 pt-4 text-[12.5px]">
            <div className="flex items-center justify-between gap-3">
              <span className="text-silver">Open payables balance</span>
              <span className="tnum font-mono text-warm">{overview.data ? money(overview.data.outstanding) : '—'}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-silver">Open exceptions</span>
              <span className="tnum font-mono text-[#f0b468]">{openExceptions.length} urgent / review</span>
            </div>
          </div>
        </GlassSurface>

        <div className="lg:col-span-8">
          <ActivityChart data={activity.data} loading={activity.loading} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Panel
          title="Recent reconciliation activity"
          meta="Latest 8 records"
          className="lg:col-span-7"
          actions={
            <Link to="/app/reconciliation" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-accent hover:text-accent-2 focus-ring">
              View workspace <ArrowRight size={13} aria-hidden />
            </Link>
          }
        >
          <DataTable
            caption="Recent reconciliation activity"
            columns={columns}
            rows={recentRows}
            rowKey={(r) => r.id}
            loading={results.loading}
            onRowClick={setInspecting}
            minWidth={620}
            skeletonRows={6}
            mobileRow={(r) => (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-mono text-[12.5px] font-medium text-ink">{r.invoice?.number ?? r.transaction?.reference}</p>
                  <p className="mt-0.5 truncate text-[12.5px] text-ink-3">{r.invoice?.vendor ?? r.transaction?.counterparty}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="tnum text-[13px] font-medium text-ink">{money(r.invoice?.amount ?? r.transaction?.amount ?? 0)}</p>
                  <div className="mt-1">
                    <ReconPill status={r.status} />
                  </div>
                </div>
              </div>
            )}
          />
        </Panel>

        <Panel
          title="Exception overview"
          meta="Open items requiring review"
          className="lg:col-span-5"
          actions={
            <Link to="/app/exceptions" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-accent hover:text-accent-2 focus-ring">
              Review all <ArrowRight size={13} aria-hidden />
            </Link>
          }
        >
          {exceptionsRes.loading ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="skeleton h-12 w-full" />
              ))}
            </div>
          ) : openExceptions.length === 0 ? (
            <div className="px-5 py-12 text-center text-[13px] text-ink-3">All sample exceptions are marked reviewed.</div>
          ) : (
            <ul className="divide-y divide-line">
              {openExceptions.map((ex, i) => {
                const meta = exceptionMeta[ex.type]
                return (
                  <li key={ex.id} className="row-in" style={{ animationDelay: `${i * 30}ms` }}>
                    <Link
                      to={`/app/exceptions?open=${ex.id}`}
                      className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-paper-2/60 focus-ring sm:px-5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-ink-3">{ex.id}</span>
                          <span className="text-[11px] font-medium text-ink-3">· {meta.short}</span>
                        </div>
                        <p className="mt-0.5 truncate text-[13px] font-medium text-ink">{ex.title}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <SeverityMark severity={ex.severity} withLabel={false} />
                        <span className="tnum min-w-[78px] text-right font-mono text-[12.5px] font-medium text-ink">{money(ex.amount)}</span>
                      </div>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      </div>

      <Drawer
        open={!!inspecting}
        onClose={() => setInspecting(null)}
        eyebrow={inspecting ? `Record comparison · ${inspecting.id}` : undefined}
        title={inspecting?.invoice?.number ?? inspecting?.transaction?.reference ?? ''}
        width={720}
        footer={
          <Button variant="primary" size="sm" onClick={() => setInspecting(null)}>
            Close
          </Button>
        }
      >
        {inspecting && (
          <RecordComparison
            invoice={inspecting.invoice}
            transaction={inspecting.transaction}
            status={inspecting.status}
            amountDelta={inspecting.amountDelta}
            dateDelta={inspecting.dateDelta}
            confidence={inspecting.confidence}
            onOpenInvoice={(id) => {
              setInspecting(null)
              navigate(`/app/invoices?open=${id}`)
            }}
            onOpenTransaction={(id) => {
              setInspecting(null)
              navigate(`/app/transactions?open=${id}`)
            }}
          />
        )}
      </Drawer>
    </div>
  )
}
