import { useEffect, useRef, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { useReducedMotion } from '../lib/hooks'
import { computeBootProgress, getBootStageLabel, useBootStore } from '../state/boot'

export function Preloader() {
  const reduced = useReducedMotion()
  const fontsReady = useBootStore((s) => s.fontsReady)
  const routeReady = useBootStore((s) => s.routeReady)
  const envReady = useBootStore((s) => s.envReady)
  const assetsReady = useBootStore((s) => s.assetsReady)
  const interactionsReady = useBootStore((s) => s.interactionsReady)
  const phase = useBootStore((s) => s.phase)
  const error = useBootStore((s) => s.error)
  const retryCount = useBootStore((s) => s.retryCount)
  const setPhase = useBootStore((s) => s.setPhase)
  const mark = useBootStore((s) => s.mark)
  const retry = useBootStore((s) => s.retry)
  const forceReady = useBootStore((s) => s.forceReady)

  const milestones = { fontsReady, routeReady, envReady, assetsReady, interactionsReady }
  const targetPct = computeBootProgress(milestones)
  const stageLabel = getBootStageLabel(milestones)

  const [displayedPct, setDisplayedPct] = useState(0)
  const displayedRef = useRef(0)
  const revealTimersRef = useRef<number[]>([])

  // Initialize boot path awareness + real font readiness
  useEffect(() => {
    const state = useBootStore.getState()
    state.initBoot(window.location.pathname)

    let cancelled = false
    const onFonts = () => {
      if (!cancelled) mark({ fontsReady: true })
    }

    if (document.fonts && document.fonts.status === 'loaded') {
      onFonts()
    } else if (document.fonts?.ready) {
      document.fonts.ready.then(onFonts).catch(onFonts)
    } else {
      onFonts()
    }

    return () => {
      cancelled = true
    }
  }, [mark, retryCount])

  // Watchdog to prevent infinite loading if an external font/GPU hook stalls
  useEffect(() => {
    if (phase !== 'loading' || error) return
    const id = window.setTimeout(() => {
      const s = useBootStore.getState()
      if (s.phase === 'loading' && !s.error) {
        s.forceReady()
      }
    }, 9500)
    return () => window.clearTimeout(id)
  }, [phase, error, retryCount])

  // Reset display progress on manual retry
  useEffect(() => {
    if (retryCount === 0) return
    displayedRef.current = 0
    setDisplayedPct(0)
  }, [retryCount])

  // Smooth, self-terminating rAF interpolation strictly toward real targetPct
  useEffect(() => {
    if (phase !== 'loading' || error) return

    if (reduced) {
      displayedRef.current = targetPct
      setDisplayedPct(targetPct)
      return
    }

    let rafId: number | undefined
    const tick = () => {
      const current = displayedRef.current
      const diff = targetPct - current
      if (diff <= 0.35) {
        displayedRef.current = targetPct
        setDisplayedPct(targetPct)
        rafId = undefined
        return
      }
      const next = current + Math.max(1.8, diff * 0.28)
      displayedRef.current = Math.min(targetPct, next)
      setDisplayedPct(displayedRef.current)
      rafId = requestAnimationFrame(tick)
    }

    if (Math.abs(targetPct - displayedRef.current) > 0.1) {
      rafId = requestAnimationFrame(tick)
    }

    return () => {
      if (rafId !== undefined) cancelAnimationFrame(rafId)
    }
  }, [targetPct, phase, error, reduced])

  // Controlled cinematic transition once real readiness & displayedPct reach 100%
  useEffect(() => {
    if (phase !== 'loading' || error) return
    if (targetPct < 100 || displayedPct < 99.6) return

    const holdMs = reduced ? 30 : 120
    const exitMs = reduced ? 90 : 460

    const t1 = window.setTimeout(() => {
      setPhase('revealing')
      const t2 = window.setTimeout(() => {
        setPhase('done')
      }, exitMs)
      revealTimersRef.current.push(t2)
    }, holdMs)

    revealTimersRef.current.push(t1)
    return () => {
      revealTimersRef.current.forEach((id) => window.clearTimeout(id))
      revealTimersRef.current = []
    }
  }, [phase, error, targetPct, displayedPct, reduced, setPhase])

  if (phase === 'done') return null

  const pctInt = Math.min(100, Math.round(displayedPct))
  const formattedPct = `${String(pctInt).padStart(3, '0')}%`
  const revealing = phase === 'revealing'

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`ORBIS loading ${formattedPct}, ${stageLabel}`}
      className="fixed inset-0 z-[120] flex flex-col items-center justify-center overflow-hidden bg-[#050505] px-4 text-warm select-none transition-[opacity,transform] duration-[460ms] ease-[cubic-bezier(0.16,1,0.3,1)] sm:px-6"
      style={{
        opacity: revealing ? 0 : 1,
        transform: revealing && !reduced ? 'scale(1.018)' : 'scale(1)',
        pointerEvents: revealing ? 'none' : 'auto',
        backgroundImage:
          'radial-gradient(ellipse 68% 54% at 50% 48%, rgba(255, 255, 255, 0.036) 0%, #050505 72%)',
      }}
    >
      {/* Subtle architectural frame lines matching hero studio aesthetic */}
      <div className="pointer-events-none fixed inset-0 hidden sm:block" aria-hidden>
        <div className="mx-auto grid h-full max-w-[1440px] grid-cols-6">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="border-r border-white/[0.03] first:border-l" />
          ))}
        </div>
      </div>

      <div className="relative z-10 flex w-full max-w-[420px] flex-col items-center text-center">
        {/* Platinum Orbital Identity + Rotating Highlight Ring */}
        <div className="relative grid size-[132px] place-items-center sm:size-[172px]">
          <svg
            viewBox="0 0 200 200"
            className="pointer-events-none absolute inset-0 h-full w-full"
            fill="none"
            aria-hidden
          >
            <defs>
              <linearGradient id="orbis-pre-platinum" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="rgba(237, 234, 226, 0)" />
                <stop offset="48%" stopColor="rgba(212, 216, 224, 0.25)" />
                <stop offset="86%" stopColor="rgba(237, 234, 226, 0.92)" />
                <stop offset="100%" stopColor="#e5be5e" />
              </linearGradient>
              <radialGradient id="orbis-pre-glint">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="50%" stopColor="#edeae2" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#edeae2" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Static outer perimeter hairline */}
            <circle cx="100" cy="100" r="88" stroke="rgba(237, 234, 226, 0.1)" strokeWidth="1" />

            {/* Subtle inner brushed reticle */}
            <circle
              cx="100"
              cy="100"
              r="62"
              stroke="rgba(214, 203, 184, 0.14)"
              strokeWidth="0.75"
              strokeDasharray="2 6"
            />

            {/* Slowly rotating orbital ring with traveling platinum highlight bead */}
            <g className="preloader-orbit-ring">
              <ellipse
                cx="100"
                cy="100"
                rx="88"
                ry="34"
                stroke="url(#orbis-pre-platinum)"
                strokeWidth="1.25"
                transform="rotate(-24 100 100)"
              />
              {/* Platinum specular highlight node */}
              <g transform="rotate(-24 100 100)">
                <circle cx="188" cy="100" r="7" fill="url(#orbis-pre-glint)" />
                <circle cx="188" cy="100" r="2.2" fill="#f5f3ed" />
              </g>
            </g>
          </svg>

          {/* Wordmark centered inside the orbital frame */}
          <span className="preloader-metal-text relative z-10 text-[16px] font-semibold tracking-[0.38em] sm:text-[18px]">
            ORBIS
          </span>
        </div>

        {/* Minimal Editorial Typography */}
        <p className="mt-7 font-serif text-[20px] uppercase tracking-[0.04em] text-warm/90 sm:mt-8 sm:text-[24px]">
          Preparing your financial environment
        </p>

        {/* Fine Horizontal Progress Indicator */}
        <div className="mt-7 w-full max-w-[320px] sm:mt-8 sm:max-w-[392px]">
          <div className="relative h-px w-full overflow-visible bg-white/[0.12]">
            <div
              className="relative h-full transition-[width] duration-150 ease-out"
              style={{
                width: `${displayedPct}%`,
                background:
                  'linear-gradient(90deg, rgba(160, 165, 176, 0.45) 0%, #edeae2 78%, #e5be5e 100%)',
              }}
            >
              {pctInt > 0 && pctInt < 100 && (
                <span
                  aria-hidden
                  className="absolute -top-px right-0 h-[3px] w-2 rounded-full bg-warm shadow-[0_0_8px_rgba(237,234,226,0.65)]"
                />
              )}
            </div>
          </div>

          <div className="mt-3.5 flex items-baseline justify-between gap-2">
            <span className="whitespace-nowrap font-mono text-[8.5px] font-medium uppercase tracking-[0.05em] text-silver min-[360px]:text-[9.5px] min-[360px]:tracking-[0.08em] sm:text-[11px] sm:tracking-[0.14em]">
              {error ? '00 / INTERRUPTED' : stageLabel}
            </span>
            <span className="tnum shrink-0 font-sans text-[11.5px] font-medium tracking-[0.06em] text-warm sm:text-[13px] sm:tracking-[0.08em]">
              {formattedPct}
            </span>
          </div>
        </div>

        {/* Recovery UI when a critical chunk/module fails */}
        {error && (
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={retry}
              className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border border-warm/30 bg-warm/10 px-4 font-mono text-[11px] uppercase tracking-[0.12em] text-warm transition-colors hover:border-warm hover:bg-warm hover:text-obsidian focus-ring"
            >
              <RotateCcw size={12} aria-hidden />
              <span>Retry</span>
            </button>
            <button
              type="button"
              onClick={forceReady}
              className="inline-flex h-9 items-center whitespace-nowrap rounded-full border border-white/15 px-4 font-mono text-[11px] uppercase tracking-[0.12em] text-silver transition-colors hover:border-warm/40 hover:text-warm focus-ring"
            >
              Continue
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
