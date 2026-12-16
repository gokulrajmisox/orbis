import { useEffect, useId, useRef, useState } from 'react'
import { Check, Eye, FileSpreadsheet, RefreshCw, Trash2, Upload } from 'lucide-react'
import { cn, fileSize } from '../../lib/format'
import { Button } from '../../components/ui/Button'
import { GlassSurface } from '../../components/ui/GlassSurface'

export interface UploadedFileState {
  name: string
  size: number
  kind: 'invoices' | 'statement'
  previewRows: string[][]
  progress: number // 0..100
  status: 'uploading' | 'ready'
}

const SAMPLE_FILES: Record<
  'invoices' | 'statement',
  { name: string; size: number; headers: string[]; rows: string[][] }
> = {
  invoices: {
    name: 'ap_invoices_dec_16.csv',
    size: 184_320,
    headers: ['Invoice #', 'Vendor', 'Due Date', 'Amount'],
    rows: [
      ['INV-26-04438', 'Northwind Logistics', '2026-12-10', '₹1,48,200.00'],
      ['INV-26-04439', 'Halcyon Cloud Services', '2026-12-12', '₹94,105.00'],
      ['INV-26-04440', 'Atlas Legal LLP', '2026-12-14', '₹2,21,500.00'],
      ['INV-26-04440-R', 'Atlas Legal LLP', '2026-12-21', '₹2,21,500.00'],
    ],
  },
  statement: {
    name: 'operating_4821_dec.csv',
    size: 142_910,
    headers: ['Reference', 'Date', 'Descriptor', 'Amount'],
    rows: [
      ['FT26344K9P2', '2026-12-10', 'NEFT DEBIT NORTHWIND LOGIST INV 04438', '₹1,48,200.00'],
      ['FT26346M4W8', '2026-12-12', 'WIRE OUT HALCYON CLOUD INV 04439', '₹93,855.00'],
      ['FT26347R2X1', '2026-12-13', 'NEFT DEBIT PIONEER STAFF', '₹62,400.00'],
      ['FT26348P7N5', '2026-12-14', 'NEFT DEBIT ATLAS LEGAL LLP INV 04440', '₹2,21,500.00'],
    ],
  },
}

const ACCEPTED_EXT = ['.csv', '.xlsx', '.pdf']

