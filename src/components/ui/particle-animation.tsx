import { type ReactNode, useEffect, useRef } from 'react'
import { gsap } from 'gsap'
import { cn } from '@/lib/format'

interface MouseState {
  x: number
  y: number
  smoothX: number
  smoothY: number
  diff: number
  inside: boolean
  leadRadius: number
}

export interface ParticleAnimationProps {
  revealLines?: [string, string]
  revealWord?: string
  hint?: string
  className?: string
  children?: ReactNode
}

class Particle {
  size: number
  x: number
  y: number
  tl: gsap.core.Timeline

  constructor(x: number, y: number, size: number, particles: Particle[]) {
    this.size = size
    this.x = x
    this.y = y

    this.tl = gsap.timeline()
    this.tl.to(this, {
      size: this.size * 1.65,
      ease: 'power1.inOut',
      duration: 1.4,
    })
    this.tl.to(
      this,
      {
        size: 0,
        ease: 'power4.in',
        duration: 2.6,
      },
      1.6,
    )
    this.tl.call(() => this.kill(particles))
  }

  kill(particles: Particle[]) {
    const index = particles.indexOf(this)
    if (index > -1) {
      particles.splice(index, 1)
    }
    this.tl.kill()
  }
}

export function ParticleAnimation({
  revealLines = ['FINANCE,', 'IN HARMONY.'],
  revealWord = 'ORBIS',
  hint = 'Move cursor to reveal underneath',
  className,
  children,
}: ParticleAnimationProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const cursorRef = useRef<HTMLDivElement>(null)

  const mouseRef = useRef<MouseState>({
    x: -200,
    y: -200,
    smoothX: -200,
    smoothY: -200,
    diff: 0,
    inside: false,
    leadRadius: 0,
  })

  const particlesRef = useRef<Particle[]>([])

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // Tiny 0.25x offscreen metaball mask + pre-baked warm ivory background canvas
    const maskCanvas = document.createElement('canvas')
    const maskCtx = maskCanvas.getContext('2d')
    const bgCanvas = document.createElement('canvas')
    const bgCtx = bgCanvas.getContext('2d')
    if (!maskCtx || !bgCanvas || !bgCtx) return

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const mouse = mouseRef.current
    const particles = particlesRef.current

    let width = 1
    let height = 1
    let maskScale = 0.25
    let isVisible = false
    let hasBaked = false
    let rafId: number | undefined
    let frameCount = 0
    const startTime = performance.now()

    const bakeBackground = () => {
      bgCanvas.width = width
      bgCanvas.height = height
      bgCtx.clearRect(0, 0, width, height)

      // Warm archival ivory paper + subtle diagonal certificate stripes
      bgCtx.fillStyle = '#f8f6f1'
      bgCtx.fillRect(0, 0, width, height)

      const grad = bgCtx.createRadialGradient(width * 0.5, 0, 20, width * 0.5, 0, Math.max(width, height) * 0.8)
      grad.addColorStop(0, 'rgba(255,255,255,0.72)')
      grad.addColorStop(0.55, 'rgba(248,246,241,0.25)')
      grad.addColorStop(1, 'rgba(248,246,241,0)')
      bgCtx.fillStyle = grad
      bgCtx.fillRect(0, 0, width, height)

      bgCtx.strokeStyle = 'rgba(26, 29, 46, 0.082)'
      bgCtx.lineWidth = 1
      const step = 14
      bgCtx.beginPath()
      for (let d = -height; d < width + height; d += step) {
        bgCtx.moveTo(d, 0)
        bgCtx.lineTo(d + height, height)
      }
      bgCtx.stroke()

      // Top & bottom editorial metadata
      const padX = width >= 1024 ? 56 : width >= 640 ? 32 : 20
      bgCtx.font = '500 11.5px "Geist Mono Variable", ui-monospace, monospace'
      bgCtx.fillStyle = '#575a6b'
      bgCtx.textAlign = 'left'
      bgCtx.fillText(revealLines[0].toUpperCase(), padX, 58)
      const w0 = bgCtx.measureText(revealLines[0].toUpperCase()).width
      bgCtx.fillStyle = '#4d4fd6'
      bgCtx.fillText(revealLines[1].toUpperCase(), padX + w0 + 14, 58)

      if (width >= 640) {
        bgCtx.fillStyle = '#575a6b'
        bgCtx.textAlign = 'right'
        bgCtx.fillText(hint.toUpperCase(), width - padX, 58)
      }

      bgCtx.strokeStyle = 'rgba(22, 24, 34, 0.15)'
      bgCtx.beginPath()
      bgCtx.moveTo(padX, height - 64)
      bgCtx.lineTo(width - padX, height - 64)
      bgCtx.stroke()

      bgCtx.fillStyle = '#575a6b'
      bgCtx.textAlign = 'left'
      bgCtx.fillText('AUTONOMOUS LEDGER · SAMPLE WORKSPACE', padX, height - 40)
      bgCtx.textAlign = 'right'
      bgCtx.fillText('ORBIS · MMXXVI', width - padX, height - 40)
    }

    const onResize = () => {
      const rect = container.getBoundingClientRect()
      width = Math.max(1, Math.round(rect.width || window.innerWidth))
      height = Math.max(1, Math.round(rect.height || window.innerHeight))

      canvas.width = width
      canvas.height = height
      maskScale = width > 1200 ? 0.25 : 0.3
      maskCanvas.width = Math.max(1, Math.round(width * maskScale))
      maskCanvas.height = Math.max(1, Math.round(height * maskScale))

      if (isVisible) {
        bakeBackground()
        hasBaked = true
      } else {
        hasBaked = false
      }
    }

    const stopLoop = () => {
      if (rafId !== undefined) {
        cancelAnimationFrame(rafId)
        rafId = undefined
      }
      ctx.clearRect(0, 0, width, height)
    }

    const drawRevealFrame = (now: number) => {
      frameCount += 1
      mouse.smoothX += (mouse.x - mouse.smoothX) * 0.16
      mouse.smoothY += (mouse.y - mouse.smoothY) * 0.16
      mouse.diff = Math.hypot(mouse.x - mouse.smoothX, mouse.y - mouse.smoothY)

      const targetLead = mouse.inside ? 58 : 0
      mouse.leadRadius += (targetLead - mouse.leadRadius) * (prefersReducedMotion ? 1 : 0.2)

      if (!prefersReducedMotion && mouse.inside && mouse.diff > 0.35 && frameCount % 2 === 0) {
        if (particles.length >= 38) {
          particles[0].kill(particles)
        }
        const size = Math.min(76, Math.max(26, mouse.diff * 1.15))
        particles.push(new Particle(mouse.smoothX, mouse.smoothY, size, particles))
      }

      if (cursorRef.current) {
        cursorRef.current.style.setProperty('--x', `${mouse.smoothX}px`)
        cursorRef.current.style.setProperty('--y', `${mouse.smoothY}px`)
      }

      if (isVisible && !hasBaked) {
        bakeBackground()
        hasBaked = true
      }

      // 1. Render gooey metaballs on tiny 0.25x offscreen canvas (~316 KB)
      maskCtx.clearRect(0, 0, maskCanvas.width, maskCanvas.height)
      maskCtx.save()
      maskCtx.filter = prefersReducedMotion ? 'none' : 'blur(7px) contrast(18)'
      maskCtx.fillStyle = '#ffffff'

      if (mouse.leadRadius > 0.5) {
        maskCtx.beginPath()
        maskCtx.arc(mouse.smoothX * maskScale, mouse.smoothY * maskScale, mouse.leadRadius * maskScale, 0, Math.PI * 2)
        maskCtx.fill()
      }

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]
        if (p.size <= 0.5) continue
        maskCtx.beginPath()
        maskCtx.arc(p.x * maskScale, p.y * maskScale, p.size * maskScale, 0, Math.PI * 2)
        maskCtx.fill()
      }
      maskCtx.restore()

      // 2. Composite pre-baked archival ivory surface + animated Instrument Serif word inside mask
      ctx.clearRect(0, 0, width, height)
      ctx.save()
      ctx.drawImage(maskCanvas, 0, 0, width, height)
      ctx.globalCompositeOperation = 'source-in'
      ctx.drawImage(bgCanvas, 0, 0)

      const fontSize = Math.min(208, Math.max(72, width * 0.145))
      const maxScale = Math.min(2.4, Math.max(1.25, height / (fontSize * 1.25)))
      ctx.font = `400 ${fontSize}px "Instrument Serif", Georgia, serif`
      ctx.fillStyle = '#161822'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      const chars = Array.from(revealWord.toUpperCase())
      const spacing = fontSize * 0.72
      const startX = width * 0.5 - ((chars.length - 1) * spacing) / 2
      const elapsed = (now - startTime) / 1000

      for (let i = 0; i < chars.length; i++) {
        const phase = ((elapsed + i * 0.45) % 5.2) / 5.2
        const wave = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2)
        const scaleY = prefersReducedMotion ? 1 : 0.28 + wave * (maxScale - 0.28)
        ctx.save()
        ctx.translate(startX + i * spacing, height * 0.5)
        ctx.scale(1, scaleY)
        ctx.fillText(chars[i], 0, 0)
        ctx.restore()
      }
      ctx.restore()

      if (!isVisible || (!mouse.inside && particles.length === 0 && mouse.leadRadius < 0.25)) {
        rafId = undefined
        if (!mouse.inside && particles.length === 0) {
          ctx.clearRect(0, 0, width, height)
        }
        return
      }

      rafId = requestAnimationFrame(drawRevealFrame)
    }

    const startLoop = () => {
      if (rafId === undefined && isVisible) {
        rafId = requestAnimationFrame(drawRevealFrame)
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!isVisible) return
      const rect = container.getBoundingClientRect()
      const localX = e.clientX - rect.left
      const localY = e.clientY - rect.top
      const inside = localX >= 0 && localX <= rect.width && localY >= 0 && localY <= rect.height

      if (!mouse.inside && inside) {
        mouse.smoothX = localX
        mouse.smoothY = localY
      }
      mouse.inside = inside
      if (inside) {
        mouse.x = localX
        mouse.y = localY
        startLoop()
      }
      if (cursorRef.current) {
        cursorRef.current.style.opacity = inside ? '1' : '0'
      }
    }

    const onPointerLeave = () => {
      mouse.inside = false
      if (cursorRef.current) {
        cursorRef.current.style.opacity = '0'
      }
    }

    const io = new IntersectionObserver(
      ([entry]) => {
        isVisible = !!entry?.isIntersecting
        if (isVisible && !hasBaked) {
          bakeBackground()
          hasBaked = true
        }
        if (!isVisible) {
          mouse.inside = false
          stopLoop()
        }
      },
      { threshold: 0.01 },
    )
    io.observe(container)

    const ro = new ResizeObserver(onResize)
    ro.observe(container)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    container.addEventListener('pointerleave', onPointerLeave)
    window.addEventListener('resize', onResize)

    onResize()

    return () => {
      io.disconnect()
      ro.disconnect()
      window.removeEventListener('pointermove', onPointerMove)
      container.removeEventListener('pointerleave', onPointerLeave)
      window.removeEventListener('resize', onResize)
      stopLoop()
      while (particles.length > 0) {
        particles[0].kill(particles)
      }
      maskCanvas.width = 0
      maskCanvas.height = 0
      bgCanvas.width = 0
      bgCanvas.height = 0
    }
  }, [revealLines, revealWord, hint])

  return (
    <div ref={containerRef} className={cn('orbis-particle-stage relative overflow-hidden', className)}>
      {/* Primary interactive foreground */}
      <div className="relative z-20 flex w-full flex-col items-center justify-center">{children}</div>

      {/* On-demand gooey-masked archival ivory reveal canvas */}
      <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 z-30 h-full w-full" />

      {/* Subtle local gooey pointer ring */}
      <div aria-hidden className="orbis-particle-cursor pointer-events-none" ref={cursorRef} />
    </div>
  )
}

export default ParticleAnimation
