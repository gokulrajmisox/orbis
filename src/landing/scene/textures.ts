import * as THREE from 'three'

export interface LuxuryStudioTextures {
  platinumColor: THREE.CanvasTexture
  platinumBackColor: THREE.CanvasTexture
  platinumNormal: THREE.DataTexture
  platinumRoughness: THREE.CanvasTexture
  platinumMetalness: THREE.CanvasTexture

  goldCoinColor: THREE.CanvasTexture
  goldCoinNormal: THREE.DataTexture
  goldCoinRoughness: THREE.CanvasTexture
  goldCoinMetalness: THREE.CanvasTexture

  goldCoinReverseColor: THREE.CanvasTexture
  goldCoinReverseNormal: THREE.DataTexture
  goldCoinReverseRoughness: THREE.CanvasTexture
  goldCoinReverseMetalness: THREE.CanvasTexture

  goldReedingNormal: THREE.DataTexture

  invoiceColor: THREE.CanvasTexture
  invoiceNormal: THREE.DataTexture
  invoiceRoughness: THREE.CanvasTexture

  dispose: () => void
}

function makeSeededRand(initial: number) {
  let s = initial >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/**
 * Converts a grayscale height canvas into a tangent-space normal DataTexture
 * using a 3x3 Sobel filter. Fast (< 30ms for 1024x1024), zero external assets.
 */
function heightCanvasToNormalTexture(
  canvas: HTMLCanvasElement,
  strength = 2.6,
  repeat = false,
): THREE.DataTexture {
  const w = canvas.width
  const h = canvas.height
  const ctx = canvas.getContext('2d')!
  const src = ctx.getImageData(0, 0, w, h).data
  const dst = new Uint8Array(w * h * 4)

  const sample = (x: number, y: number) => {
    const cx = Math.max(0, Math.min(w - 1, x))
    const cy = Math.max(0, Math.min(h - 1, y))
    return src[(cy * w + cx) * 4] / 255
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1)
      const t = sample(x, y - 1)
      const tr = sample(x + 1, y - 1)
      const l = sample(x - 1, y)
      const r = sample(x + 1, y)
      const bl = sample(x - 1, y + 1)
      const b = sample(x, y + 1)
      const br = sample(x + 1, y + 1)

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength
      const dz = 1.0
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz)

      const idx = ((h - 1 - y) * w + x) * 4
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255)
      dst[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255)
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255)
      dst[idx + 3] = 255
    }
  }

  const tex = new THREE.DataTexture(dst, w, h, THREE.RGBAFormat)
  tex.colorSpace = THREE.NoColorSpace
  tex.flipY = false
  tex.anisotropy = 4
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
  }
  tex.needsUpdate = true

  // Free temporary height canvas backing store immediately
  canvas.width = 0
  canvas.height = 0

  return tex
}

function configureCanvasTexture(
  canvas: HTMLCanvasElement,
  colorSpace: THREE.ColorSpace = THREE.NoColorSpace,
  anisotropy = 4,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = colorSpace
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.anisotropy = anisotropy
  return tex
}

function drawGuillocheBorder(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  strokeStyle: string,
  lineWidth: number,
) {
  ctx.save()
  ctx.strokeStyle = strokeStyle
  ctx.lineWidth = lineWidth

  const m = w * 0.031
  const bw = w - m * 2
  const bh = h - m * 2

  ctx.strokeRect(m - w * 0.006, m - w * 0.006, bw + w * 0.012, bh + w * 0.012)
  ctx.strokeRect(m + w * 0.016, m + w * 0.016, bw - w * 0.032, bh - w * 0.032)

  for (let band = 0; band < 3; band++) {
    const phase = (band * Math.PI) / 3
    ctx.beginPath()
    const steps = 220
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const x = m + t * bw
      const yTop = m + h * 0.008 + Math.sin(t * Math.PI * 50 + phase) * (h * 0.007)
      if (i === 0) ctx.moveTo(x, yTop)
      else ctx.lineTo(x, yTop)
    }
    ctx.stroke()

    ctx.beginPath()
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const x = m + t * bw
      const yBot = h - m - h * 0.008 + Math.sin(t * Math.PI * 50 + phase) * (h * 0.007)
      if (i === 0) ctx.moveTo(x, yBot)
      else ctx.lineTo(x, yBot)
    }
    ctx.stroke()
  }
  ctx.restore()
}

let cachedTextures: LuxuryStudioTextures | null = null
let textureRefCount = 0
let disposeTimer: number | null = null

