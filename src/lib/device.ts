/** Capability detection for the WebGL scene (non-WebGL fallback). */
let cached: boolean | null = null

export function hasWebGL(): boolean {
  if (cached !== null) return cached
  try {
    const canvas = document.createElement('canvas')
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | null
    cached = !!gl
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    cached = false
  }
  return cached
}

export type GpuTier = 'low' | 'mid' | 'high'

export function gpuTier(): GpuTier {
  const mobile = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches
  const cores = navigator.hardwareConcurrency ?? 4
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8
  if (mobile || cores <= 4 || mem <= 4) return mobile && cores <= 4 ? 'low' : 'mid'
  return 'high'
}
