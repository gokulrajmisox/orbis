const inrFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const inrCompact = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 })
const intFmt = new Intl.NumberFormat('en-IN')

export const money = (n: number) => inrFmt.format(n)
export const moneyCompact = (n: number) => inrCompact.format(n)
export const integer = (n: number) => intFmt.format(n)
export const pct = (n: number, digits = 1) => `${(n * 100).toFixed(digits)}%`
export const signedMoney = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + inrFmt.format(Math.abs(n))
export const signedPct = (n: number, digits = 1) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n * 100).toFixed(digits) + '%'

export const date = (iso: string) =>
  new Date(iso.length === 10 ? iso + 'T00:00:00Z' : iso).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
export const dateShort = (iso: string) =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN', { month: 'short', day: 'numeric', timeZone: 'UTC' })
export const timeAgo = (iso: string, now = Date.parse('2026-12-16T12:00:00Z')) => {
  const mins = Math.round((now - Date.parse(iso)) / 60000)
  if (mins < 60) return `${Math.max(1, mins)}m ago`
  const h = Math.round(mins / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.round(h / 24)}d ago`
}

export const fileSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

export const cn = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ')
