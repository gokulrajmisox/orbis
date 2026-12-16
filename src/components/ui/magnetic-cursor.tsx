import { useEffect, useRef, useState, type CSSProperties, type FC, type ReactNode } from 'react'
import gsap from 'gsap'
import { vec2 } from 'vecteur'

type Vec2 = ReturnType<typeof vec2>

export interface MagneticCursorProps {
  children: ReactNode
  magneticFactor?: number
  lerpAmount?: number
  hoverPadding?: number
  hoverAttribute?: string
  cursorSize?: number
  cursorColor?: string
  blendMode?: 'difference' | 'exclusion' | 'normal' | 'screen' | 'overlay'
  cursorClassName?: string
  shape?: 'circle' | 'square' | 'rounded-square'
  disableOnTouch?: boolean
  speedMultiplier?: number
  maxScaleX?: number
  maxScaleY?: number
  /**
   * Boosts background contrast before blending.
   * Higher values (1.5 - 2.0) fix visibility on low-contrast/dim backgrounds.
   * Default: 1.5 (150%)
   */
  contrastBoost?: number
}

interface CursorState {
  el: HTMLDivElement | null
  pos: {
    current: Vec2
    target: Vec2
    previous: Vec2
  }
  hover: { isHovered: boolean }
  isDetaching: boolean
}

