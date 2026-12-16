import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import { ArrowRight, CheckCircle2, Copy, TriangleAlert } from 'lucide-react'
import { Area, AreaChart, ResponsiveContainer } from 'recharts'
import { OrbisWordmark } from '../components/Brand'
import { exceptions, invoices, reconResults, transactions } from '../data/mock/dataset'
import { weeklyActivity } from '../data/mock/analytics'
import { cn, date, integer, money, pct, signedMoney } from '../lib/format'
import { useMediaQuery, useReducedMotion } from '../lib/hooks'
import { computeOverview } from '../services/repository'
import { MagneticCursor } from '@/components/ui/magnetic-cursor'
import { ParticleAnimation } from '@/components/ui/particle-animation'
import { OrbitalFallback } from './scene/OrbitalFallback'
import { useBootStore } from '../state/boot'
import { useLandingStore, type ActiveCaseKey } from './scrollStore'

gsap.registerPlugin(ScrollTrigger)

const OrbitalCanvas = lazy(() => import('./scene/OrbitalCanvas'))

const NAV_ITEMS = [
  { id: 'scene-01', label: 'CORE', sceneRange: [0, 1] },
  { id: 'scene-04', label: 'INTELLIGENCE', sceneRange: [2, 3] },
  { id: 'scene-05', label: 'WORKSPACE', sceneRange: [4, 4] },
  { id: 'scene-06', label: 'INSIGHTS', sceneRange: [5, 5] },
] as const

