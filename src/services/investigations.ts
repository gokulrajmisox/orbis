import { createContext } from 'react'
import type { Identity } from './imports'
import type { FinancialPage } from './financial'

export const WorkspaceIdentity = createContext<Identity | null>(null)
export const categories: Record<string, string> = {
  amount_mismatch: 'Amount mismatch',
  duplicate_invoice: 'Potential duplicate',
  missing_payment: 'Missing payment',
  unmatched_transaction: 'Unmatched bank transaction',
  pending: 'Pending reconciliation',
  manual_review: 'Manual review',
}
export const states: Record<string, string> = {
  open: 'Open',
  under_review: 'Under review',
  resolved: 'Resolved',
  reopened: 'Reopened',
  reviewed: 'Reviewed (legacy)',
}
export type Timeline = FinancialPage<{
  author_name: string | null
  body: string
  created_at: string
  before_state: string | null
  after_state: string | null
  version: number | null
}> & { state: string; version: number }
type Run = {
  id: string
  cutoff: string
  finished_at: string
  account: string
  invoice_file: string
  statement_file: string
}
type Line = {
  id: string
  invoice: string | null
  vendor: string | null
  invoice_amount: string | null
  reference: string | null
  direction: string | null
  bank_amount: string | null
  status: string
  type: string | null
  state: string | null
  difference: string | null
  allocation: string | null
  exception_id: string | null
  reviewer: string | null
  reviewed_at: string | null
}
export type Summary = FinancialPage<Line> & {
  workspace: string
  generated: string
  run: Run | null
  runs: Run[]
  historyTotal: number
  accounts: { id: string; label: string }[]
  invoiceCount: number
  transactionCount: number
  invoices: string
  debits: string
  credits: string
  allocated: string
  exceptions: number
  resolved: number
  discrepancies: string
  unresolved: string
  matched: number
}
