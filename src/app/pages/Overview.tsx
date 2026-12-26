import { useCallback, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, RefreshCw } from 'lucide-react'
import { financialRepository } from '../../services/financial'
import { useApiResource } from '../../lib/hooks'
import { formatCount, formatPaise } from '../../lib/financial'
import { date } from '../../lib/format'
import { EmptyState, ErrorState, Panel } from '../../components/ui/Primitives'
import { GlassSurface } from '../../components/ui/GlassSurface'
import { PageHeader } from '../components/PageHeader'
import { FinancialStatus } from '../../components/ui/FinancialStatus'

export default function Overview() {
  const load = useCallback((signal: AbortSignal) => financialRepository.overview(undefined, undefined, signal), [])
  const resource = useApiResource('financial-overview', load)
  const data = resource.data

  const activeRuns = data?.recentRuns.filter((run) => ['queued', 'running'].includes(run.status)) ?? []
  const refresh = resource.reload
  useEffect(() => {
    if (!activeRuns.length) return
    const timer = setTimeout(refresh, 5000)
    return () => clearTimeout(timer)
  }, [activeRuns.length, refresh])

  if (resource.error)
    return (
      <div className="space-y-4">
        <ErrorState message={resource.error} onRetry={resource.reload} />
        {resource.error.includes('Session') && (
          <p className="text-center text-sm text-ink-3">
            <Link className="text-accent underline" to="/app/reconciliation">
              Sign in or refresh your workspace session
            </Link>
          </p>
        )}
      </div>
    )

  const cards = data
    ? [
        {
          label: 'Invoices',
          count: `${formatCount(data.invoiceCount)} records`,
          amount: formatPaise(data.invoiceAmount),
          tone: 'text-ink',
        },
        {
          label: 'Gross bank activity',
          count: `${formatCount(data.transactionCount)} records · debit ${formatPaise(data.debitAmount)} · credit ${formatPaise(data.creditAmount)}`,
          amount: formatPaise(data.transactionAmount),
          tone: 'text-ink',
        },
        {
          label: 'Matched invoices',
          count: formatCount(data.ledger.matched) + ' invoices',
          amount: formatPaise(data.ledger.matchedAmount),
          tone: 'text-ok',
        },
        {
          label: 'Unresolved invoices',
          count: formatCount(data.ledger.unresolved) + ' invoices',
          amount: formatPaise(data.ledger.unresolvedAmount),
          tone: 'text-warn',
        },
        {
          label: 'Allocated payments',
          count: 'Latest completed run',
          amount: data.latestRun ? formatPaise(data.matchedPaymentVolume) : 'No run yet',
          tone: 'text-ink',
        },
        {
          label: 'Unresolved investigations',
          count: <Link className="focus-ring underline text-accent" to="/app/exceptions">Review all investigations</Link>,
          amount: formatCount(data.openExceptionCount),
          tone: 'text-bad',
        },
      ]
    : []

  return (
    <div className="space-y-6">
      <PageHeader
        index="01"
        section="Workspace overview"
        title="Financial overview"
        subtitle="Invoice status reflects the latest completed result for each invoice."
        actions={
          <Link
            to="/app/reconciliation"
            className="focus-ring inline-flex h-9 items-center gap-2 rounded-[7px] bg-ink px-3 text-xs font-medium text-paper"
          >
            <RefreshCw size={14} aria-hidden />
            Imports and reconciliation
          </Link>
        }
      />

      <section aria-label="Financial totals" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {resource.loading && !data
          ? Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="glass-primary min-h-[112px] rounded-[10px] p-4">
                <div className="skeleton h-3 w-32" />
                <div className="skeleton mt-4 h-6 w-44" />
                <div className="skeleton mt-3 h-3 w-24" />
              </div>
            ))
          : cards.map((card) => (
              <GlassSurface key={card.label} variant="primary" className="min-w-0 p-4">
                <p className="eyebrow text-ink-3">{card.label}</p>
                <p
                  className={`tnum overflow-x-auto mt-3 whitespace-nowrap text-[20px] font-semibold tracking-[-0.025em] ${card.tone}`}
                >
                  {card.amount}
                </p>
                <p className="mt-1.5 [word-spacing:0.05em] text-[12px] text-ink-3">{card.count}</p>
              </GlassSurface>
            ))}
      </section>

      {data && data.invoiceCount === 0 && data.transactionCount === 0 && (
        <EmptyState
          title="No financial records yet"
          body="Upload and confirm an invoice file and a bank statement to see workspace totals."
          action={
            <Link to="/app/reconciliation" className="focus-ring rounded-md bg-ink px-3 py-2 text-xs text-paper">
              Open imports
            </Link>
          }
        />
      )}

      {data && data.invoiceCount > 0 && (
        <Panel title="Reconciliation progress" bodyClassName="p-4">
          <p className="text-sm">
            {formatCount(data.ledger.matched)} of {formatCount(data.invoiceCount)} invoices matched
          </p>
          <progress
            className="mt-2 h-2 w-full accent-accent"
            aria-label="Matched invoices"
            max={data.invoiceCount}
            value={data.ledger.matched}
          />
          {data.latestRun ? (
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-ink-2">
              <Link className="focus-ring text-accent underline" to={'/app/reconciliation?runId=' + data.latestRun.id}>
                Latest run · {date(data.latestRun.cutoff)}
              </Link>
              <span>{data.matchedInvoices} matched</span>
              <span>
                {data.amountMismatchCount} amount mismatches ·{' '}
                <span className="whitespace-nowrap">{formatPaise(data.amountDiscrepancy)}</span> difference
              </span>
              <span>{data.duplicateCount} duplicate candidates</span>
              <span>{data.missingPaymentCount} missing payments</span>
              <span>{data.unmatchedTransactions} unmatched transactions</span>
            </div>
          ) : (
            <p className="mt-2 text-xs text-ink-3">No completed run yet.</p>
          )}
        </Panel>
      )}

      {activeRuns.length > 0 && (
        <Panel title="Reconciliation in progress" meta="Current status" bodyClassName="p-4">
          <ul className="space-y-3">
            {activeRuns.map((run) => (
              <li
                key={run.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {run.invoice_filename} + {run.statement_filename}
                  </p>
                  <p className="mt-1 text-xs text-ink-3">
                    Run {run.id.slice(0, 8)} · started {run.started_at ? date(run.started_at.slice(0, 10)) : 'queued'}
                  </p>
                </div>
                <FinancialStatus value={run.status} />
                <progress className="w-full accent-accent" aria-label="Processing; exact progress is not available" />
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Recent imports" meta={data ? `${data.recentImports.length} latest` : undefined} bodyClassName="p-0">
          {resource.loading && !data ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="skeleton h-12 w-full" />
              ))}
            </div>
          ) : data?.recentImports.length ? (
            <ul className="divide-y divide-line">
              {data.recentImports.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{item.filename}</p>
                    <p className="mt-1 text-xs text-ink-3">
                      {item.kind === 'invoices' ? 'Invoices' : 'Bank statement'} · {formatCount(item.rows)} rows
                      {item.account_label ? ` · ${item.account_label}` : ''}
                    </p>
                  </div>
                  <span className="text-xs capitalize text-ink-2">{item.status.replaceAll('_', ' ')}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No imports yet" body="Confirmed files will appear here." />
          )}
        </Panel>

        <Panel title="Recent reconciliation runs" bodyClassName="p-0">
          {resource.loading && !data ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="skeleton h-12 w-full" />
              ))}
            </div>
          ) : data?.recentRuns.length ? (
            <ul className="divide-y divide-line">
              {data.recentRuns.map((run) => (
                <li key={run.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {run.invoice_filename} + {run.statement_filename}
                    </p>
                    <p className="mt-1 text-xs text-ink-3">
                      {date(run.created_at.slice(0, 10))} · cutoff {run.cutoff} ·{' '}
                      <Link className="focus-ring text-accent underline" to={`/app/reconciliation?runId=${run.id}`}>
                        View run
                      </Link>
                    </p>
                  </div>
                  <FinancialStatus value={run.status} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="No reconciliation runs"
              body="Start a run after confirming invoice and statement imports."
              action={
                <Link to="/app/reconciliation" className="focus-ring text-sm text-accent">
                  Open reconciliation <ArrowRight className="inline" size={14} />
                </Link>
              }
            />
          )}
        </Panel>
      </div>
    </div>
  )
}
