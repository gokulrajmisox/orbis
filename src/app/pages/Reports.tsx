import { useMemo } from 'react'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Download } from 'lucide-react'
import type { ExceptionType, ReconRun } from '../../data/types'
import { downloadCsv } from '../../lib/csv'
import { date, integer, money, pct } from '../../lib/format'
import { useMediaQuery, useReducedMotion, useResource } from '../../lib/hooks'
import { repository } from '../../services/repository'
import { toast } from '../../state/review'
import { Button } from '../../components/ui/Button'
import { ErrorState, Panel } from '../../components/ui/Primitives'
import { PageHeader } from '../components/PageHeader'
import { exceptionMeta } from '../../components/ui/Status'
import { DataTable, type Column } from '../../components/ui/Table'
import { ActivityChart } from '../components/ActivityChart'
import { MetricStrip, type MetricItem } from '../components/MetricStrip'

const TYPE_COLORS: Record<ExceptionType, string> = {
  duplicate_invoice: '#6145b8',
  missing_payment: '#b02a22',
  amount_mismatch: '#9a5a0f',
  unmatched_transaction: '#4b5563',
}

export default function Reports() {
  const overview = useResource(repository.getOverview)
  const activity = useResource(() => repository.getActivity(26))
  const exceptionsRes = useResource(repository.getExceptions)
  const runsRes = useResource(repository.getRuns)
  const reduced = useReducedMotion()
  const isNarrowMobile = useMediaQuery('(max-width: 479px)')

  const breakdown = useMemo(() => {
    const list = exceptionsRes.data ?? []
    const total = Math.max(1, list.length)
    const types: ExceptionType[] = ['missing_payment', 'amount_mismatch', 'duplicate_invoice', 'unmatched_transaction']
    return types.map((type) => {
      const items = list.filter((e) => e.type === type)
      return {
        type,
        label: exceptionMeta[type].label,
        count: items.length,
        share: items.length / total,
        amount: items.reduce((s, e) => s + e.amount, 0),
        color: TYPE_COLORS[type],
      }
    })
  }, [exceptionsRes.data])

  const metrics = useMemo<MetricItem[]>(() => {
    const o = overview.data
    const volume = (activity.data ?? []).reduce((s, p) => s + p.volume, 0)
    const exTotal = breakdown.reduce((s, b) => s + b.amount, 0)
    if (!o) return []
    return [
      { id: 'rate', label: 'Match rate', value: pct(o.matchRate), sub: `${integer(o.reconciled)} matched invoices` },
      { id: 'volume', label: 'Reconciled volume', value: money(volume), sub: '26-week settled cash' },
      { id: 'out', label: 'Outstanding AP', value: money(o.outstanding), sub: 'Open & overdue payables' },
      { id: 'ex', label: 'Exception exposure', value: money(exTotal), sub: `${integer(exceptionsRes.data?.length ?? 0)} detected items` },
      { id: 'runs', label: 'Completed runs', value: integer(runsRes.data?.length ?? 0), sub: 'Bi-weekly close cadence' },
    ]
  }, [overview.data, activity.data, breakdown, exceptionsRes.data, runsRes.data])

  const exportSummary = () => {
    downloadCsv('orbis-close-summary-sample.csv', metrics, [
      { header: 'Metric', value: (m) => m.label },
      { header: 'Value', value: (m) => m.value },
      { header: 'Notes', value: (m) => (typeof m.sub === 'string' ? m.sub : '') },
    ])
    toast({ title: 'Summary CSV downloaded', body: 'Generated locally from sample close figures.' })
  }

  const exportExceptions = () => {
    downloadCsv('orbis-exceptions-sample.csv', exceptionsRes.data ?? [], [
      { header: 'ID', value: (e) => e.id },
      { header: 'Type', value: (e) => exceptionMeta[e.type].label },
      { header: 'Severity', value: (e) => e.severity },
      { header: 'Title', value: (e) => e.title },
      { header: 'Exposure INR', value: (e) => e.amount },
      { header: 'Detected', value: (e) => e.detectedAt },
    ])
    toast({ title: 'Exceptions CSV downloaded' })
  }

  const exportRuns = () => {
    downloadCsv('orbis-run-history-sample.csv', runsRes.data ?? [], [
      { header: 'Run ID', value: (r) => r.id },
      { header: 'Date', value: (r) => r.startedAt },
      { header: 'Invoice file', value: (r) => r.invoiceFile },
      { header: 'Statement file', value: (r) => r.statementFile },
      { header: 'Records', value: (r) => r.records },
      { header: 'Matched', value: (r) => r.matched },
      { header: 'Exceptions', value: (r) => r.exceptions },
      { header: 'Duration (s)', value: (r) => r.durationSec },
    ])
    toast({ title: 'Processing history CSV downloaded' })
  }

  const runCols: Column<ReconRun>[] = [
    { key: 'id', header: 'Run', cell: (r) => <span className="font-mono text-[12.5px] font-medium text-ink">{r.id}</span> },
    { key: 'date', header: 'Date', cell: (r) => <span className="tnum text-ink-3">{date(r.startedAt)}</span> },
    {
      key: 'files',
      header: 'Source files',
      cell: (r) => (
        <div className="font-mono text-[11.5px] text-ink-2">
          <p>{r.invoiceFile}</p>
          <p className="text-ink-3">{r.statementFile}</p>
        </div>
      ),
    },
    { key: 'records', header: 'Records', align: 'right', cell: (r) => <span className="tnum text-ink">{integer(r.records)}</span> },
    {
      key: 'rate',
      header: 'Match rate',
      align: 'right',
      cell: (r) => <span className="tnum font-medium text-ok">{pct(r.matched / r.records)}</span>,
    },
    { key: 'ex', header: 'Exceptions', align: 'right', cell: (r) => <span className="tnum text-ink-2">{r.exceptions}</span> },
    { key: 'dur', header: 'Duration', align: 'right', cell: (r) => <span className="tnum font-mono text-[12px] text-ink-3">{r.durationSec}s</span> },
    { key: 'by', header: 'Triggered by', cell: (r) => <span className="text-ink-2">{r.runBy}</span> },
  ]

  if (overview.error) return <ErrorState message={overview.error} onRetry={overview.reload} />

  return (
    <div className="space-y-6">
      <PageHeader
        index="06"
        section="Reports"
        title="Close summary"
        accent="& exports."
        subtitle="All CSV downloads are generated client-side from displayed sample records."
        actions={
          <>
            <Button size="sm" variant="secondary" icon={<Download />} onClick={exportSummary}>
              Summary CSV
            </Button>
            <Button size="sm" variant="secondary" icon={<Download />} onClick={exportExceptions}>
              Exceptions CSV
            </Button>
            <Button size="sm" variant="primary" icon={<Download />} onClick={exportRuns}>
              Run history CSV
            </Button>
          </>
        }
      />

      <MetricStrip items={metrics} loading={overview.loading || activity.loading} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <ActivityChart data={activity.data} loading={activity.loading} title="Reconciliation throughput" allowRange={false} />
        </div>

        <Panel title="Exception breakdown" surface="primary" interactive meta="By category & exposure" className="overflow-hidden lg:col-span-5" bodyClassName="p-4 sm:p-5">
          {exceptionsRes.loading ? (
            <div className="skeleton h-[260px] w-full" />
          ) : (
            <div className="space-y-4">
              <div className="h-[150px] w-full min-w-0 overflow-hidden">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={breakdown} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
                    <XAxis type="number" hide />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={isNarrowMobile ? 96 : 124}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#36363c', fontSize: isNarrowMobile ? 10.5 : 11.5 }}
                    />
                    <Tooltip
                      cursor={{ fill: '#efece5' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null
                        const b = payload[0].payload as (typeof breakdown)[number]
                        return (
                          <div className="rounded-[8px] border border-line bg-surface px-3 py-2 text-[12px] shadow-float">
                            <p className="font-medium text-ink">{b.label}</p>
                            <p className="tnum mt-0.5 text-ink-3">
                              {b.count} items · {money(b.amount)}
                            </p>
                          </div>
                        )
                      }}
                    />
                    <Bar dataKey="count" barSize={14} radius={[0, 4, 4, 0]} isAnimationActive={!reduced}>
                      {breakdown.map((b) => (
                        <Cell key={b.type} fill={b.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="divide-y divide-line border-t border-line pt-2 text-[12.5px]">
                {breakdown.map((b) => (
                  <div key={b.type} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                    <span className="inline-flex items-center gap-2 text-ink-2">
                      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: b.color }} aria-hidden />
                      {b.label}
                    </span>
                    <span className="tnum font-mono text-[12px] text-ink">
                      {b.count} <span className="text-ink-3">({pct(b.share, 0)})</span> · {money(b.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Processing history" meta="Recent close cycles">
        <DataTable
          caption="Processing history"
          columns={runCols}
          rows={runsRes.data ?? []}
          rowKey={(r) => r.id}
          loading={runsRes.loading}
          minWidth={780}
          mobileRow={(r) => (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-mono text-[12.5px] font-medium text-ink">{r.id}</p>
                <p className="mt-0.5 truncate font-mono text-[11px] text-ink-3">{r.invoiceFile}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="tnum text-[13px] font-medium text-ok">{pct(r.matched / r.records)}</p>
                <p className="tnum text-[11.5px] text-ink-3">{r.exceptions} exceptions</p>
              </div>
            </div>
          )}
        />
      </Panel>
    </div>
  )
}
