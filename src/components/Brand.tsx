import { cn } from '../lib/format'

/**
 * ORBIS brand symbol: a closed ledger circle crossed by an inclined orbit,
 * with a single record "in alignment" on the orbit.
 */
export function OrbisMark({ size = 22, className, tone = 'ink' }: { size?: number; className?: string; tone?: 'ink' | 'light' }) {
  const stroke = tone === 'light' ? '#f2efe9' : '#17171a'
  const orbit = tone === 'light' ? '#a9b4ff' : '#4d4fd6'
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={cn('shrink-0', className)} aria-hidden>
      <circle cx="16" cy="16" r="8.6" stroke={stroke} strokeWidth="2.1" />
      <ellipse cx="16" cy="16" rx="14" ry="4.6" stroke={orbit} strokeWidth="1.5" transform="rotate(-24 16 16)" />
      <circle cx="27.4" cy="11.3" r="1.9" fill={orbit} />
    </svg>
  )
}

export function OrbisWordmark({ className, tone = 'ink' }: { className?: string; tone?: 'ink' | 'light' }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <OrbisMark tone={tone} />
      <span className={cn('text-[15px] font-semibold tracking-[0.22em]', tone === 'light' ? 'text-warm' : 'text-ink')}>ORBIS</span>
    </span>
  )
}
