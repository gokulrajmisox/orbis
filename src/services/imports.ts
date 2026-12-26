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
  id: string
  name: string
  motion?: string
  permissions: string[]
  csrfToken: string
  workspaceId: string
  workspaces: { id: string; name: string }[]
}
type HistoryItem = Pick<Receipt, 'id' | 'filename' | 'kind' | 'status' | 'rows' | 'parser' | 'created_at'>
export type HistoryPage = { items: HistoryItem[]; more: boolean; accounts: Account[] }
export type ReconciliationRun = {
  id: string
  invoiceImport: string
  statementImport: string
  engine: string
  status: 'queued' | 'running' | 'completed' | 'failed'
  createdAt: string
  startedAt: string | null
  finishedAt: string | null
  failureCode: string | null
}
export type ReconciliationResult = {
  id: string
  invoice_id: string | null
  transaction_id: string | null
  original_id: string | null
  status: string
  amount_delta: string | null
  date_delta: number | null
  evidence: Record<string, unknown>
  invoice_number: string | null
  invoice_amount: string | null
  invoice_currency: string | null
  invoice_issue_date: string | null
  invoice_due_date: string | null
  vendor_name: string | null
  transaction_reference: string | null
  transaction_description: string | null
  transaction_amount: string | null
  transaction_currency: string | null
  transaction_direction: string | null
  transaction_date: string | null
}
export class RequestError extends Error {
  status = 0
}
const messages: Record<string, string> = {
  DIRECTORY_DENIED: 'Only administrators can change this directory.',
  DIRECTORY_NAME: 'Use a short name and avoid account numbers. Bank names and codes may contain up to four digits.',
  DUPLICATE_CODE: 'This code already exists. Search the directory, including inactive entries.',
  STALE_VERSION: 'Preferences changed. Check the latest settings before saving.',
  STALE_DIRECTORY: 'The entry changed. Refresh the directory before editing again.',
  INVALID_WORKSPACE_ACCOUNT: 'Select an active bank account. Check Settings if the account is missing.',
  REVIEW_DENIED: 'Your account cannot review investigations.',
  REPORT_ACCESS_DENIED: 'Your account cannot access this report.',
  EXCEPTION_NOT_FOUND: 'This investigation is unavailable. Refresh the list.',
  REPORT_NOT_FOUND: 'This run is unavailable for the selected filters. Clear filters or choose another run.',
  REFRESH_SESSION_AND_RETRY: 'Refresh your session and try again.',
  STALE_INVESTIGATION: 'This investigation has changed. Reload the history before making another decision.',
  INVALID_TRANSITION: 'Reload the history to see the current investigation status.',
  EXPLANATION_REQUIRED: 'Explain the decision in at least 15 characters.',
  NARROW_REPORT: 'More than 2,000 records. Filter by vendor, category or status before downloading.',
  INVALID_DATE_RANGE: 'Choose a valid date range with the start before the end.',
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
export async function api<T>(
  path: string,
  method = 'GET',
  body?: object,
  csrf?: string,
  requestSignal?: AbortSignal,
): Promise<T> {
  const form = body instanceof FormData
  const started = performance.now()
  let status = 0
  const safeRoute = ('/api/v1/' + path.split('?')[0]!).replace(/[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}/gi, ':id')
  try {
    const timeout = AbortSignal.timeout(method === 'GET' ? 12000 : 60000)
    const signal = requestSignal ? AbortSignal.any([requestSignal, timeout]) : timeout
    const send = () =>
      fetch('/api/v1/' + path, {
        method,
        credentials: 'same-origin',
        cache: 'no-store',
        signal,
        headers: {
          ...(csrf ? { 'x-csrf-token': csrf } : {}),
          ...(body && !form ? { 'content-type': 'application/json' } : {}),
        },
        body: form ? body : JSON.stringify(body),
      })
    // One recovery attempt within the original deadline. Never replay a mutation.
    const safe = method === 'GET' && !path.startsWith('reports/export')
    let res: Response | undefined
    try {
      res = await send()
    } catch (error) {
      if (!safe || signal.aborted) throw error
    }
    if (!res || (safe && [502, 504].includes(res.status))) {
      await new Promise((resolve) => setTimeout(resolve, 180))
      signal.throwIfAborted()
      res = await send()
    }
    status = res.status
    if (res.ok && (path === 'auth/login' || path === 'auth/logout')) {
      try {
        localStorage.setItem('orbis.session-change', crypto.randomUUID())
      } catch {
        // Private browsing can block storage. Notify other open tabs directly.
        const channel = new BroadcastChannel('orbis.session-change')
        channel.postMessage('changed')
        channel.close()
      }
    }
    if (res.status === 204) return undefined as T
    if (res.ok && res.headers.get('content-type')?.startsWith('text/csv')) return (await res.blob()) as T
    const data = await res.json()
    if (!res.ok) {
      if (res.status === 401 && !requestSignal?.aborted && path !== 'me' && path !== 'auth/login')
        window.dispatchEvent(new Event('orbis:expired'))
      const e = new RequestError(
        messages[data.error?.code] ??
          (res.status >= 500
            ? method === 'GET'
              ? 'Service unavailable. Check your connection and try again.'
              : 'Service unavailable. Check history before resubmitting.'
            : (data.error?.message?.toLowerCase() ?? 'Check the file and try again.')),
      )
      e.status = res.status
      throw e
    }
    return data
  } catch (e) {
    if (e instanceof RequestError) throw e
    throw new RequestError(
      method === 'GET'
        ? 'Cannot reach the service. Check your connection and retry.'
        : 'Cannot reach the service. Refresh and verify the outcome before submitting again.',
    )
  } finally {
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('orbis:network-metric', {
          detail: { route: safeRoute, durationMs: Math.round(performance.now() - started), status },
        }),
      )
    }
  }
}