export default function Landing() {
  const navigate = useNavigate()
  const rootRef = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const coarsePointer = useMediaQuery('(pointer: coarse)')
  const isDesktop = useMediaQuery('(min-width: 768px)')
  const [activeScene, setActiveScene] = useState(0)
  const [activeCase, setActiveCase] = useState<ActiveCaseKey>('matched')
  const [veilVisible, setVeilVisible] = useState(false)
  const coinGateway = useLandingStore((s) => s.coinGateway)
  const bootPhase = useBootStore((s) => s.phase)
  const heroRevealed = bootPhase !== 'loading'

  const overview = useMemo(() => computeOverview(), [])
  const miniSeries = useMemo(() => weeklyActivity(reconResults, exceptions, 14), [])

  const sampleStreams = useMemo(() => {
    return reconResults
      .filter((r) => r.status === 'matched' && r.invoice && r.transaction)
      .slice(0, 4)
      .map((r) => ({ inv: r.invoice!, tx: r.transaction! }))
  }, [])

  const caseRecords = useMemo(() => {
    const find = (s: ActiveCaseKey) => reconResults.find((r) => r.status === s)
    return {
      matched: find('matched'),
      missing_payment: find('missing_payment'),
      duplicate: find('duplicate'),
      amount_mismatch: find('amount_mismatch'),
    }
  }, [])

  // Smooth scroll + ScrollTrigger progress sync (zero text parallax/distortion)
  useEffect(() => {
    useBootStore.getState().mark({ routeReady: true })
    useLandingStore.setState({ entering: false, progress: 0, scene: 0, coinGateway: 0, activeCase: 'matched' })

    let lenis: Lenis | null = null
    let rafFn: ((time: number) => void) | null = null

    if (!reduced && !coarsePointer) {
      lenis = new Lenis({ lerp: 0.085, smoothWheel: true })
      lenis.on('scroll', ScrollTrigger.update)
      rafFn = (time: number) => lenis?.raf(time * 1000)
      gsap.ticker.add(rafFn)
      gsap.ticker.lagSmoothing(0)
    }

    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: rootRef.current,
        start: 'top top',
        end: 'bottom bottom',
        scrub: true,
        onUpdate: (self) => {
          const p = self.progress
          const idx = Math.min(5, Math.floor(p * 5.99))
          const gwIn = Math.max(0, Math.min(1, (p - 0.44) / 0.08))
          const gwOut = Math.max(0, Math.min(1, (p - 0.54) / 0.06))
          useLandingStore.setState({ progress: p, scene: idx, coinGateway: gwIn * (1 - gwOut) })
          setActiveScene((prev) => (prev === idx ? prev : idx))
        },
      })
    }, rootRef)

    useBootStore.getState().mark({ interactionsReady: true })

    return () => {
      ctx.revert()
      if (rafFn) gsap.ticker.remove(rafFn)
      lenis?.destroy()
    }
  }, [reduced, coarsePointer])

  const selectCase = (k: ActiveCaseKey) => {
    setActiveCase(k)
    useLandingStore.setState({ activeCase: k })
  }

  const enterWorkspace = (path = '/app') => {
    useLandingStore.setState({ entering: true })
    sessionStorage.setItem('orbis.enter', '1')
    setVeilVisible(true)
    window.setTimeout(() => navigate(path), reduced ? 80 : 520)
  }

  const currentCase = caseRecords[activeCase]
  const currentInv = currentCase?.invoice
  const currentTx = currentCase?.transaction

  return (
    <MagneticCursor
      magneticFactor={0.14}
      lerpAmount={0.14}
      hoverPadding={8}
      cursorSize={20}
      cursorColor="#edeae2"
      blendMode="exclusion"
      speedMultiplier={0.01}
      maxScaleX={0.3}
      maxScaleY={0.15}
      contrastBoost={1.2}
    >
      <div ref={rootRef} className="relative min-h-[100svh] overflow-x-clip bg-[#050505] text-warm selection:bg-warm selection:text-obsidian">
        {/* Ultra-faint stationary vertical architectural hairlines (desktop) */}
        <div className="pointer-events-none fixed inset-0 z-0 hidden md:block" aria-hidden>
          <div className="mx-auto grid h-full max-w-[1440px] grid-cols-6">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="border-r border-white/[0.035] first:border-l" />
            ))}
          </div>
        </div>

        {/* Full-Width 3D Studio Environment (Desktop & Tablet — single active WebGL2 context) */}
        {isDesktop && (
          <div className="pointer-events-none fixed inset-0 z-10">
            <Suspense fallback={<OrbitalFallback />}>
              <OrbitalCanvas mode="desktop" />
            </Suspense>
          </div>
        )}

        {/* Scroll-triggered circular gold coin gateway rim transition */}
        {coinGateway > 0.08 && (
          <div
            aria-hidden
            className="pointer-events-none fixed inset-0 z-20 hidden items-center justify-end pr-[10%] md:flex"
            style={{ opacity: Math.min(1, coinGateway * 1.15) }}
          >
            <div
              className="rounded-full border border-[#d8a83c]/40 transition-transform duration-150"
              style={{
                width: `${260 + coinGateway * 520}px`,
                height: `${260 + coinGateway * 520}px`,
              }}
            />
          </div>
        )}

        {/* Stationary Minimal Editorial Header */}
        <header className="fixed inset-x-0 top-0 z-40 flex h-16 items-center justify-between bg-[#050505]/70 px-5 backdrop-blur-md sm:px-8 lg:px-14">
          <a href="#scene-01" data-magnetic className="rounded focus-ring" aria-label="ORBIS home">
            <OrbisWordmark tone="light" />
          </a>

          <nav className="hidden items-center gap-6 md:flex" aria-label="Experience sections">
            {NAV_ITEMS.map((item) => {
              const active = activeScene >= item.sceneRange[0] && activeScene <= item.sceneRange[1]
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  data-magnetic
                  className={cn(
                    'relative whitespace-nowrap py-1.5 font-mono text-[11.5px] font-medium uppercase tracking-[0.14em] transition-colors focus-ring',
                    active ? 'text-warm' : 'text-silver/70 hover:text-warm',
                  )}
                >
                  {item.label}
                  {active && <span className="absolute inset-x-0 -bottom-1 h-px bg-warm/75" />}
                </a>
              )
            })}
          </nav>

          <button
            type="button"
            data-magnetic
            onClick={() => enterWorkspace('/app')}
            className="inline-flex h-9 items-center gap-2.5 whitespace-nowrap rounded-full border border-warm/25 bg-[#050505]/80 px-4 text-[12px] font-medium text-warm transition-colors hover:border-warm hover:bg-warm hover:text-obsidian focus-ring"
          >
            <span>Enter Workspace</span>
            <ArrowRight size={13} aria-hidden />
          </button>
        </header>

        <main className="relative z-20">
          {/* ── 01 · HERO (100svh, Strict Left Typography / Mobile Text-First) ── */}
          <section
            id="scene-01"
            className="relative flex min-h-[100svh] flex-col justify-center px-5 pb-12 pt-24 sm:px-8 lg:px-14"
          >
            <div className="mx-auto w-full max-w-[1360px]">
              <div
                className="rounded-[12px] transition-[opacity,transform] duration-[850ms] ease-[cubic-bezier(0.16,1,0.3,1)] md:max-w-[46%] md:bg-[radial-gradient(ellipse_at_left_center,rgba(5,5,5,0.84)_0%,rgba(5,5,5,0.52)_60%,transparent_100%)] md:py-4 md:pr-6"
                style={{
                  opacity: heroRevealed ? 1 : 0,
                  transform: heroRevealed || reduced ? 'translate3d(0,0,0)' : 'translate3d(0,14px,0)',
                }}
              >
                <div className="mb-6 flex items-center gap-4">
                  <p className="eyebrow text-silver">Autonomous Financial Operations</p>
                  <span className="h-px w-16 bg-warm/20" aria-hidden />
                </div>

                <h1 className="font-serif text-[clamp(3.35rem,6.9vw,6.8rem)] font-normal uppercase leading-[0.94] tracking-[-0.025em] text-warm">
                  FINANCE,
                  <br />
                  <span className="italic">IN HARMONY.</span>
                </h1>

                <p className="mt-6 max-w-[390px] text-[15.5px] leading-relaxed text-silver sm:text-[16.5px]">
                  An autonomous system bringing every invoice and payment into alignment.
                </p>

                <div className="mt-10 flex flex-wrap items-center gap-6">
                  <button
                    type="button"
                    data-magnetic
                    onClick={() => enterWorkspace('/app')}
                    className="group inline-flex h-12 items-center gap-4 whitespace-nowrap rounded-full border border-warm/25 bg-warm/[0.03] pl-6 pr-2 text-[13px] font-medium text-warm transition-colors hover:border-warm hover:bg-warm hover:text-obsidian focus-ring"
                  >
                    <span>Enter ORBIS</span>
                    <span className="grid size-8 place-items-center rounded-full bg-warm/12 transition-colors group-hover:bg-obsidian/15" aria-hidden>
                      <ArrowRight size={14} />
                    </span>
                  </button>

                  <a
                    href="#scene-02"
                    data-magnetic
                    className="inline-flex items-center gap-3 whitespace-nowrap text-[13px] font-medium text-silver transition-colors hover:text-warm focus-ring"
                  >
                    <span>Explore the system</span>
                    <span className="h-px w-12 bg-warm/25" aria-hidden />
                  </a>
                </div>
              </div>

              {/* Dedicated Mobile 3D Showcase strictly BELOW text (zero overlap, single context) */}
              {!isDesktop && (
                <div className="mt-8 h-[340px] w-full overflow-hidden rounded-[8px] border border-warm/10">
                  <Suspense fallback={<OrbitalFallback />}>
                    <OrbitalCanvas mode="mobile" />
                  </Suspense>
                </div>
              )}
            </div>
          </section>

          {/* ── 02 · FRAGMENTED FINANCIAL RECORDS ─────────────────────── */}
          <section id="scene-02" className="relative flex min-h-[100svh] flex-col justify-center px-5 py-24 sm:px-8 lg:px-14">
            <div className="mx-auto w-full max-w-[1360px]">
              <div
                className="rounded-[12px] transition-[opacity,transform] duration-[850ms] ease-[cubic-bezier(0.16,1,0.3,1)] md:max-w-[46%] md:bg-[radial-gradient(ellipse_at_left_center,rgba(5,5,5,0.84)_0%,rgba(5,5,5,0.52)_60%,transparent_100%)] md:py-4 md:pr-6"
                style={{
                  opacity: heroRevealed ? 1 : 0,
                  transform: heroRevealed || reduced ? 'translate3d(0,0,0)' : 'translate3d(0,14px,0)',
                }}
              >
                <p className="eyebrow mb-4 text-ice">02 / Fragmented Financial Records</p>
                <h2 className="font-serif text-[clamp(2.5rem,5.2vw,4.9rem)] font-normal uppercase leading-[0.96] tracking-[-0.02em] text-warm">
                  FINANCIAL OPERATIONS.
                  <br />
                  <span className="italic text-silver">WITHOUT THE FRICTION.</span>
                </h2>

                <blockquote className="hang-quote mt-8 max-w-[460px] font-serif text-[21px] italic leading-snug text-silver sm:text-[23px]">
                  “Every disconnected invoice and bank line carries a silent cost until the ledger closes.”
                </blockquote>

                <div className="mt-12 space-y-6 border-t border-warm/12 pt-6">
                  <div>
                    <span className="font-mono text-[11.5px] font-medium uppercase tracking-[0.12em] text-silver">Review · Unmatched wire</span>
                    <p className="tnum mt-1 font-mono text-[20px] font-medium text-warm">{money(250000)} · WIRE IN REF 77810</p>
                  </div>
                  <div>
                    <span className="font-mono text-[11.5px] font-medium uppercase tracking-[0.12em] text-ice">Held · Duplicate invoice</span>
                    <p className="tnum mt-1 font-mono text-[20px] font-medium text-warm">INV-26-04192-R · Northwind Logistics</p>
                  </div>
                  <div>
                    <span className="font-mono text-[11.5px] font-medium uppercase tracking-[0.12em] text-[#d8a83c]">Urgent · Silent variance</span>
                    <p className="tnum mt-1 font-mono text-[20px] font-medium text-warm">−₹350.00 · Intermediary wire fee</p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ── 03 · INTELLIGENT RECONCILIATION ───────────────────────── */}
          <section id="scene-03" className="relative flex min-h-[100svh] flex-col justify-center px-5 py-24 sm:px-8 lg:px-14">
            <div className="mx-auto w-full max-w-[1360px]">
              <div
                className="rounded-[12px] transition-[opacity,transform] duration-[850ms] ease-[cubic-bezier(0.16,1,0.3,1)] md:max-w-[46%] md:bg-[radial-gradient(ellipse_at_left_center,rgba(5,5,5,0.84)_0%,rgba(5,5,5,0.52)_60%,transparent_100%)] md:py-4 md:pr-6"
                style={{
                  opacity: heroRevealed ? 1 : 0,
                  transform: heroRevealed || reduced ? 'translate3d(0,0,0)' : 'translate3d(0,14px,0)',
                }}
              >
                <p className="eyebrow mb-3 text-ice">03 / Intelligent Reconciliation</p>
                <h2 className="font-serif text-[clamp(2.3rem,4.8vw,4.4rem)] font-normal uppercase leading-[0.96] tracking-[-0.02em] text-warm">
                  Two ledgers.
                  <br />
                  <span className="italic text-ice">One aligned truth.</span>
                </h2>
                <p className="mt-4 font-mono text-[11.5px] uppercase tracking-[0.14em] text-silver">
                  {integer(invoices.length)} invoices ↔ {integer(transactions.length)} bank lines
                </p>

                <div className="mt-10 divide-y divide-warm/12 border-y border-warm/12">
                  {sampleStreams.map(({ inv, tx }) => (
                    <div key={inv.id} className="flex items-center justify-between gap-4 py-3.5">
                      <div className="min-w-0">
                        <p className="font-mono text-[12.5px] font-medium text-warm">{inv.number}</p>
                        <p className="truncate text-[12.5px] text-silver">{inv.vendor}</p>
                      </div>
                      <div className="text-right">
                        <p className="tnum font-mono text-[13px] font-medium text-warm">{money(inv.amount)}</p>
                        <p className="font-mono text-[11px] text-ice">{tx.reference}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* ── 04 · FINANCIAL INTELLIGENCE ───────────────────────────── */}
          <section id="scene-04" className="relative flex min-h-[100svh] flex-col justify-center px-5 py-24 sm:px-8 lg:px-14">
            <div className="mx-auto w-full max-w-[1360px]">
              <div
                className="rounded-[12px] transition-[opacity,transform] duration-[850ms] ease-[cubic-bezier(0.16,1,0.3,1)] md:max-w-[46%] md:bg-[radial-gradient(ellipse_at_left_center,rgba(5,5,5,0.84)_0%,rgba(5,5,5,0.52)_60%,transparent_100%)] md:py-4 md:pr-6"
                style={{
                  opacity: heroRevealed ? 1 : 0,
                  transform: heroRevealed || reduced ? 'translate3d(0,0,0)' : 'translate3d(0,14px,0)',
                }}
              >
                <p className="eyebrow mb-3 text-ice">04 / Financial Intelligence</p>
                <h2 className="font-serif text-[clamp(2.3rem,4.6vw,4.2rem)] font-normal uppercase leading-[0.96] tracking-[-0.02em] text-warm">
                  Every anomaly,
                  <span className="italic text-ice"> isolated.</span>
                </h2>

                <div className="mt-8 flex flex-wrap gap-2" role="tablist" aria-label="Reconciliation scenarios">
                  {(
                    [
                      ['matched', '01 Matched'],
                      ['missing_payment', '02 Missing'],
                      ['duplicate', '03 Duplicate'],
                      ['amount_mismatch', '04 Mismatch'],
                    ] as const
                  ).map(([key, label]) => {
                    const active = activeCase === key
                    return (
                      <button
                        key={key}
                        role="tab"
                        aria-selected={active}
                        data-magnetic
                        onClick={() => selectCase(key)}
                        className={
                          active
                            ? 'whitespace-nowrap rounded-full border border-warm bg-warm px-4 py-2 font-mono text-[11.5px] font-medium uppercase tracking-[0.08em] text-obsidian transition-colors focus-ring'
                            : 'whitespace-nowrap rounded-full border border-warm/20 bg-charcoal/80 px-4 py-2 font-mono text-[11.5px] font-medium uppercase tracking-[0.08em] text-silver transition-colors hover:border-warm/50 hover:text-warm focus-ring'
                        }
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>

                <div className="mt-6 grid grid-cols-1 gap-px overflow-hidden rounded-[8px] border border-warm/15 bg-warm/15 sm:grid-cols-2">
                  <div className="bg-charcoal/95 p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="eyebrow text-silver">Invoice</span>
                      <span className="font-mono text-[11.5px] text-ice">{currentInv?.number ?? 'None'}</span>
                    </div>
                    {currentInv ? (
                      <div className="mt-4 space-y-2">
                        <p className="tnum text-[26px] font-medium tracking-[-0.03em] text-warm">{money(currentInv.amount)}</p>
                        <p className="text-[13.5px] text-silver">{currentInv.vendor}</p>
                        <p className="font-mono text-[11px] text-silver/80">Due {date(currentInv.dueDate)}</p>
                      </div>
                    ) : (
                      <p className="mt-4 text-[13.5px] text-silver">No invoice on file.</p>
                    )}
                  </div>

                  <div className="bg-charcoal/95 p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="eyebrow text-silver">Bank line</span>
                      <span className="font-mono text-[11.5px] text-ice">{currentTx?.reference ?? 'Unsettled'}</span>
                    </div>
                    {currentTx ? (
                      <div className="mt-4 space-y-2">
                        <p className="tnum text-[26px] font-medium tracking-[-0.03em] text-warm">{money(currentTx.amount)}</p>
                        <p className="truncate font-mono text-[11.5px] text-silver">{currentTx.description}</p>
                        {activeCase === 'matched' ? (
                          <p className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-ice">
                            <CheckCircle2 size={13} aria-hidden /> EXACT MATCH · ₹0.00
                          </p>
                        ) : (
                          <p className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-[#e0b248]">
                            <TriangleAlert size={13} aria-hidden /> REVIEW · {signedMoney(currentCase?.amountDelta ?? 0)}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="mt-4 space-y-2">
                        <p className="text-[15.5px] font-medium text-warm">
                          {activeCase === 'duplicate' ? 'HELD · Duplicate' : 'URGENT · Missing payment'}
                        </p>
                        <p className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-silver/85">
                          {activeCase === 'duplicate' ? <Copy size={13} /> : <TriangleAlert size={13} />}
                          {activeCase === 'duplicate' ? 'Blocked before disbursement.' : 'No matching bank debit.'}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ── 05 · FINANCIAL CLARITY ────────────────────────────────── */}
          <section id="scene-05" className="relative z-30 flex min-h-[100svh] flex-col justify-center bg-[#050505]/92 px-5 py-24 backdrop-blur-sm sm:px-8 lg:px-14">
            <div className="mx-auto w-full max-w-[1180px]">
              <div className="mb-10 flex flex-col justify-between gap-4 md:flex-row md:items-end">
                <div>
                  <p className="eyebrow mb-3 text-ice">05 / Financial Clarity</p>
                  <h2 className="font-serif text-[clamp(2.3rem,4.8vw,4.3rem)] font-normal uppercase leading-[0.95] text-warm">
                    Calm precision
                    <span className="italic text-ice"> at close.</span>
                  </h2>
                </div>
                <span className="font-mono text-[11.5px] uppercase tracking-[0.14em] text-silver">
                  Sample close preview · Local mock ledger
                </span>
              </div>

              <div className="overflow-hidden rounded-[12px] border border-warm/20 bg-paper text-ink shadow-[0_32px_90px_-20px_rgba(0,0,0,0.85)]">
                <div className="grid grid-cols-2 divide-x divide-y divide-line border-b border-line sm:grid-cols-4 sm:divide-y-0">
                  {[
                    ['Invoices processed', integer(overview.totalInvoices)],
                    ['Match rate', pct(overview.matchRate)],
                    ['Open balance', money(overview.outstanding)],
                    ['Discrepancy delta', money(overview.discrepancyAmount)],
                  ].map(([label, val]) => (
                    <div key={label} className="p-5 sm:p-6">
                      <span className="eyebrow text-ink-3">{label}</span>
                      <p className="tnum mt-2 text-[22px] font-semibold tracking-[-0.03em] text-ink sm:text-[26px]">{val}</p>
                    </div>
                  ))}
                </div>
                <div className="p-5 sm:p-7">
                  <div className="mb-4 flex items-center justify-between">
                    <span className="eyebrow text-ink-3">14-week settled throughput</span>
                    <span className="font-mono text-[11.5px] text-accent">Aligned</span>
                  </div>
                  <div className="h-[150px] w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={miniSeries} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="landing-grad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#4d4fd6" stopOpacity={0.25} />
                            <stop offset="100%" stopColor="#4d4fd6" stopOpacity={0.0} />
                          </linearGradient>
                        </defs>
                        <Area type="monotone" dataKey="matched" stroke="#4d4fd6" strokeWidth={2} fill="url(#landing-grad)" isAnimationActive={false} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ── 06 · ENTER ORBIS ──────────────────────────────────────── */}
          <section id="scene-06" className="relative z-30 bg-[#050505]/92">
            <ParticleAnimation
              revealLines={['FINANCE,', 'IN HARMONY.']}
              revealWord="ORBIS"
              hint="Sweep cursor across canvas · Underneath it all"
              className="flex min-h-[90svh] flex-col items-center justify-center px-5 py-24 text-center sm:px-8"
            >
              <p className="eyebrow mb-4 text-ice">06 / Enter ORBIS</p>
              <h2 className="font-serif max-w-[820px] text-[clamp(2.8rem,7.2vw,6.4rem)] font-normal uppercase leading-[0.94] text-warm">
                STEP INTO
                <br />
                <span className="italic text-ice">THE LEDGER.</span>
              </h2>
              <p className="mt-5 max-w-[440px] text-[15.5px] text-silver">
                Explore the full interactive workspace — reconciliation, exceptions, invoices, and exports running locally on sample data.
              </p>
              <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
                <button
                  type="button"
                  data-magnetic
                  onClick={() => enterWorkspace('/app')}
                  className="inline-flex h-12 items-center gap-3 whitespace-nowrap rounded-full border border-warm bg-warm px-7 text-[13.5px] font-medium text-obsidian transition-colors hover:bg-white focus-ring"
                >
                  <span>Enter ORBIS Workspace</span>
                  <ArrowRight size={15} aria-hidden />
                </button>
                <button
                  type="button"
                  data-magnetic
                  onClick={() => enterWorkspace('/app/reconciliation')}
                  className="inline-flex h-12 items-center gap-2 whitespace-nowrap rounded-full border border-warm/25 px-6 text-[13px] font-medium text-warm transition-colors hover:border-warm/60 focus-ring"
                >
                  Reconciliation
                </button>
                <button
                  type="button"
                  data-magnetic
                  onClick={() => enterWorkspace('/app/exceptions')}
                  className="inline-flex h-12 items-center gap-2 whitespace-nowrap rounded-full border border-warm/25 px-6 text-[13px] font-medium text-warm transition-colors hover:border-warm/60 focus-ring"
                >
                  Exceptions
                </button>
              </div>
            </ParticleAnimation>
          </section>
        </main>

        {/* Warm-paper aperture transition veil */}
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-[100] bg-paper transition-opacity duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{ opacity: veilVisible ? 1 : 0 }}
        />
      </div>
    </MagneticCursor>
  )
}
