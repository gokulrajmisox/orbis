/**
 * Data-access layer.
 *
 * The UI only talks to these functions. Today they resolve local
 * sample data after a short artificial delay (so loading states are
 * visible); a future integration replaces the bodies with fetch calls
 * returning the same types. No network requests are made.
 */
import type { ActivityPoint, ExceptionItem, Invoice, NotificationItem, ReconResult, ReconRun, Transaction } from '../data/types'
import { exceptions, invoices, notifications, reconResults, runs, transactions } from '../data/mock/dataset'
import { trend, weeklyActivity } from '../data/mock/analytics'
import { api, type ReconciliationRun, type ReconciliationResult } from './imports'

const LATENCY = 420
const delay = <T,>(value: T, ms = LATENCY) => new Promise<T>((res) => setTimeout(() => res(value), ms))

export interface OverviewMetrics {
  totalInvoices: number
  reconciled: number
  matchRate: number
  unmatchedTransactions: number
  discrepancies: number
  discrepancyAmount: number
  duplicates: number
  duplicateAmount: number
  outstanding: number
  trends: { invoices: number; reconciled: number; unmatched: number; discrepancies: number; duplicates: number }
}

export function computeOverview(): OverviewMetrics {
  const settled = reconResults.filter((r) => r.status !== 'unmatched')
  const matched = reconResults.filter((r) => r.status === 'matched')
  const mismatches = reconResults.filter((r) => r.status === 'amount_mismatch')
  const dups = reconResults.filter((r) => r.status === 'duplicate')
  const unmatched = reconResults.filter((r) => r.status === 'unmatched')
  return {
    totalInvoices: invoices.length,
    reconciled: matched.length,
    matchRate: matched.length / Math.max(1, settled.length),
    unmatchedTransactions: unmatched.length,
    discrepancies: mismatches.length,
    discrepancyAmount: mismatches.reduce((s, r) => s + Math.abs(r.amountDelta), 0),
    duplicates: dups.length,
    duplicateAmount: dups.reduce((s, r) => s + (r.invoice?.amount ?? 0), 0),
    outstanding: invoices.filter((i) => i.status === 'open' || i.status === 'overdue').reduce((s, i) => s + i.amount, 0),
    trends: {
      invoices: trend(invoices, (i) => i.issueDate),
      reconciled: trend(matched, (r) => r.transaction?.date),
      unmatched: trend(unmatched, (r) => r.transaction?.date),
      discrepancies: trend(mismatches, (r) => r.transaction?.date, 60),
      duplicates: trend(dups, (r) => r.invoice?.issueDate, 60),
    },
  }
}

export const repository = {
  listReconciliationRuns: (limit=20) => api<{items:ReconciliationRun[]}>(`reconciliation/runs?limit=${limit}`),
  getReconciliationRun: (id:string) => api<{run:ReconciliationRun}>(`reconciliation/runs/${id}`),
  startReconciliation: (invoiceImport:string, statementImport:string, csrf:string) => api<{run:ReconciliationRun}>('reconciliation/runs','POST',{invoiceImport,statementImport,requestKey:crypto.randomUUID()},csrf),
  getReconciliationResults: (id:string,page=1,limit=50) => api<{items:ReconciliationResult[];status:string}>(`reconciliation/runs/${id}/results?page=${page}&limit=${limit}`),
  getOverview: () => delay(computeOverview()),
  getActivity: (weeks = 26): Promise<ActivityPoint[]> => delay(weeklyActivity(reconResults, exceptions, weeks)),
  getInvoices: (): Promise<Invoice[]> => delay(invoices),
  getTransactions: (): Promise<Transaction[]> => delay(transactions),
  /** Sample reconciliation output — predetermined, not computed from uploaded files. */
  getReconciliation: (): Promise<ReconResult[]> => delay(reconResults, 300),
  getExceptions: (): Promise<ExceptionItem[]> => delay(exceptions),
  getRuns: (): Promise<ReconRun[]> => delay(runs),
  getNotifications: (): Promise<NotificationItem[]> => delay(notifications, 0),
}

/** Synchronous access for search / command palette indexing. */
export const localIndex = { invoices, transactions, exceptions }
