import { Component, Suspense, type ReactNode } from 'react'
import { Canvas } from '@react-three/fiber'
import { Environment, Lightformer } from '@react-three/drei'
import * as THREE from 'three'
import { gpuTier, hasWebGL } from '../../lib/device'
import { useReducedMotion } from '../../lib/hooks'
import { useBootStore } from '../../state/boot'
import { FinancialStudioScene } from './FinancialStudioScene'
import { OrbitalFallback } from './OrbitalFallback'

interface BoundaryState {
  failed: boolean
}

class WebGLErrorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, BoundaryState> {
  state: BoundaryState = { failed: false }
  static getDerivedStateFromError(): BoundaryState {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export default function OrbitalCanvas({ mode = 'desktop' }: { mode?: 'desktop' | 'mobile' }) {
  const reduced = useReducedMotion()
  const isMobile = mode === 'mobile'

  if (!hasWebGL()) return <OrbitalFallback reportReady />

  const tier = gpuTier()
  const highTier = tier === 'high' && !isMobile

  return (
    <WebGLErrorBoundary fallback={<OrbitalFallback reportReady />}>
      <div className="h-full w-full" aria-hidden>
        <Canvas
          frameloop="demand"
          dpr={highTier ? [1, 1.5] : [1, 1.25]}
          camera={{ position: isMobile ? [0, 0.08, 5.6] : [0, 0.14, 6.4], fov: isMobile ? 38 : 35, near: 0.1, far: 45 }}
          onCreated={() => {
            useBootStore.getState().mark({ envReady: true })
          }}
          gl={{
            antialias: true,
            powerPreference: 'high-performance',
            alpha: false,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 0.96,
          }}
        >
          <color attach="background" args={['#050505']} />

          <Suspense fallback={null}>
            {/* Commercial watch & jewellery studio softboxes + front fill bounce cards */}
            <Environment resolution={256} frames={1}>
              <Lightformer form="rect" intensity={0.85} color="#e6ebf2" position={[0, 0.8, 7.5]} scale={[14, 10, 1]} />
              <Lightformer form="rect" intensity={1.85} color="#f5f1e8" position={[0, 7.5, 1.5]} rotation={[Math.PI / 2, 0, 0]} scale={[14, 4, 1]} />
              <Lightformer form="rect" intensity={2.4} color="#f2f6fc" position={[1.5, 3.2, 5.5]} rotation={[0.35, -0.25, 0]} scale={[11, 1.2, 1]} />
              <Lightformer form="rect" intensity={1.65} color="#eef2f8" position={[-7, 3.5, 3.5]} rotation={[0, Math.PI / 3, 0]} scale={[6, 4.5, 1]} />
              <Lightformer form="rect" intensity={1.45} color="#d6e0ee" position={[6.5, 2.2, -3.5]} rotation={[0, -Math.PI * 0.72, 0]} scale={[5.5, 2.2, 1]} />
              <Lightformer form="rect" intensity={2.1} color="#ffd682" position={[4.5, -1.6, 5.5]} rotation={[-0.25, -0.45, 0]} scale={[5.5, 3.2, 1]} />
              <Lightformer form="rect" intensity={1.7} color="#ffcf70" position={[-4.5, -1.5, 5.2]} rotation={[-0.25, 0.45, 0]} scale={[5.0, 3.0, 1]} />
            </Environment>

            <FinancialStudioScene isMobile={isMobile} reducedMotion={reduced} />
          </Suspense>
        </Canvas>
      </div>
    </WebGLErrorBoundary>
  )
}