export function createLuxuryStudioTextures(): LuxuryStudioTextures {
  if (disposeTimer !== null) {
    window.clearTimeout(disposeTimer)
    disposeTimer = null
  }
  if (cachedTextures) {
    textureRefCount += 1
    return cachedTextures
  }

  const rand = makeSeededRand(90412)

  // ── 1. BRUSHED PLATINUM PAYMENT CARD ───────────────────────────────────────
  // Right-sized physical canvases (1024x640 color, 512x320 PBR) drawn in 2x logical coords
  const CW = 2048
  const CH = 1280
  const PW = 1024
  const PH = 640

  const pColorC = document.createElement('canvas')
  pColorC.width = 1024
  pColorC.height = 640
  const pc = pColorC.getContext('2d')!
  pc.scale(0.5, 0.5)

  const pHeightC = document.createElement('canvas')
  pHeightC.width = 512
  pHeightC.height = 320
  const ph = pHeightC.getContext('2d')!
  ph.scale(0.5, 0.5)

  const pRoughC = document.createElement('canvas')
  pRoughC.width = 512
  pRoughC.height = 320
  const pr = pRoughC.getContext('2d')!
  pr.scale(0.5, 0.5)

  const pMetalC = document.createElement('canvas')
  pMetalC.width = 512
  pMetalC.height = 320
  const pm = pMetalC.getContext('2d')!
  pm.scale(0.5, 0.5)

  const pGrad = pc.createLinearGradient(0, 0, CW, CH)
  pGrad.addColorStop(0, '#c8cdd6')
  pGrad.addColorStop(0.48, '#a4aab5')
  pGrad.addColorStop(1, '#848994')
  pc.fillStyle = pGrad
  pc.fillRect(0, 0, CW, CH)

  ph.fillStyle = 'rgb(128,128,128)'
  ph.fillRect(0, 0, PW, PH)
  pr.fillStyle = 'rgb(74,74,74)'
  pr.fillRect(0, 0, PW, PH)
  pm.fillStyle = 'rgb(220,220,220)'
  pm.fillRect(0, 0, PW, PH)

  // Smooth anti-aliased brushed platinum grain in albedo & roughness ONLY (zero 1px height striping)
  pc.save()
  pc.filter = 'blur(1.2px)'
  for (let i = 0; i < 420; i++) {
    const y = rand() * CH
    const h = 2 + rand() * 2.5
    const x = rand() * (CW * 0.35)
    const w = CW * (0.45 + rand() * 0.55)
    pc.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.032)' : 'rgba(12,14,18,0.028)'
    pc.fillRect(x, y, w, h)
  }
  pc.restore()
  pc.filter = 'none'

  pr.save()
  pr.filter = 'blur(1.5px)'
  for (let i = 0; i < 280; i++) {
    const y = rand() * PH
    const h = 2 + rand() * 2.5
    const rv = Math.floor(52 + rand() * 26)
    pr.fillStyle = `rgb(${rv},${rv},${rv})`
    pr.fillRect(0, y, PW, h)
  }
  pr.restore()
  pr.filter = 'none'

  // Restrained hairline micro-scratches across height & roughness maps
  ph.strokeStyle = 'rgba(116, 116, 116, 0.22)'
  pr.strokeStyle = 'rgba(98, 98, 98, 0.28)'
  for (let i = 0; i < 28; i++) {
    const x1 = rand() * PW
    const y1 = rand() * PH
    const ang = (rand() - 0.5) * 0.42
    const len = 14 + rand() * 68
    for (const ctx of [ph, pr]) {
      ctx.lineWidth = 0.6
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len)
      ctx.stroke()
    }
  }

  // Subtle realistic fingerprint smudges (localized slight roughness lift)
  for (const [fx, fy, fr] of [
    [PW * 0.72, PH * 0.62, 68],
    [PW * 0.34, PH * 0.36, 52],
  ]) {
    const fg = pr.createRadialGradient(fx, fy, 4, fx, fy, fr)
    fg.addColorStop(0, 'rgba(104, 104, 104, 0.18)')
    fg.addColorStop(1, 'rgba(104, 104, 104, 0)')
    pr.fillStyle = fg
    pr.beginPath()
    pr.arc(fx, fy, fr, 0, Math.PI * 2)
    pr.fill()
  }

  // Guilloché border & micro-scrollwork
  drawGuillocheBorder(pc, CW, CH, 'rgba(42, 46, 54, 0.56)', 2.0)
  drawGuillocheBorder(ph, PW, PH, 'rgb(96, 96, 96)', 1.2)
  drawGuillocheBorder(pr, PW, PH, 'rgb(108, 108, 108)', 1.2)

  // Sculpted central orbital medallion (crisp metallic seal aligned across albedo & normal)
  {
    const mcx = CW * 0.5
    const mcy = CH * 0.58
    const rx = CW * 0.084
    const ry = CH * 0.172
    pc.save()
    const medGrad = pc.createRadialGradient(mcx - rx * 0.25, mcy - ry * 0.25, rx * 0.1, mcx, mcy, ry)
    medGrad.addColorStop(0, '#727885')
    medGrad.addColorStop(1, '#4b505a')
    pc.fillStyle = medGrad
    pc.beginPath()
    pc.ellipse(mcx, mcy, rx, ry, 0, 0, Math.PI * 2)
    pc.fill()
    pc.strokeStyle = 'rgba(232, 236, 244, 0.72)'
    pc.lineWidth = CW * 0.0024
    pc.stroke()

    pc.strokeStyle = 'rgba(232, 236, 244, 0.48)'
    pc.lineWidth = CW * 0.0014
    pc.beginPath()
    pc.ellipse(mcx, mcy, rx * 0.82, ry * 0.82, 0, 0, Math.PI * 2)
    pc.stroke()

    pc.beginPath()
    pc.ellipse(mcx, mcy, rx * 0.62, ry * 0.26, -0.35, 0, Math.PI * 2)
    pc.stroke()

    pc.fillStyle = 'rgba(235, 238, 245, 0.75)'
    pc.beginPath()
    pc.arc(mcx, mcy, rx * 0.14, 0, Math.PI * 2)
    pc.fill()
    pc.restore()
  }
  {
    const mcx = PW * 0.5
    const mcy = PH * 0.58
    const rx = PW * 0.084
    const ry = PH * 0.172
    ph.save()
    ph.filter = 'blur(1.8px)'
    ph.fillStyle = 'rgb(154, 154, 154)'
    ph.beginPath()
    ph.ellipse(mcx, mcy, rx, ry, 0, 0, Math.PI * 2)
    ph.fill()
    ph.fillStyle = 'rgb(208, 208, 208)'
    ph.beginPath()
    ph.arc(mcx, mcy, rx * 0.14, 0, Math.PI * 2)
    ph.fill()
    ph.restore()
    ph.filter = 'none'

    ph.save()
    ph.strokeStyle = 'rgb(206, 206, 206)'
    ph.lineWidth = 1.6
    ph.beginPath()
    ph.ellipse(mcx, mcy, rx, ry, 0, 0, Math.PI * 2)
    ph.stroke()
    ph.lineWidth = 1.1
    ph.beginPath()
    ph.ellipse(mcx, mcy, rx * 0.62, ry * 0.26, -0.35, 0, Math.PI * 2)
    ph.stroke()
    ph.restore()
  }

  // Palladium-gold EMV chip with chamfered contact pad grooves
  const chipX = 248
  const chipY = 510
  const chipW = 240
  const chipH = 186
  const chipGrad = pc.createLinearGradient(chipX, chipY, chipX + chipW, chipY + chipH)
  chipGrad.addColorStop(0, '#e5dbb9')
  chipGrad.addColorStop(0.5, '#cdbb88')
  chipGrad.addColorStop(1, '#e1d4af')
  pc.fillStyle = chipGrad
  pc.beginPath()
  pc.roundRect(chipX, chipY, chipW, chipH, 20)
  pc.fill()
  pc.strokeStyle = 'rgba(42, 36, 22, 0.72)'
  pc.lineWidth = 3.2
  pc.strokeRect(chipX + 46, chipY + 34, chipW - 92, chipH - 68)
  pc.beginPath()
  pc.moveTo(chipX + 16, chipY + chipH * 0.5)
  pc.lineTo(chipX + 46, chipY + chipH * 0.5)
  pc.moveTo(chipX + chipW - 46, chipY + chipH * 0.5)
  pc.lineTo(chipX + chipW - 16, chipY + chipH * 0.5)
  pc.stroke()

  // Chip metalness & chamfered pad height on 1024x640
  pm.fillStyle = 'rgb(252,252,252)'
  pm.fillRect(chipX / 2, chipY / 2, chipW / 2, chipH / 2)
  pm.strokeStyle = 'rgb(54,54,54)'
  pm.lineWidth = 1.8
  pm.strokeRect((chipX + 46) / 2, (chipY + 34) / 2, (chipW - 92) / 2, (chipH - 68) / 2)
  ph.fillStyle = 'rgb(184,184,184)'
  ph.beginPath()
  ph.roundRect(chipX / 2, chipY / 2, chipW / 2, chipH / 2, 10)
  ph.fill()
  ph.strokeStyle = 'rgb(82,82,82)'
  ph.lineWidth = 1.8
  ph.strokeRect((chipX + 46) / 2, (chipY + 34) / 2, (chipW - 92) / 2, (chipH - 68) / 2)

  // Contactless arcs + embossed typography
  pc.save()
  pc.strokeStyle = 'rgba(24, 26, 32, 0.76)'
  pc.lineWidth = 4
  for (let r = 18; r <= 54; r += 14) {
    pc.beginPath()
    pc.arc(CW - 270, 602, r, -0.55, 0.55)
    pc.stroke()
  }
  pc.restore()

  pc.fillStyle = '#181a20'
  pc.font = '700 68px system-ui, -apple-system, sans-serif'
  pc.textAlign = 'center'
  pc.fillText('O R B I S', CW * 0.5, 222)
  pc.fillStyle = '#2d3038'
  pc.font = '600 28px system-ui, -apple-system, sans-serif'
  pc.fillText('P L A T I N U M', CW * 0.5, 286)
  pc.textAlign = 'left'
  pc.font = '600 32px monospace'
  pc.fillStyle = '#2b2e38'
  pc.fillText('ORBIS TREASURY', 248, 1085)
  pc.textAlign = 'right'
  pc.font = '500 26px monospace'
  pc.fillText('MEMBER SINCE 26', CW - 248, 1085)

  ph.fillStyle = 'rgb(174,174,174)'
  ph.textAlign = 'center'
  ph.font = '700 34px system-ui, -apple-system, sans-serif'
  ph.fillText('O R B I S', PW * 0.5, 111)
  ph.font = '600 14px system-ui, -apple-system, sans-serif'
  ph.fillText('P L A T I N U M', PW * 0.5, 143)

  const pBackC = document.createElement('canvas')
  pBackC.width = 1024
  pBackC.height = 640
  const pbc = pBackC.getContext('2d')!
  pbc.scale(0.5, 0.5)
  pbc.fillStyle = pGrad
  pbc.fillRect(0, 0, CW, CH)
  pbc.fillStyle = '#181a20'
  pbc.fillRect(0, 148, CW, 196)
  pbc.fillStyle = '#dfe2e8'
  pbc.fillRect(160, 440, 1120, 112)
  pbc.fillStyle = '#30343e'
  pbc.font = '500 26px monospace'
  pbc.fillText('ORBIS AUTONOMOUS FINANCIAL OPERATIONS · COMMERCIAL INSTRUMENT', 160, 1080)

  const platinumColor = configureCanvasTexture(pColorC, THREE.SRGBColorSpace, 4)
  const platinumBackColor = configureCanvasTexture(pBackC, THREE.SRGBColorSpace, 4)
  const platinumNormal = heightCanvasToNormalTexture(pHeightC, 1.35)
  const platinumRoughness = configureCanvasTexture(pRoughC, THREE.NoColorSpace, 4)
  const platinumMetalness = configureCanvasTexture(pMetalC, THREE.NoColorSpace, 4)

  // ── 2. ANTIQUE GOLD PIRATE COIN (OBVERSE + REVERSE + REEDING) ──────────────
  const S = 1024
  const C = S / 2

  const gColorC = document.createElement('canvas')
  gColorC.width = 512
  gColorC.height = 512
  const gc = gColorC.getContext('2d')!
  gc.scale(0.5, 0.5)

  const gHeightC = document.createElement('canvas')
  gHeightC.width = 512
  gHeightC.height = 512
  const gh = gHeightC.getContext('2d')!
  gh.scale(0.5, 0.5)

  const gRoughC = document.createElement('canvas')
  gRoughC.width = 512
  gRoughC.height = 512
  const gr = gRoughC.getContext('2d')!
  gr.scale(0.5, 0.5)

  const gMetalC = document.createElement('canvas')
  gMetalC.width = 512
  gMetalC.height = 512
  const gm = gMetalC.getContext('2d')!
  gm.scale(0.5, 0.5)

  const bgGold = gc.createRadialGradient(C, C, 60, C, C, 490)
  bgGold.addColorStop(0, '#d6a63e')
  bgGold.addColorStop(0.68, '#b68422')
  bgGold.addColorStop(0.94, '#8b5f12')
  bgGold.addColorStop(1, '#6b4914')
  gc.fillStyle = bgGold
  gc.fillRect(0, 0, S, S)
  gh.fillStyle = 'rgb(84,84,84)'
  gh.fillRect(0, 0, S, S)
  gr.fillStyle = 'rgb(112,112,112)'
  gr.fillRect(0, 0, S, S)
  gm.fillStyle = 'rgb(215,215,215)'
  gm.fillRect(0, 0, S, S)

  for (let i = 0; i < 3600; i++) {
    const px = rand() * S
    const py = rand() * S
    const r = 1 + rand() * 3.0
    gc.fillStyle = rand() > 0.5 ? 'rgba(248, 214, 126, 0.08)' : 'rgba(64, 44, 12, 0.11)'
    gc.beginPath()
    gc.arc(px, py, r, 0, Math.PI * 2)
    gc.fill()
  }

  // Outer beaded rim
  for (let i = 0; i < 72; i++) {
    const ang = (i / 72) * Math.PI * 2
    const bx = C + Math.cos(ang) * 452
    const by = C + Math.sin(ang) * 452
    for (const [ctx, col] of [
      [gc, '#e9c35d'],
      [gh, 'rgb(232,232,232)'],
      [gr, 'rgb(48,48,48)'],
      [gm, 'rgb(250,250,250)'],
    ] as const) {
      ctx.fillStyle = col
      ctx.beginPath()
      ctx.arc(bx, by, 13, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Concentric nautical rings
  for (const [ctx, col, lw] of [
    [gc, '#e3b84f', 10],
    [gh, 'rgb(212,212,212)', 12],
    [gr, 'rgb(56,56,56)', 10],
    [gm, 'rgb(246,246,246)', 10],
  ] as const) {
    ctx.strokeStyle = col
    ctx.lineWidth = lw
    ctx.beginPath()
    ctx.arc(C, C, 408, 0, Math.PI * 2)
    ctx.stroke()
    ctx.lineWidth = lw * 0.55
    ctx.beginPath()
    ctx.arc(C, C, 376, 0, Math.PI * 2)
    ctx.stroke()
  }

  // Crossed sabers
  const drawSabers = (
    ctx: CanvasRenderingContext2D,
    bladeCol: string,
    hiltCol: string,
    softBlur = false,
  ) => {
    ctx.save()
    if (softBlur) ctx.filter = 'blur(2.5px)'
    for (const dir of [-1, 1]) {
      ctx.save()
      ctx.translate(C, C + 18)
      ctx.rotate(dir * 0.72)
      ctx.fillStyle = bladeCol
      ctx.beginPath()
      ctx.moveTo(-16, -245)
      ctx.quadraticCurveTo(18, -100, 12, 185)
      ctx.lineTo(-14, 185)
      ctx.quadraticCurveTo(-8, -95, -16, -245)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = hiltCol
      ctx.fillRect(-38, 178, 76, 16)
      ctx.fillRect(-12, 194, 24, 58)
      ctx.restore()
    }
    ctx.restore()
    ctx.filter = 'none'
  }
  drawSabers(gc, '#ecc45e', '#cf9e36')
  drawSabers(gh, 'rgb(206,206,206)', 'rgb(188,188,188)', true)
  drawSabers(gr, 'rgb(52,52,52)', 'rgb(64,64,64)')
  drawSabers(gm, 'rgb(246,246,246)', 'rgb(238,238,238)')

  // Sculpted Pirate Skull
  const drawSkull = (
    ctx: CanvasRenderingContext2D,
    raisedFill: string | CanvasGradient,
    midFill: string,
    recessFill: string,
    softBlur = false,
  ) => {
    ctx.save()
    ctx.translate(C, C - 12)

    ctx.save()
    if (softBlur) ctx.filter = 'blur(2.5px)'
    ctx.fillStyle = raisedFill
    ctx.beginPath()
    ctx.arc(0, -48, 148, Math.PI * 0.92, Math.PI * 0.08, false)
    ctx.bezierCurveTo(156, 36, 128, 78, 96, 112)
    ctx.lineTo(78, 176)
    ctx.lineTo(-78, 176)
    ctx.lineTo(-96, 112)
    ctx.bezierCurveTo(-128, 78, -156, 36, -148, -48)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    ctx.filter = 'none'

    // Raised golden brow ridge
    ctx.strokeStyle = midFill
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.arc(0, -34, 122, Math.PI * 1.15, Math.PI * 1.85)
    ctx.stroke()

    // Orbital rims around eye sockets
    ctx.strokeStyle = midFill
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.ellipse(-56, -8, 43, 39, -0.18, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(56, -8, 43, 39, 0.18, 0, Math.PI * 2)
    ctx.stroke()

    ctx.fillStyle = recessFill
    ctx.beginPath()
    ctx.ellipse(-56, -8, 37, 33, -0.18, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(56, -8, 37, 33, 0.18, 0, Math.PI * 2)
    ctx.fill()

    ctx.beginPath()
    ctx.moveTo(0, 26)
    ctx.lineTo(22, 74)
    ctx.lineTo(0, 66)
    ctx.lineTo(-22, 74)
    ctx.closePath()
    ctx.fill()

    ctx.strokeStyle = recessFill
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.moveTo(-64, 134)
    ctx.lineTo(64, 134)
    ctx.stroke()
    for (let tx = -52; tx <= 52; tx += 26) {
      ctx.beginPath()
      ctx.moveTo(tx, 108)
      ctx.lineTo(tx, 172)
      ctx.stroke()
    }
    ctx.restore()
  }

  const skullGoldGrad = gc.createRadialGradient(C - 26, C - 84, 20, C, C - 12, 180)
  skullGoldGrad.addColorStop(0, '#fce69e')
  skullGoldGrad.addColorStop(0.58, '#e8be56')
  skullGoldGrad.addColorStop(1, '#ca982e')
  drawSkull(gc, skullGoldGrad, '#f8dc8c', '#6b4914')

  const skullBumpGrad = gh.createRadialGradient(C - 20, C - 78, 20, C, C - 12, 176)
  skullBumpGrad.addColorStop(0, 'rgb(250,250,250)')
  skullBumpGrad.addColorStop(0.72, 'rgb(220,220,220)')
  skullBumpGrad.addColorStop(1, 'rgb(172,172,172)')
  drawSkull(gh, skullBumpGrad, 'rgb(212,212,212)', 'rgb(52,52,52)', true)

  drawSkull(gr, 'rgb(46,46,46)', 'rgb(60,60,60)', 'rgb(142,142,142)')
  drawSkull(gm, 'rgb(250,250,250)', 'rgb(240,240,240)', 'rgb(180,180,180)')

  // Subtle micro-scratches on coin face
  gh.strokeStyle = 'rgba(72, 72, 72, 0.35)'
  for (let i = 0; i < 36; i++) {
    const x1 = 180 + rand() * 660
    const y1 = 180 + rand() * 660
    const ang = rand() * Math.PI * 2
    const len = 14 + rand() * 40
    gh.lineWidth = 1.0
    gh.beginPath()
    gh.moveTo(x1, y1)
    gh.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len)
    gh.stroke()
  }

  const goldCoinColor = configureCanvasTexture(gColorC, THREE.SRGBColorSpace, 4)
  const goldCoinNormal = heightCanvasToNormalTexture(gHeightC, 2.0)
  const goldCoinRoughness = configureCanvasTexture(gRoughC, THREE.NoColorSpace, 4)
  const goldCoinMetalness = configureCanvasTexture(gMetalC, THREE.NoColorSpace, 4)

  // ── 2B. ANTIQUE GOLD COIN REVERSE (COMPASS ROSE) ───────────────────────────
  const grColorC = document.createElement('canvas')
  grColorC.width = 512
  grColorC.height = 512
  const grc = grColorC.getContext('2d')!
  grc.scale(0.5, 0.5)

  const grHeightC = document.createElement('canvas')
  grHeightC.width = 512
  grHeightC.height = 512
  const grh = grHeightC.getContext('2d')!
  grh.scale(0.5, 0.5)

  const grRoughC = document.createElement('canvas')
  grRoughC.width = 512
  grRoughC.height = 512
  const grr = grRoughC.getContext('2d')!
  grr.scale(0.5, 0.5)

  const grMetalC = document.createElement('canvas')
  grMetalC.width = 512
  grMetalC.height = 512
  const grm = grMetalC.getContext('2d')!
  grm.scale(0.5, 0.5)

  grc.fillStyle = bgGold
  grc.fillRect(0, 0, S, S)
  grh.fillStyle = 'rgb(84,84,84)'
  grh.fillRect(0, 0, S, S)
  grr.fillStyle = 'rgb(112,112,112)'
  grr.fillRect(0, 0, S, S)
  grm.fillStyle = 'rgb(215,215,215)'
  grm.fillRect(0, 0, S, S)

  for (let i = 0; i < 72; i++) {
    const ang = (i / 72) * Math.PI * 2
    const bx = C + Math.cos(ang) * 452
    const by = C + Math.sin(ang) * 452
    for (const [ctx, col] of [
      [grc, '#e9c35d'],
      [grh, 'rgb(232,232,232)'],
      [grr, 'rgb(48,48,48)'],
      [grm, 'rgb(250,250,250)'],
    ] as const) {
      ctx.fillStyle = col
      ctx.beginPath()
      ctx.arc(bx, by, 13, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2
    const rTip = i % 2 === 0 ? 318 : 238
    const rBase = 56
    for (const [ctx, hi, lo] of [
      [grc, '#fbe292', '#b98827'],
      [grh, 'rgb(245,245,245)', 'rgb(168,168,168)'],
      [grr, 'rgb(46,46,46)', 'rgb(82,82,82)'],
      [grm, 'rgb(250,250,250)', 'rgb(225,225,225)'],
    ] as const) {
      ctx.fillStyle = hi
      ctx.beginPath()
      ctx.moveTo(C + Math.cos(ang) * rTip, C + Math.sin(ang) * rTip)
      ctx.lineTo(C + Math.cos(ang + 0.24) * rBase, C + Math.sin(ang + 0.24) * rBase)
      ctx.lineTo(C, C)
      ctx.closePath()
      ctx.fill()

      ctx.fillStyle = lo
      ctx.beginPath()
      ctx.moveTo(C + Math.cos(ang) * rTip, C + Math.sin(ang) * rTip)
      ctx.lineTo(C + Math.cos(ang - 0.24) * rBase, C + Math.sin(ang - 0.24) * rBase)
      ctx.lineTo(C, C)
      ctx.closePath()
      ctx.fill()
    }
  }

  for (const [ctx, fillCol, strokeCol] of [
    [grc, '#cfa037', '#fbe292'],
    [grh, 'rgb(212,212,212)', 'rgb(248,248,248)'],
    [grr, 'rgb(62,62,62)', 'rgb(46,46,46)'],
    [grm, 'rgb(232,232,232)', 'rgb(250,250,250)'],
  ] as const) {
    ctx.fillStyle = fillCol
    ctx.beginPath()
    ctx.arc(C, C, 92, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = strokeCol
    ctx.lineWidth = 8
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(C, C, 68, 24, -0.35, 0, Math.PI * 2)
    ctx.stroke()
  }

  const legend = 'ORBIS  ·  SOVEREIGN LEDGER  ·  MMXXVI  ·  '
  for (const [ctx, col] of [
    [grc, '#ecc45e'],
    [grh, 'rgb(220,220,220)'],
    [grr, 'rgb(52,52,52)'],
  ] as const) {
    ctx.save()
    ctx.fillStyle = col
    ctx.font = '700 24px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let i = 0; i < legend.length; i++) {
      const a = (i / legend.length) * Math.PI * 2 - Math.PI / 2
      ctx.save()
      ctx.translate(C + Math.cos(a) * 372, C + Math.sin(a) * 372)
      ctx.rotate(a + Math.PI / 2)
      ctx.fillText(legend[i], 0, 0)
      ctx.restore()
    }
    ctx.restore()
  }

  const goldCoinReverseColor = configureCanvasTexture(grColorC, THREE.SRGBColorSpace, 4)
  const goldCoinReverseNormal = heightCanvasToNormalTexture(grHeightC, 2.0)
  const goldCoinReverseRoughness = configureCanvasTexture(grRoughC, THREE.NoColorSpace, 4)
  const goldCoinReverseMetalness = configureCanvasTexture(grMetalC, THREE.NoColorSpace, 4)

  // Reeded coin edge normal map
  const reedC = document.createElement('canvas')
  reedC.width = 512
  reedC.height = 64
  const rctx = reedC.getContext('2d')!
  rctx.scale(0.5, 0.5)
  for (let x = 0; x < 1024; x++) {
    const wave = Math.sin((x / 1024) * Math.PI * 2 * 140) * 0.5 + 0.5
    const v = Math.floor(38 + wave * 204)
    rctx.fillStyle = `rgb(${v},${v},${v})`
    rctx.fillRect(x, 0, 1, 128)
  }
  const goldReedingNormal = heightCanvasToNormalTexture(reedC, 2.2, true)

  // ── 3. PHYSICAL ARCHIVAL PAPER INVOICE DOCUMENT (512 x 680) ─────────────
  const IW = 1024
  const IH = 1360

  const invC = document.createElement('canvas')
  invC.width = 512
  invC.height = 680
  const ictx = invC.getContext('2d')!
  ictx.scale(0.5, 0.5)

  const invHC = document.createElement('canvas')
  invHC.width = 512
  invHC.height = 680
  const ih = invHC.getContext('2d')!
  ih.scale(0.5, 0.5)

  const invRC = document.createElement('canvas')
  invRC.width = 512
  invRC.height = 680
  const ir = invRC.getContext('2d')!
  ir.scale(0.5, 0.5)

  // Natural matte warm archival ivory paper base + subtle edge toning
  const paperGrad = ictx.createRadialGradient(IW * 0.5, IH * 0.5, 180, IW * 0.5, IH * 0.5, 860)
  paperGrad.addColorStop(0, '#ddd6c7')
  paperGrad.addColorStop(1, '#cfc6b4')
  ictx.fillStyle = paperGrad
  ictx.fillRect(0, 0, IW, IH)

  // Subtle 18px inner edge tone vignette
  ictx.strokeStyle = 'rgba(72, 64, 52, 0.14)'
  ictx.lineWidth = 18
  ictx.strokeRect(9, 9, IW - 18, IH - 18)

  ih.fillStyle = 'rgb(128,128,128)'
  ih.fillRect(0, 0, IW, IH)
  ir.fillStyle = 'rgb(232,232,232)' // ~0.91 matte paper roughness
  ir.fillRect(0, 0, IW, IH)

  // Organic subtle paper fibers across albedo, height & roughness
  for (let i = 0; i < 2400; i++) {
    const x = rand() * IW
    const y = rand() * IH
    const ang = rand() * Math.PI * 2
    const len = 6 + rand() * 18
    ictx.strokeStyle = rand() > 0.5 ? 'rgba(110, 100, 84, 0.11)' : 'rgba(248, 244, 236, 0.12)'
    ictx.lineWidth = 0.9
    ictx.beginPath()
    ictx.moveTo(x, y)
    ictx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len)
    ictx.stroke()

    const hv = rand() > 0.5 ? 138 : 118
    ih.strokeStyle = `rgba(${hv},${hv},${hv},0.32)`
    ih.lineWidth = 1.0
    ih.beginPath()
    ih.moveTo(x, y)
    ih.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len)
    ih.stroke()

    const rv = rand() > 0.5 ? 238 : 224
    ir.strokeStyle = `rgba(${rv},${rv},${rv},0.28)`
    ir.lineWidth = 1.0
    ir.beginPath()
    ir.moveTo(x, y)
    ir.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len)
    ir.stroke()
  }

  // Subtle horizontal fold crease line across middle
  const creaseGrad = ictx.createLinearGradient(0, IH * 0.48, 0, IH * 0.52)
  creaseGrad.addColorStop(0, 'rgba(0,0,0,0)')
  creaseGrad.addColorStop(0.45, 'rgba(40,36,28,0.08)')
  creaseGrad.addColorStop(0.55, 'rgba(255,255,255,0.16)')
  creaseGrad.addColorStop(1, 'rgba(0,0,0,0)')
  ictx.fillStyle = creaseGrad
  ictx.fillRect(0, IH * 0.48, IW, IH * 0.04)

  const creaseH = ih.createLinearGradient(0, IH * 0.48, 0, IH * 0.52)
  creaseH.addColorStop(0, 'rgba(128,128,128,0)')
  creaseH.addColorStop(0.5, 'rgba(78,78,78,0.75)')
  creaseH.addColorStop(1, 'rgba(128,128,128,0)')
  ih.fillStyle = creaseH
  ih.fillRect(0, IH * 0.48, IW, IH * 0.04)

  // Printed dark-charcoal ink typography
  ictx.fillStyle = '#222228'
  ictx.fillRect(88, 96, IW - 176, 5)
  ictx.font = '600 42px "Geist Mono Variable", "Segoe UI", monospace'
  ictx.fillText('INVOICE', 88, 176)
  ictx.font = '600 30px "Geist Mono Variable", "Segoe UI", monospace'
  ictx.fillText('INV-26-04438', 620, 174)
  ictx.fillStyle = '#4e505c'
  ictx.font = '500 24px "Geist Variable", "Segoe UI", sans-serif'
  ictx.fillText('NORTHWIND LOGISTICS · PO-34812 · NET 30', 88, 252)

  const lines = [
    ['Linehaul — Mumbai to Delhi', '₹1,14,000.00'],
    ['Fuel surcharge', '₹21,400.00'],
    ['Liftgate & pallet handling', '₹12,800.00'],
  ]
  lines.forEach(([desc, amt], idx) => {
    const y = 440 + idx * 116
    ictx.fillStyle = '#222228'
    ictx.font = '500 28px "Geist Variable", "Segoe UI", sans-serif'
    ictx.fillText(desc, 88, y)
    ictx.font = '500 28px "Geist Mono Variable", "Segoe UI", monospace'
    ictx.textAlign = 'right'
    ictx.fillText(amt, IW - 88, y)
    ictx.textAlign = 'left'
    ictx.strokeStyle = '#bdb5a5'
    ictx.lineWidth = 2
    ictx.beginPath()
    ictx.moveTo(88, y + 44)
    ictx.lineTo(IW - 88, y + 44)
    ictx.stroke()
  })

  ictx.fillStyle = '#222228'
  ictx.fillRect(88, 1020, IW - 176, 4)
  ictx.font = '600 30px "Geist Mono Variable", "Segoe UI", monospace'
  ictx.fillText('TOTAL DUE', 88, 1110)
  ictx.font = '700 44px "Geist Mono Variable", "Segoe UI", monospace'
  ictx.textAlign = 'right'
  ictx.fillText('₹1,48,200.00', IW - 88, 1114)
  ictx.textAlign = 'left'

  const invoiceColor = configureCanvasTexture(invC, THREE.SRGBColorSpace, 4)
  const invoiceNormal = heightCanvasToNormalTexture(invHC, 1.15)
  const invoiceRoughness = configureCanvasTexture(invRC, THREE.NoColorSpace, 4)

  const disposeAll = () => {
    platinumColor.dispose()
    platinumBackColor.dispose()
    platinumNormal.dispose()
    platinumRoughness.dispose()
    platinumMetalness.dispose()
    goldCoinColor.dispose()
    goldCoinNormal.dispose()
    goldCoinRoughness.dispose()
    goldCoinMetalness.dispose()
    goldCoinReverseColor.dispose()
    goldCoinReverseNormal.dispose()
    goldCoinReverseRoughness.dispose()
    goldCoinReverseMetalness.dispose()
    goldReedingNormal.dispose()
    invoiceColor.dispose()
    invoiceNormal.dispose()
    invoiceRoughness.dispose()
  }

  textureRefCount = 1
  cachedTextures = {
    platinumColor,
    platinumBackColor,
    platinumNormal,
    platinumRoughness,
    platinumMetalness,

    goldCoinColor,
    goldCoinNormal,
    goldCoinRoughness,
    goldCoinMetalness,

    goldCoinReverseColor,
    goldCoinReverseNormal,
    goldCoinReverseRoughness,
    goldCoinReverseMetalness,

    goldReedingNormal,

    invoiceColor,
    invoiceNormal,
    invoiceRoughness,

    dispose: () => {
      textureRefCount = Math.max(0, textureRefCount - 1)
      if (textureRefCount === 0 && cachedTextures) {
        const target = cachedTextures
        disposeTimer = window.setTimeout(() => {
          if (textureRefCount === 0 && cachedTextures === target) {
            disposeAll()
            cachedTextures = null
          }
          disposeTimer = null
        }, 150)
      }
    },
  }

  return cachedTextures
}