export const MagneticCursor: FC<MagneticCursorProps> = ({
  children,
  lerpAmount = 0.1,
  magneticFactor = 0.2,
  hoverPadding = 12,
  hoverAttribute = 'data-magnetic',
  cursorSize = 24,
  cursorColor = 'white',
  blendMode = 'exclusion',
  cursorClassName = '',
  shape = 'circle',
  disableOnTouch = true,
  speedMultiplier = 0.02,
  maxScaleX = 1,
  maxScaleY = 0.3,
  contrastBoost: _contrastBoost = 1.5,
}) => {
  const cursorRef = useRef<HTMLDivElement>(null)
  const cursorStateRef = useRef<CursorState | null>(null)
  const [isTouchDevice, setIsTouchDevice] = useState(false)

  const configRef = useRef({
    magneticFactor,
    speedMultiplier,
    maxScaleX,
    maxScaleY,
    cursorSize,
    lerpAmount,
    hoverPadding,
  })

  useEffect(() => {
    configRef.current = {
      magneticFactor,
      speedMultiplier,
      maxScaleX,
      maxScaleY,
      cursorSize,
      lerpAmount,
      hoverPadding,
    }
  }, [magneticFactor, speedMultiplier, maxScaleX, maxScaleY, cursorSize, lerpAmount, hoverPadding])

  useEffect(() => {
    const check = () =>
      setIsTouchDevice(
        'ontouchstart' in window ||
          navigator.maxTouchPoints > 0 ||
          window.matchMedia('(pointer: coarse), (hover: none), (max-width: 767px)').matches,
      )
    check()
    const mql = window.matchMedia('(max-width: 767px)')
    mql.addEventListener('change', check)
    return () => mql.removeEventListener('change', check)
  }, [])

  useEffect(() => {
    if (disableOnTouch && isTouchDevice) return
    const cursorEl = cursorRef.current
    if (!cursorEl) return

    const prefersReducedMotion =
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.classList.contains('reduce-motion')

    if (prefersReducedMotion) {
      gsap.set(cursorEl, { opacity: 0 })
      return
    }

    gsap.set(cursorEl, { xPercent: -50, yPercent: -50, opacity: 0 })

    const detachDuration = 0.35

    if (!cursorStateRef.current) {
      cursorStateRef.current = {
        el: cursorEl,
        pos: {
          current: vec2(-100, -100),
          target: vec2(-100, -100),
          previous: vec2(-100, -100),
        },
        hover: { isHovered: false },
        isDetaching: false,
      }
    }

    const update = () => {
      const state = cursorStateRef.current
      if (!state || state.hover.isHovered) return

      const { speedMultiplier: sm, maxScaleX: mx, maxScaleY: my, lerpAmount: la } = configRef.current

      const remX = state.pos.target.x - state.pos.current.x
      const remY = state.pos.target.y - state.pos.current.y
      if (!state.isDetaching && Math.abs(remX) < 0.05 && Math.abs(remY) < 0.05) {
        return
      }

      state.pos.current.lerp(state.pos.target, la)
      const dx = state.pos.current.x - state.pos.previous.x
      const dy = state.pos.current.y - state.pos.previous.y
      state.pos.previous.copy(state.pos.current)

      if (state.isDetaching) {
        gsap.set(state.el, {
          x: state.pos.current.x,
          y: state.pos.current.y,
          scaleX: 1,
          scaleY: 1,
          rotate: 0,
          overwrite: 'auto',
        })
      } else {
        const speed = Math.hypot(dx, dy) * sm
        gsap.set(state.el, {
          x: state.pos.current.x,
          y: state.pos.current.y,
          rotate: Math.atan2(dy, dx) * (180 / Math.PI),
          scaleX: 1 + Math.min(speed, mx),
          scaleY: 1 - Math.min(speed, my),
          overwrite: 'auto',
        })
      }
    }

    const initializePosition = (event: PointerEvent) => {
      const state = cursorStateRef.current
      if (!state) return
      const x = event.clientX
      const y = event.clientY
      state.pos.current.x = x
      state.pos.current.y = y
      state.pos.target.x = x
      state.pos.target.y = y
      state.pos.previous.x = x
      state.pos.previous.y = y
      gsap.set(cursorEl, { x, y, opacity: 1 })
    }

    const onMouseMove = (event: PointerEvent) => {
      const state = cursorStateRef.current
      if (!state) return
      if (event.pointerType && event.pointerType !== 'mouse') {
        gsap.set(cursorEl, { opacity: 0 })
        return
      }

      state.pos.target.x = event.clientX
      state.pos.target.y = event.clientY

      const isInViewport =
        event.clientX >= 0 &&
        event.clientX <= window.innerWidth &&
        event.clientY >= 0 &&
        event.clientY <= window.innerHeight

      gsap.to(cursorEl, { opacity: isInViewport ? 1 : 0, duration: 0.2, overwrite: 'auto' })

      const target = event.target as HTMLElement | null
      if (!target) return
      const isTextContent = ['P', 'SPAN', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(target.tagName)

      if (isTextContent && !state.hover.isHovered && !state.isDetaching) {
        gsap.to(cursorEl, { scaleX: 0.5, scaleY: 1.5, duration: 0.3, overwrite: 'auto' })
      }
    }

    const handleMouseLeave = () => gsap.to(cursorEl, { opacity: 0, duration: 0.3 })
    const handleMouseEnter = () => gsap.to(cursorEl, { opacity: 1, duration: 0.3 })

    gsap.ticker.add(update)
    window.addEventListener('pointermove', onMouseMove)
    window.addEventListener('pointermove', initializePosition, { once: true })
    document.addEventListener('mouseleave', handleMouseLeave)
    document.addEventListener('mouseenter', handleMouseEnter)

    const cleanupFunctions: (() => void)[] = []

    const magneticElements = gsap.utils.toArray<HTMLElement>(`[${hoverAttribute}]`)
    magneticElements.forEach((el) => {
      const xTo = gsap.quickTo(el, 'x', { duration: 1, ease: 'elastic.out(1, 0.3)' })
      const yTo = gsap.quickTo(el, 'y', { duration: 1, ease: 'elastic.out(1, 0.3)' })

      const handlePointerEnter = () => {
        const state = cursorStateRef.current
        if (!state) return
        const { magneticFactor: mf, hoverPadding: hp } = configRef.current

        state.hover.isHovered = true
        state.isDetaching = false

        const bounds = el.getBoundingClientRect()
        const computedStyle = window.getComputedStyle(el)
        const magneticColor = el.getAttribute('data-magnetic-color') || cursorColor
        const dynamicPadding = hp * (1 + mf)
        const centerX = bounds.left + bounds.width / 2
        const centerY = bounds.top + bounds.height / 2

        gsap.killTweensOf(cursorEl)
        gsap.to(cursorEl, {
          x: centerX,
          y: centerY,
          width: bounds.width + dynamicPadding * 2,
          height: bounds.height + dynamicPadding * 2,
          borderRadius: computedStyle.borderRadius,
          backgroundColor: magneticColor,
          scaleX: 1,
          scaleY: 1,
          rotate: 0,
          duration: 0.3,
          ease: 'power3.out',
          overwrite: true,
        })
      }

      const handlePointerLeave = () => {
        const state = cursorStateRef.current
        if (!state) return
        const currentX = gsap.getProperty(cursorEl, 'x') as number
        const currentY = gsap.getProperty(cursorEl, 'y') as number

        state.pos.current.x = currentX
        state.pos.current.y = currentY
        state.pos.previous.x = currentX
        state.pos.previous.y = currentY

        state.hover.isHovered = false
        state.isDetaching = true

        const { cursorSize: cs } = configRef.current
        const shapeBorderRadius = shape === 'circle' ? '50%' : shape === 'square' ? '0' : '8px'

        gsap.killTweensOf(cursorEl)
        gsap.to(cursorEl, {
          width: cs,
          height: cs,
          borderRadius: shapeBorderRadius,
          backgroundColor: cursorColor,
          scaleX: 1,
          scaleY: 1,
          duration: detachDuration,
          ease: 'power3.out',
          overwrite: true,
          onComplete: () => {
            state.isDetaching = false
          },
        })
      }

      let rafId: number | null = null
      const handlePointerMove = (event: PointerEvent) => {
        if (rafId) return
        rafId = requestAnimationFrame(() => {
          const { clientX, clientY } = event
          const { height, width, left, top } = el.getBoundingClientRect()
          const { magneticFactor: mf } = configRef.current
          xTo((clientX - (left + width / 2)) * mf)
          yTo((clientY - (top + height / 2)) * mf)
          rafId = null
        })
      }

      const handlePointerOut = () => {
        xTo(0)
        yTo(0)
      }

      el.addEventListener('pointerenter', handlePointerEnter)
      el.addEventListener('pointerleave', handlePointerLeave)
      el.addEventListener('pointermove', handlePointerMove)
      el.addEventListener('pointerout', handlePointerOut)

      cleanupFunctions.push(() => {
        if (rafId) cancelAnimationFrame(rafId)
        el.removeEventListener('pointerenter', handlePointerEnter)
        el.removeEventListener('pointerleave', handlePointerLeave)
        el.removeEventListener('pointermove', handlePointerMove)
        el.removeEventListener('pointerout', handlePointerOut)
      })
    })

    return () => {
      gsap.ticker.remove(update)
      gsap.killTweensOf(cursorEl)
      window.removeEventListener('pointermove', onMouseMove)
      window.removeEventListener('pointermove', initializePosition)
      document.removeEventListener('mouseleave', handleMouseLeave)
      document.removeEventListener('mouseenter', handleMouseEnter)
      cleanupFunctions.forEach((cleanup) => cleanup())
    }
  }, [disableOnTouch, isTouchDevice, hoverPadding, hoverAttribute, cursorColor, shape])

  if (disableOnTouch && isTouchDevice) return <>{children}</>

  const styles: CSSProperties = {
    position: 'fixed',
    top: 0,
    left: 0,
    zIndex: 9999,
    pointerEvents: 'none',
    willChange: 'transform, width, height, border-radius',
    backgroundColor: cursorColor,
    mixBlendMode: blendMode as CSSProperties['mixBlendMode'],
    width: cursorSize,
    height: cursorSize,
    borderRadius: shape === 'circle' ? '50%' : shape === 'square' ? '0' : '8px',
  }

  return (
    <>
      <div ref={cursorRef} aria-hidden className={`magnetic-cursor ${cursorClassName}`} style={styles} />
      {children}
    </>
  )
}
