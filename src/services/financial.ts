import { api } from './imports'

export type FinancialPage<T> = { items: T[]; total: number; page: number; limit: number; pages: number }
export type FinancialInvoice = {
  id: string
  import_id: string
  row_no: number
  number: string
  amount: string
  allocated_amount: string
  currency: string
  issue_date: string
  due_date: string
  vendor_id: string
  vendor_name: string
  vendor_code: string
  reconciliation_status: string | null
}
export type FinancialInvoiceResult = {
  id: string
  created_at: string
  run_id: string
  status: string
  amount_delta: string | null
  date_delta: number | null
  evidence: Record<string, unknown>
  transaction_id: string | null
  transaction_reference: string | null
  allocated_amount: string
}
export type FinancialInvoiceDetail = Omit<FinancialInvoice, 'reconciliation_status'> & {
  source_filename: string
  reconciliation_results: FinancialInvoiceResult[]
}
export type FinancialTransaction = {
  id: string
  import_id: string
  row_no: number
  reference: string
  posted: string
  direction: 'debit' | 'credit'
  amount: string
  currency: string
  description: string
  invoice_reference: string | null
  vendor_id: string | null
  vendor_name: string | null
  vendor_code: string | null
  account_id: string | null
  account_label: string | null
  linked_invoice_number: string | null
  reconciliation_status: string | null
}
export type FinancialTransactionDetail = Omit<FinancialTransaction, 'reconciliation_status' | 'linked_invoice_number'> & {
  source_filename: string
  reconciliation_results: Array<{
    id: string
    created_at: string
    run_id: string
    status: string
    amount_delta: string | null
    date_delta: number | null
    evidence: Record<string, unknown>
    invoice_id: string | null
    invoice_number: string | null
  }>
}
export type FinancialException = {
  vendor_name: string | null
  id: string
  type: string
  severity: string
  title: string
  exposure: string | null
  state: string
  version: number
  created_at: string
  transaction_direction: string | null
  transaction_description: string | null
  transaction_date: string | null
  invoice_issue_date: string | null
  invoice_due_date: string | null
  date_delta: number | null
  result_id: string
  run_id: string
  result_status: string
  amount_delta: string | null
  evidence: Record<string, unknown>
  invoice_id: string | null
  invoice_number: string | null
  invoice_amount: string | null
  transaction_id: string | null
  transaction_reference: string | null
  transaction_amount: string | null
}
export type FinancialImportSummary = {
  id: string
  kind: 'invoices' | 'statement'
  filename: string
  status: string
  rows: number
  created_at: string
  coverage_from: string | null
  coverage_to: string | null
  complete: boolean
  account_id: string | null
  account_label: string | null
}
export type FinancialRunSummary = {
  id: string
  status: 'queued' | 'running' | 'completed' | 'failed'
  created_at: string
  started_at: string | null
  finished_at: string | null
  cutoff: string
  invoice_filename: string
  statement_filename: string
}
export type FinancialOverview = {
  ledger: { matched: number; matchedAmount: string; unresolved: number; unresolvedAmount: string }
  invoiceCount: number
  invoiceAmount: string
  transactionCount: number
  transactionAmount: string
  debitAmount: string
  creditAmount: string
  unresolvedInvoiceCount: number
  unresolvedInvoiceAmount: string
  matchedInvoices: number
  matchedInvoiceAmount: string
  matchedPaymentVolume: string
  amountMismatchCount: number
  amountDiscrepancy: string
  duplicateCount: number
  missingPaymentCount: number
  unmatchedTransactions: number
  pendingCount: number
  manualReviewCount: number
  openExceptionCount: number
  openExceptionExposure: string
  latestRun: null | { id: string; status: string; created_at: string; finished_at: string | null; cutoff: string }
  recentImports: FinancialImportSummary[]
  recentRuns: FinancialRunSummary[]
  scope: { from: string | null; to: string | null; latestCompletedRunOnly: boolean }
}
export const query = (values: Record<string, string | number | undefined>) => {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== '') params.set(key, String(value))
  return params.size ? `?${params}` : ''
}

/** Authenticated, no-store read APIs. Amounts stay decimal integer strings (paise). */
export const financialRepository = {
  overview: (from?: string, to?: string, signal?: AbortSignal) =>
    api<FinancialOverview>(`overview${query({ from, to })}`, 'GET', undefined, undefined, signal),
  invoices: (filters: Record<string, string | number | undefined> = {}, signal?: AbortSignal) =>
    api<FinancialPage<FinancialInvoice>>(`invoices${query(filters)}`, 'GET', undefined, undefined, signal),
  invoice: (id: string, signal?: AbortSignal) =>
    api<{ invoice: FinancialInvoiceDetail }>(`invoices/${encodeURIComponent(id)}`, 'GET', undefined, undefined, signal),
  transactions: (filters: Record<string, string | number | undefined> = {}, signal?: AbortSignal) =>
    api<FinancialPage<FinancialTransaction> & { accounts: { id: string; label: string; last_four: string }[] }>(
      `transactions${query(filters)}`,
      'GET',
      undefined,
      undefined,
      signal,
    ),
  transaction: (id: string, signal?: AbortSignal) =>
    api<{ transaction: FinancialTransactionDetail }>(
      `transactions/${encodeURIComponent(id)}`,
      'GET',
      undefined,
      undefined,
      signal,
    ),
  exceptions: (filters: Record<string, string | number | undefined> = {}, signal?: AbortSignal) =>
    api<FinancialPage<FinancialException>>(`exceptions${query(filters)}`, 'GET', undefined, undefined, signal),
  reports: (filters: Record<string, string | number | undefined> = {}, signal?: AbortSignal) =>
    api<FinancialPage<Record<string, unknown>>>(`reports${query(filters)}`, 'GET', undefined, undefined, signal),
}
