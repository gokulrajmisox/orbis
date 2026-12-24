import { useRef, useState } from 'react'
import { CloudUpload, FileSpreadsheet, Download } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import type { Account, Receipt } from '../../services/imports'
import invoiceExample from '../../../tests/fixtures/valid-invoices.csv?raw'
import bankExample from '../../../tests/fixtures/valid-bank-statement.csv?raw'

export function UploadZone({
  accounts,
  busy,
  upload,
}: {
  accounts: Account[]
  busy: boolean
  upload: (url: string, file: File) => void
}) {
  const picker = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const [drag, setDrag] = useState(false)
  const [kind, setKind] = useState<Receipt['kind']>('invoices')
  const statement = kind === 'statement'
  function select(files: FileList | null) {
    const next = files?.[0]
    if (!next) return
    const msg =
      files.length !== 1
        ? 'Select one file at a time.'
        : !next.name.toLowerCase().endsWith('.csv')
          ? 'Only CSV files are supported.'
          : !next.size || next.size > 10485760
            ? 'Choose a non-empty file up to 10 MiB.'
            : ''
    setError(msg)
    setFile(msg ? undefined : next)
  }
  return (
    <form
      className="import-card"
      onSubmit={(e) => {
        e.preventDefault()
        if (!file) return
        const values = new FormData(e.currentTarget)
        const query = new URLSearchParams({ kind })
        if (statement) for (const key of ['account', 'from', 'to']) query.set(key, String(values.get(key)))
        if (statement && String(values.get('from')) > String(values.get('to'))) {
          setError('End date must be on or after the start date.')
          return
        }
        setError('')
        upload('imports?' + query, file)
      }}
    >
      <fieldset disabled={busy} className="grid min-w-0 gap-4">
        <legend className="mb-3 font-semibold">New import</legend>
        <div className="flex gap-1 rounded-lg bg-paper-2 p-1">
          {(['invoices', 'statement'] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              className="focus-ring flex-1 rounded-md px-2 py-2 aria-pressed:bg-white aria-pressed:shadow-sm"
              onClick={() => {
                setKind(k)
                setFile(undefined)
                setError('')
              }}
            >
              {k === 'invoices' ? 'Invoices' : 'Bank statement'}
            </button>
          ))}
        </div>
        {statement && (
          <>
            <label>
              Bank account
              <select required name="account" defaultValue="">
                <option value="">Select account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} · {a.code} · {a.last_four}
                  </option>
                ))}
              </select>
            </label>
            {!accounts.length && <p role="alert">Ask an administrator to add a workspace bank account.</p>}
            <div className="grid gap-2 sm:grid-cols-2">
              <label>
                Coverage from
                <input name="from" type="date" required />
              </label>
              <label>
                Through
                <input name="to" type="date" required />
              </label>
            </div>
          </>
        )}
        <input
          ref={picker}
          hidden
          aria-label="CSV file"
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => {
            select(e.target.files)
            e.target.value = ''
          }}
        />
        <button
          type="button"
          className={
            'focus-ring grid min-h-40 min-w-0 place-items-center content-center gap-2 rounded-xl border border-dashed p-5 ' +
            (drag ? 'border-accent bg-paper-2' : 'border-line-3 hover:bg-paper-2')
          }
          onClick={() => picker.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            if (!busy) select(e.dataTransfer.files)
          }}
        >
          {file ? <FileSpreadsheet className="text-accent" /> : <CloudUpload className="text-accent" />}
          <strong className="max-w-full break-all">{file ? file.name : 'Choose or drop a CSV file'}</strong>
          <span className="text-xs text-ink-3">{file ? 'Choose another file' : 'UTF-8 · 10 MiB · 10,000 rows'}</span>
        </button>
        {error && (
          <p role="alert" className="text-bad">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" disabled={!file || !!(statement && !accounts.length)}>
          Upload and preview
        </Button>
        <p className="text-xs leading-relaxed text-ink-3">
          INR only · YYYY-MM-DD dates.{' '}
          {statement
            ? 'Use debit and credit, amount with direction, or signed amount (negative = debit).'
            : 'Use the exact workspace vendor name or code.'}{' '}
          PDF and XLSX are not supported.
        </p>
        <a
          className="focus-ring inline-flex items-center gap-2 text-accent underline"
          download={kind + '-sample.csv'}
          href={'data:text/csv;charset=utf-8,' + encodeURIComponent(statement ? bankExample : invoiceExample)}
        >
          <Download size={15} />
          Download {statement ? 'statement' : 'invoice'} sample
        </a>
        {statement && <small>Sample period · 1–31 January 2027</small>}
      </fieldset>
    </form>
  )
}
