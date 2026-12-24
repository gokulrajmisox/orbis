export type Account = { id: string; code: string; label: string; last_four: string }
export type Issue = { row: number; field: string; message: string; code: string }
export type Preview = {
  headers: string[]
  values: string[][]
  fields: string[]
  mapping: Record<string, number>
  version: string
  warnings: Issue[]
  warningCount: number
  normalized: { amount: string; direction?: string }[]
}
export type Receipt = {
  id: string
  parser: string
  processingError?: string
  filename: string
  kind: 'statement' | 'invoices'
  status: string
  rows: number
  errors: number
  created_at: string
  preview?: Preview
  issues?: Issue[]
  duplicate?: boolean
  coverage_from?: string
  coverage_to?: string
  account_id?: string
  complete: boolean
}
export type Identity = {
  name: string
  permissions: string[]
  csrfToken: string
  workspaceId: string
  workspaces: { id: string; name: string }[]
}
type HistoryItem = Pick<Receipt, 'id' | 'filename' | 'kind' | 'status' | 'rows' | 'parser' | 'created_at'>
export type HistoryPage = { items: HistoryItem[]; more: boolean; accounts: Account[] }
export type ReconciliationRun = {id:string;invoiceImport:string;statementImport:string;engine:string;status:'queued'|'running'|'completed'|'failed';createdAt:string;startedAt:string|null;finishedAt:string|null;failureCode:string|null}
export type ReconciliationResult = {id:string;invoice_id:string|null;transaction_id:string|null;original_id:string|null;status:string;amount_delta:string|null;date_delta:number|null;evidence:Record<string,unknown>;invoice_number:string|null;invoice_amount:string|null;invoice_currency:string|null;invoice_issue_date:string|null;invoice_due_date:string|null;vendor_name:string|null;transaction_reference:string|null;transaction_description:string|null;transaction_amount:string|null;transaction_currency:string|null;transaction_direction:string|null;transaction_date:string|null}
export class RequestError extends Error {
  status = 0
}
const messages: Record<string, string> = {
  INVALID_CREDENTIALS: 'Check your email and password.',
  UNAUTHENTICATED: 'Session expired. Sign in again.',
  CHECK_UTF8_CSV_QUOTES_AND_COLUMN_COUNTS: 'Save as UTF-8 CSV. Check quotes and the number of columns in each row.',
  OVERLAPPING_STATEMENT_PERIOD:
    'This account already has a confirmed statement covering those dates. Review history before continuing.',
  INVOICE_ALREADY_IMPORTED_REVIEW_SOURCE:
    'A vendor and invoice number already appear in the ledger. Review the original before importing again.',
  BANK_REFERENCE_ALREADY_IMPORTED: 'A reference already exists for this account. Check the statement against history.',
  FILE_METADATA_CONFLICT: 'This file already exists with different details. Review the earlier import in history.',
  PREVIEW_CHANGED_RELOAD: 'The preview changed. Reopen it from history.',
  INVALID_MAPPING: 'Use each source column only once.',
  RATE_LIMITED: 'Too many requests. Wait one minute, then retry.',
}
export async function api<T>(path: string, method = 'GET', body?: object, csrf?: string): Promise<T> {
  const form = body instanceof FormData
  try {
    const res = await fetch('/api/v1/' + path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(60000),
      headers: {
        ...(csrf ? { 'x-csrf-token': csrf } : {}),
        ...(body && !form ? { 'content-type': 'application/json' } : {}),
      },
      body: form ? body : JSON.stringify(body),
    })
    if (res.status === 204) return undefined as T
    const data = await res.json()
    if (!res.ok) {
      const e = new RequestError(
        messages[data.error?.code] ??
          (res.status >= 500
            ? 'Service unavailable. Retry or check history before resubmitting.'
            : (data.error?.message?.toLowerCase() ?? 'Check the file and try again.')),
      )
      e.status = res.status
      throw e
    }
    return data
  } catch (e) {
    if (e instanceof RequestError) throw e
    throw new RequestError('Cannot reach the service. Check your connection and retry.')
  }
}