export function UploadZone({
  kind,
  file,
  onSelect,
  onRemove,
}: {
  kind: 'invoices' | 'statement'
  file: UploadedFileState | null
  onSelect: (f: UploadedFileState) => void
  onRemove: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showPreview, setShowPreview] = useState(false)
  const inputId = useId()

  const title = kind === 'invoices' ? 'Invoice export' : 'Bank statement'
  const subtitle =
    kind === 'invoices'
      ? 'Accounts payable ledger (CSV, XLSX, or PDF)'
      : 'Operating account statement lines (CSV, XLSX, or PDF)'

  useEffect(() => {
    if (!file || file.status === 'ready') return
    const id = window.setInterval(() => {
      onSelect({
        ...file,
        progress: Math.min(100, file.progress + 18),
        status: file.progress + 18 >= 100 ? 'ready' : 'uploading',
      })
    }, 85)
    return () => window.clearInterval(id)
  }, [file, onSelect])

  const acceptFile = (raw: File) => {
    const lower = raw.name.toLowerCase()
    if (!ACCEPTED_EXT.some((ext) => lower.endsWith(ext))) {
      setError('Unsupported file format. Please choose a CSV, XLSX, or PDF file.')
      return
    }
    setError(null)
    onSelect({
      name: raw.name,
      size: raw.size || 64_200,
      kind,
      previewRows: SAMPLE_FILES[kind].rows,
      progress: 12,
      status: 'uploading',
    })
  }

  const loadSample = () => {
    setError(null)
    const s = SAMPLE_FILES[kind]
    onSelect({
      name: s.name,
      size: s.size,
      kind,
      previewRows: s.rows,
      progress: 16,
      status: 'uploading',
    })
  }

  return (
    <GlassSurface variant="primary" interactive refract className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="eyebrow text-ink-3">{kind === 'invoices' ? '01 · Payables' : '02 · Cash ledger'}</span>
          <h3 className="mt-1 text-[14.5px] font-semibold tracking-[-0.015em] text-ink">{title}</h3>
        </div>
        {!file && (
          <Button size="sm" variant="ghost" onClick={loadSample}>
            Use sample file
          </Button>
        )}
      </div>

      <input
        id={inputId}
        ref={inputRef}
        type="file"
        accept=".csv,.xlsx,.pdf"
        className="sr-only"
        onChange={(e) => {
          const picked = e.target.files?.[0]
          if (picked) acceptFile(picked)
          e.target.value = ''
        }}
      />

      {!file ? (
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragOver(false)
            const dropped = e.dataTransfer.files?.[0]
            if (dropped) acceptFile(dropped)
          }}
          className={cn(
            'mt-3.5 flex flex-col items-center justify-center rounded-[8px] border border-dashed px-4 py-8 text-center transition-colors',
            dragOver ? 'border-accent bg-accent-faint' : 'border-line-2 bg-paper/50 hover:border-line-3',
          )}
        >
          <div className="grid size-9 place-items-center rounded-full border border-line bg-surface text-ink-2">
            <Upload size={16} aria-hidden />
          </div>
          <p className="mt-3 text-[13px] font-medium text-ink">
            Drop file here, or{' '}
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="text-accent underline decoration-accent/40 underline-offset-2 hover:text-accent-2 focus-ring"
            >
              browse local files
            </button>
          </p>
          <p className="mt-1 text-[12px] text-ink-3">{subtitle}</p>
        </div>
      ) : (
        <div className="mt-3.5 space-y-3">
          <div className="rounded-[8px] border border-line bg-paper/60 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="grid size-9 shrink-0 place-items-center rounded-[7px] border border-line bg-surface text-accent">
                  <FileSpreadsheet size={16} aria-hidden />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-mono text-[13px] font-medium text-ink">{file.name}</p>
                  <p className="tnum mt-0.5 text-[11.5px] text-ink-3">
                    {fileSize(file.size)} · {file.status === 'ready' ? 'Ready (local preview)' : `Simulating read… ${file.progress}%`}
                  </p>
                </div>
              </div>
              {file.status === 'ready' && (
                <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-ok-soft text-ok" aria-label="Ready">
                  <Check size={13} />
                </span>
              )}
            </div>

            {file.status === 'uploading' && (
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-paper-3" role="progressbar" aria-valuenow={file.progress} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-accent transition-[width] duration-100" style={{ width: `${file.progress}%` }} />
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
              <Button size="sm" variant="secondary" icon={<Eye />} onClick={() => setShowPreview((s) => !s)}>
                {showPreview ? 'Hide preview' : 'Preview rows'}
              </Button>
              <Button size="sm" variant="ghost" icon={<RefreshCw />} onClick={() => inputRef.current?.click()}>
                Replace
              </Button>
              <Button size="sm" variant="ghost" icon={<Trash2 />} onClick={onRemove}>
                Remove
              </Button>
            </div>
          </div>

          {showPreview && (
            <div className="app-scroll overflow-x-auto rounded-[8px] border border-line">
              <table className="w-full border-collapse text-[11.5px]">
                <thead>
                  <tr className="border-b border-line bg-paper text-ink-3">
                    {SAMPLE_FILES[kind].headers.map((h) => (
                      <th key={h} className="px-3 py-2 text-left font-mono text-[10px] font-normal uppercase tracking-[0.1em]">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {file.previewRows.map((row, idx) => (
                    <tr key={idx}>
                      {row.map((cell, j) => (
                        <td key={j} className={cn('whitespace-nowrap px-3 py-2 text-ink-2', j === 0 && 'font-mono text-ink')}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-2.5 text-[12px] text-bad">
          {error}
        </p>
      )}
    </GlassSurface>
  )
}
