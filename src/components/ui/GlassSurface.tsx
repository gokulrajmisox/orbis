import { useEffect, useRef, type HTMLAttributes, type ReactNode } from 'react'
import { cn } from '../../lib/format'
import { useMediaQuery, useReducedMotion } from '../../lib/hooks'
import { attachLiquidGlass } from '../../lib/liquidGlass'

export type GlassVariant = 'primary' | 'secondary' | 'dark' | 'ledger'

export interface GlassSurfaceProps extends HTMLAttributes<HTMLDivElement> {
  variant?: GlassVariant
  interactive?: boolean
  /** Enables subtle Chromium rim refraction on compact desktop panels. */
  refract?: boolean
  children: ReactNode
}

const variantClass: Record<GlassVariant, string> = {
  primary: 'glass-primary',
  secondary: 'glass-secondary',
  dark: 'glass-dark',
  ledger: 'glass-ledger',
}

export function GlassSurface({
  variant = 'primary',
  interactive = false,
  refract = false,
  className,
  children,
  onPointerMove,
  ...rest
}: GlassSurfaceProps) {
  const ref = useRef<HTMLDivElement>(null)
  const finePointer = useMediaQuery('(pointer: fine)')
  const reduced = useReducedMotion()

  useEffect(() => {
    if (!refract || !finePointer || reduced || !ref.current) return
    const handle = attachLiquidGlass(ref.current)
    return () => handle.destroy()
  }, [refract, finePointer, reduced])

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    onPointerMove?.(e)
    if (!interactive || reduced || !finePointer || !ref.current) return
    const rect = ref.current.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100
    ref.current.style.setProperty('--gx', `${x.toFixed(1)}%`)
    ref.current.style.setProperty('--gy', `${y.toFixed(1)}%`)
  }

  return (
    <div
      ref={ref}
      onPointerMove={handleMove}
      className={cn(
        'rounded-[12px] transition-[transform,box-shadow,border-color] duration-200 ease-out',
        variantClass[variant],
        interactive && 'glass-interactive',
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  )
}
