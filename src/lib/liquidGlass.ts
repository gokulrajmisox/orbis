/**
 * Selective Apple-style liquid glass rim refraction for Chromium browsers,
 * with automatic frosted-blur fallback elsewhere.
 * Adapted from the liquid-glass module (mandatory sRGB filter color-interpolation).
 */

const SVG_NS = 'http://www.w3.org/2000/svg'
let uid = 0
let svgDefs: SVGDefsElement | null = null

const isRefractionSupported = (() => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  const isSafari = /Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua)
  const isFirefox = /Firefox/.test(ua)
  if (isSafari || isFirefox) return false
  if (typeof CSS === 'undefined' || !CSS.supports('backdrop-filter', 'url(#lg)')) return false
  try {
    const c = document.createElement('canvas')
    c.width = c.height = 4
    c.getContext('2d')?.getImageData(0, 0, 1, 1)
    return true
  } catch {
    return false
  }
})()

function ensureDefs() {
  if (svgDefs) return svgDefs
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('width', '0')
  svg.setAttribute('height', '0')
  svg.setAttribute('aria-hidden', 'true')
  svg.style.position = 'absolute'
  svg.style.pointerEvents = 'none'
  svgDefs = document.createElementNS(SVG_NS, 'defs')
  svg.appendChild(svgDefs)
  document.body.appendChild(svg)
  return svgDefs
}

function makeMap(w: number, h: number, radius: number, border: number, mapBlur: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!

  const gx = ctx.createLinearGradient(0, 0, w, 0)
  gx.addColorStop(0, 'rgb(0,0,0)')
  gx.addColorStop(1, 'rgb(255,0,0)')
  ctx.fillStyle = gx
  ctx.fillRect(0, 0, w, h)

  const gy = ctx.createLinearGradient(0, 0, 0, h)
  gy.addColorStop(0, 'rgb(0,0,0)')
  gy.addColorStop(1, 'rgb(0,0,255)')
  ctx.globalCompositeOperation = 'difference'
  ctx.fillStyle = gy
  ctx.fillRect(0, 0, w, h)

  ctx.globalCompositeOperation = 'source-over'
  const inset = border * Math.min(w, h)
  ctx.filter = `blur(${mapBlur}px)`
  ctx.fillStyle = 'rgba(128,128,128,0.94)'
  ctx.beginPath()
  ctx.roundRect(inset, inset, Math.max(2, w - inset * 2), Math.max(2, h - inset * 2), Math.max(radius - inset, 2))
  ctx.fill()
  ctx.filter = 'none'
  return canvas.toDataURL()
}

function buildFilter(id: string, scales: number[]) {
  const filter = document.createElementNS(SVG_NS, 'filter')
  filter.setAttribute('id', id)
  filter.setAttribute('x', '0')
  filter.setAttribute('y', '0')
  filter.setAttribute('width', '100%')
  filter.setAttribute('height', '100%')
  // Mandatory sRGB interpolation so neutral gray 128 does not shift
  filter.setAttribute('color-interpolation-filters', 'sRGB')

  const feImage = document.createElementNS(SVG_NS, 'feImage')
  feImage.setAttribute('x', '0')
  feImage.setAttribute('y', '0')
  feImage.setAttribute('result', 'map')
  feImage.setAttribute('preserveAspectRatio', 'none')
  filter.appendChild(feImage)

  const keep = [
    '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
    '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
    '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0',
  ]
  const channels: string[] = []
  for (let i = 0; i < 3; i++) {
    const disp = document.createElementNS(SVG_NS, 'feDisplacementMap')
    disp.setAttribute('in', 'SourceGraphic')
    disp.setAttribute('in2', 'map')
    disp.setAttribute('scale', String(scales[i]))
    disp.setAttribute('xChannelSelector', 'R')
    disp.setAttribute('yChannelSelector', 'B')
    disp.setAttribute('result', `d${i}`)
    filter.appendChild(disp)

    const cm = document.createElementNS(SVG_NS, 'feColorMatrix')
    cm.setAttribute('in', `d${i}`)
    cm.setAttribute('type', 'matrix')
    cm.setAttribute('values', keep[i])
    cm.setAttribute('result', `c${i}`)
    filter.appendChild(cm)
    channels.push(`c${i}`)
  }

  const blend1 = document.createElementNS(SVG_NS, 'feBlend')
  blend1.setAttribute('in', channels[0])
  blend1.setAttribute('in2', channels[1])
  blend1.setAttribute('mode', 'screen')
  blend1.setAttribute('result', 'c01')
  filter.appendChild(blend1)

  const blend2 = document.createElementNS(SVG_NS, 'feBlend')
  blend2.setAttribute('in', 'c01')
  blend2.setAttribute('in2', channels[2])
  blend2.setAttribute('mode', 'screen')
  filter.appendChild(blend2)

  ensureDefs().appendChild(filter)
  return { filter, feImage }
}

export interface LiquidGlassOptions {
  scale?: number
  chroma?: number
  border?: number
  mapBlur?: number
  blur?: number
  saturate?: number
}

export function attachLiquidGlass(el: HTMLElement, opts: LiquidGlassOptions = {}) {
  const o = { scale: -54, chroma: 3, border: 0.08, mapBlur: 10, blur: 10, saturate: 1.4, ...opts }

  if (!isRefractionSupported) {
    return { destroy: () => {} }
  }

  const w0 = el.offsetWidth
  const h0 = el.offsetHeight
  if (!w0 || !h0 || w0 > 720 || h0 > 720) {
    return { destroy: () => {} }
  }

  const id = `lg-orbis-${++uid}`
  const scales = [o.scale, o.scale + o.chroma, o.scale + 2 * o.chroma]
  const parts = buildFilter(id, scales)

  const refresh = () => {
    const w = el.offsetWidth
    const h = el.offsetHeight
    if (!w || !h || w > 720 || h > 720) return
    const rawRadius = getComputedStyle(el).borderTopLeftRadius || '12px'
    const radius = parseFloat(rawRadius) || 12
    parts.feImage.setAttribute('href', makeMap(w, h, radius, o.border, o.mapBlur))
    parts.feImage.setAttribute('width', String(w))
    parts.feImage.setAttribute('height', String(h))
  }

  refresh()
  el.style.backdropFilter = `url(#${id}) blur(${o.blur}px) saturate(${o.saturate})`

  let timer: number | undefined
  const ro = new ResizeObserver(() => {
    window.clearTimeout(timer)
    timer = window.setTimeout(refresh, 140)
  })
  ro.observe(el)

  return {
    destroy: () => {
      ro.disconnect()
      window.clearTimeout(timer)
      parts.filter.remove()
      el.style.backdropFilter = ''
    },
  }
}
