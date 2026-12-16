import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cn } from '../../lib/format'

type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  icon?: ReactNode
  iconRight?: ReactNode
  iconOnly?: boolean
}

const variants: Record<Variant, string> = {
  primary: 'bg-ink text-paper hover:bg-ink-2 shadow-[0_1px_0_rgb(255_255_255/0.16)_inset,0_4px_12px_-4px_rgb(28_32_64/0.35)]',
  accent: 'bg-accent text-white hover:bg-accent-2 shadow-[0_1px_0_rgb(255_255_255/0.22)_inset,0_4px_14px_-4px_rgb(77_79_214/0.42)]',
  secondary: 'bg-white/80 backdrop-blur-sm text-ink border border-line-2 hover:border-line-3 hover:bg-white shadow-[0_1px_0_rgb(255_255_255/0.9)_inset,0_2px_6px_-2px_rgb(28_32_64/0.08)]',
  ghost: 'text-ink-2 hover:bg-ink/[0.05] hover:text-ink',
  danger: 'bg-white/80 text-bad border border-line-2 hover:border-bad/40 hover:bg-bad-soft',
}
const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[12.5px] gap-1.5',
  md: 'h-9 px-3.5 text-[13px] gap-2',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, iconRight, iconOnly, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'relative inline-flex select-none items-center justify-center whitespace-nowrap rounded-[5px] font-medium tracking-[-0.005em]',
        'transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out active:scale-[0.97]',
        'disabled:opacity-45 disabled:active:scale-100 focus-ring',
        variants[variant],
        sizes[size],
        iconOnly && (size === 'sm' ? 'w-8 px-0' : 'w-9 px-0'),
        className,
      )}
      {...rest}
    >
      {icon && <span className="inline-flex shrink-0 [&>svg]:size-[15px]" aria-hidden>{icon}</span>}
      {!iconOnly && children}
      {iconOnly && <span className="sr-only">{children}</span>}
      {iconRight && <span className="inline-flex shrink-0 [&>svg]:size-[15px]" aria-hidden>{iconRight}</span>}
    </button>
  )
})
