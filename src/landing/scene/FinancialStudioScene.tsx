import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { ContactShadows } from '@react-three/drei'
import gsap from 'gsap'
import * as THREE from 'three'
import { useBootStore } from '../../state/boot'
import { useLandingStore } from '../scrollStore'
import { createLuxuryStudioTextures } from './textures'
import { buildMasterTimeline, createSceneRigState } from './timeline'
import {
  blackStudioBackdropFragment,
  blackStudioBackdropVertex,
  blackStudioFloorFragment,
  blackStudioFloorVertex,
} from './shaders'

const COIN_RADIUS = 0.37
const COIN_THICKNESS = 0.058

const CARD_FRONT_NORMAL_SCALE = new THREE.Vector2(0.55, 0.55)
const CARD_BACK_NORMAL_SCALE = new THREE.Vector2(0.45, 0.45)
const COIN_NORMAL_SCALE = new THREE.Vector2(0.95, 0.95)
const REED_NORMAL_SCALE = new THREE.Vector2(1.0, 1.0)
const PAPER_NORMAL_SCALE = new THREE.Vector2(0.75, 0.75)

const lookVec = new THREE.Vector3()

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v))
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function createRoundedCardShape(w: number, h: number, radius: number) {
  const s = new THREE.Shape()
  const hw = w / 2
  const hh = h / 2
  s.moveTo(-hw + radius, -hh)
  s.lineTo(hw - radius, -hh)
  s.quadraticCurveTo(hw, -hh, hw, -hh + radius)
  s.lineTo(hw, hh - radius)
  s.quadraticCurveTo(hw, hh, hw - radius, hh)
  s.lineTo(-hw + radius, hh)
  s.quadraticCurveTo(-hw, hh, -hw, hh - radius)
  s.lineTo(-hw, -hh + radius)
  s.quadraticCurveTo(-hw, -hh, -hw + radius, -hh)
  return s
}

function createNormalizedCardFaceGeometry(w: number, h: number, radius: number) {
  const geo = new THREE.ShapeGeometry(createRoundedCardShape(w, h, radius), 18)
  const pos = geo.attributes.position
  const uv = geo.attributes.uv
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5)
  }
  return geo
}

function createCardCoreGeometry(w: number, h: number, depth: number, radius: number) {
  const geo = new THREE.ExtrudeGeometry(createRoundedCardShape(w, h, radius), {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 4,
    curveSegments: 18,
  })
  geo.center()
  return geo
}

/** Right-side sinuous curved archival paper invoice sheet. */
function createCurvedInvoiceGeometry() {
  const geo = new THREE.PlaneGeometry(0.82, 1.14, 22, 34)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const t = y / 0.57
    const zCurl = Math.sin(t * Math.PI * 0.75) * 0.10 - Math.cos(x * 1.6) * 0.025
    const xSweep = Math.sin(t * Math.PI * 0.5) * 0.05
    pos.setXYZ(i, x + xSweep, y, zCurl)
  }
  geo.computeVertexNormals()
  return geo
}

/** Left-side physical folded archival paper invoice sheet with realistic horizontal crease. */
function createFoldedInvoiceGeometry() {
  const geo = new THREE.PlaneGeometry(0.78, 1.02, 24, 32)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    // Gentle physical fold crease across y = 0 + subtle upper-right corner curl
    const foldZ = Math.abs(y) * 0.065
    const cornerCurl = Math.max(0, x + 0.1) * Math.max(0, y - 0.2) * 0.07
    pos.setXYZ(i, x, y, foldZ + cornerCurl)
  }
  geo.computeVertexNormals()
  return geo
}

function CoinMesh({
  coinRef,
  textures,
  coinFaceGeo,
  coinRimGeo,
  coinLipGeo,
}: {
  coinRef?: React.RefObject<THREE.Group | null>
  textures: ReturnType<typeof createLuxuryStudioTextures>
  coinFaceGeo: THREE.CircleGeometry
  coinRimGeo: THREE.CylinderGeometry
  coinLipGeo: THREE.TorusGeometry
}) {
  return (
    <group ref={coinRef}>
      <mesh geometry={coinRimGeo} rotation={[Math.PI / 2, 0, 0]} scale={[COIN_RADIUS, COIN_THICKNESS, COIN_RADIUS]}>
        <meshStandardMaterial
          color="#d6a73e"
          normalMap={textures.goldReedingNormal}
          normalScale={REED_NORMAL_SCALE}
          metalness={0.96}
          roughness={0.22}
          envMapIntensity={1.15}
        />
      </mesh>
      <mesh geometry={coinLipGeo} position={[0, 0, COIN_THICKNESS / 2]} scale={[COIN_RADIUS, COIN_RADIUS, COIN_RADIUS]}>
        <meshStandardMaterial color="#e5ba54" metalness={0.96} roughness={0.18} envMapIntensity={1.15} />
      </mesh>
      <mesh geometry={coinLipGeo} position={[0, 0, -COIN_THICKNESS / 2]} scale={[COIN_RADIUS, COIN_RADIUS, COIN_RADIUS]}>
        <meshStandardMaterial color="#e5ba54" metalness={0.96} roughness={0.18} envMapIntensity={1.15} />
      </mesh>
      {/* Obverse: Sculpted Pirate Skull */}
      <mesh geometry={coinFaceGeo} position={[0, 0, COIN_THICKNESS / 2 + 0.001]} scale={[COIN_RADIUS * 0.965, COIN_RADIUS * 0.965, 1]}>
        <meshPhysicalMaterial
          map={textures.goldCoinColor}
          normalMap={textures.goldCoinNormal}
          normalScale={COIN_NORMAL_SCALE}
          roughnessMap={textures.goldCoinRoughness}
          metalnessMap={textures.goldCoinMetalness}
          metalness={1.0}
          roughness={1.0}
          envMapIntensity={1.25}
          clearcoat={0.08}
          clearcoatRoughness={0.30}
        />
      </mesh>
      {/* Reverse: Engraved Nautical Compass Rose + ORBIS Seal */}
      <mesh
        geometry={coinFaceGeo}
        position={[0, 0, -(COIN_THICKNESS / 2 + 0.001)]}
        rotation={[0, Math.PI, 0]}
        scale={[COIN_RADIUS * 0.965, COIN_RADIUS * 0.965, 1]}
      >
        <meshPhysicalMaterial
          map={textures.goldCoinReverseColor}
          normalMap={textures.goldCoinReverseNormal}
          normalScale={COIN_NORMAL_SCALE}
          roughnessMap={textures.goldCoinReverseRoughness}
          metalnessMap={textures.goldCoinReverseMetalness}
          metalness={1.0}
          roughness={1.0}
          envMapIntensity={1.25}
          clearcoat={0.08}
          clearcoatRoughness={0.30}
        />
      </mesh>
    </group>
  )
}

export function FinancialStudioScene({
  isMobile = false,
  reducedMotion = false,
}: {
  isMobile?: boolean
  reducedMotion?: boolean
}) {
  const cardGroupRef = useRef<THREE.Group>(null!)
  const leftCoinRef = useRef<THREE.Group>(null!)
  const rightCoinRef = useRef<THREE.Group>(null!)
  const leftInvRef = useRef<THREE.Mesh>(null!)
  const rightInvRef = useRef<THREE.Mesh>(null!)
  const barRef = useRef<THREE.Mesh>(null!)
  const rightGoldSpotRef = useRef<THREE.SpotLight>(null!)
  const leftGoldSpotRef = useRef<THREE.SpotLight>(null!)

  const { camera, invalidate } = useThree()

  const rig = useMemo(() => createSceneRigState(isMobile), [isMobile])
  const masterTl = useMemo(() => buildMasterTimeline(rig, isMobile), [rig, isMobile])
  const smoothedProgress = useRef(0)

  const introOffset = useRef({
    rotY: reducedMotion ? 0 : -0.42,
    rotX: reducedMotion ? 0 : 0.10,
    rotZ: reducedMotion ? 0 : 0.06,
    posY: reducedMotion ? 0 : 0.12,
  })

  const textures = useMemo(() => createLuxuryStudioTextures(), [])

  const CARD_W = 2.16
  const CARD_H = 1.36
  const CARD_DEPTH = 0.020
  const CARD_RADIUS = 0.095
  const CARD_FACE_Z = 0.0188

  const cardCoreGeo = useMemo(() => createCardCoreGeometry(CARD_W, CARD_H, CARD_DEPTH, CARD_RADIUS), [])
  const cardFaceGeo = useMemo(
    () => createNormalizedCardFaceGeometry(CARD_W - 0.012, CARD_H - 0.012, CARD_RADIUS - 0.004),
    [],
  )
  const curvedInvoiceGeo = useMemo(() => createCurvedInvoiceGeometry(), [])
  const foldedInvoiceGeo = useMemo(() => createFoldedInvoiceGeometry(), [])
  const coinFaceGeo = useMemo(() => new THREE.CircleGeometry(1, 56), [])
  const coinRimGeo = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 56, 1, true), [])
  const coinLipGeo = useMemo(() => new THREE.TorusGeometry(0.985, 0.03, 12, 56), [])

  useEffect(() => {
    return () => {
      masterTl.kill()
      textures.dispose()
      cardCoreGeo.dispose()
      cardFaceGeo.dispose()
      curvedInvoiceGeo.dispose()
      foldedInvoiceGeo.dispose()
      coinFaceGeo.dispose()
      coinRimGeo.dispose()
      coinLipGeo.dispose()
    }
  }, [masterTl, textures, cardCoreGeo, cardFaceGeo, curvedInvoiceGeo, foldedInvoiceGeo, coinFaceGeo, coinRimGeo, coinLipGeo])

  useEffect(() => {
    invalidate()
    let raf2 = 0
    const raf1 = requestAnimationFrame(() => {
      invalidate()
      raf2 = requestAnimationFrame(() => {
        useBootStore.getState().mark({ assetsReady: true })
      })
    })
    const unsub = useLandingStore.subscribe(() => {
      invalidate()
    })
    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
      unsub()
    }
  }, [invalidate])

  // Single deliberate GSAP Hero Card intro timeline — starts when preloader begins lifting
  const readyForIntro = useBootStore((s) => s.phase !== 'loading')

  useEffect(() => {
    if (reducedMotion) {
      introOffset.current = { rotY: 0, rotX: 0, rotZ: 0, posY: 0 }
      invalidate()
      return
    }
    if (!readyForIntro) return

    const target = introOffset.current
    const tl = gsap.timeline({ onUpdate: () => invalidate() })
    tl.to(target, {
      rotY: 0.22,
      rotX: 0.02,
      rotZ: 0.02,
      posY: 0.04,
      duration: 1.5,
      ease: 'power2.inOut',
    }).to(target, {
      rotY: 0,
      rotX: 0,
      rotZ: 0,
      posY: 0,
      duration: 1.4,
      ease: 'power3.out',
    })

    return () => {
      tl.kill()
    }
  }, [readyForIntro, reducedMotion, invalidate])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const { progress, activeCase, entering } = useLandingStore.getState()

    if (reducedMotion) {
      smoothedProgress.current = progress
    } else {
      const diff = progress - smoothedProgress.current
      if (Math.abs(diff) > 0.0002) {
        smoothedProgress.current += diff * (1 - Math.exp(-dt * 9))
        invalidate()
      } else {
        smoothedProgress.current = progress
      }
    }

    const p = smoothedProgress.current
    masterTl.progress(p)
    const introWeight = 1 - smoothstep(0, 0.04, p)

    // 1. Right Platinum Card
    if (cardGroupRef.current) {
      const hideForMissing = p > 0.52 && p < 0.74 && activeCase === 'missing_payment'
      const mismatchShift = p > 0.52 && p < 0.74 && activeCase === 'amount_mismatch' ? 0.24 : 0
      cardGroupRef.current.position.set(
        rig.cardX + mismatchShift,
        rig.cardY + introOffset.current.posY * introWeight,
        rig.cardZ,
      )
      cardGroupRef.current.rotation.set(
        rig.cardRotX + introOffset.current.rotX * introWeight,
        rig.cardRotY + introOffset.current.rotY * introWeight,
        rig.cardRotZ + introOffset.current.rotZ * introWeight,
      )
      cardGroupRef.current.scale.setScalar(hideForMissing ? 0.001 : rig.cardScale)
    }

    // 2. Left Gold Pirate Coin (cross-screen & INTELLIGENCE close-up)
    if (leftCoinRef.current) {
      leftCoinRef.current.position.set(rig.leftCoinX, rig.leftCoinY, rig.leftCoinZ)
      leftCoinRef.current.rotation.set(rig.leftCoinRotX, rig.leftCoinRotY, rig.leftCoinRotZ)
      leftCoinRef.current.scale.setScalar(rig.leftCoinScale)
    }

    // 3. Right Gold Pirate Coin (deliberate flip in FRICTION)
    if (rightCoinRef.current) {
      rightCoinRef.current.position.set(rig.rightCoinX, rig.rightCoinY, rig.rightCoinZ)
      rightCoinRef.current.rotation.set(rig.rightCoinRotX, rig.rightCoinRotY, rig.rightCoinRotZ)
      rightCoinRef.current.scale.setScalar(rig.rightCoinScale)
    }

    // 4. Left Folded Invoice Sheet & Right Curved Invoice Sheet
    if (leftInvRef.current) {
      leftInvRef.current.position.set(rig.leftInvX, rig.leftInvY, rig.leftInvZ)
      leftInvRef.current.rotation.set(rig.leftInvRotX, rig.leftInvRotY, rig.leftInvRotZ)
      leftInvRef.current.scale.setScalar(isMobile ? 0.72 : 1.0)
    }
    if (rightInvRef.current) {
      rightInvRef.current.position.set(rig.rightInvX, rig.rightInvY, rig.rightInvZ)
      rightInvRef.current.rotation.set(rig.rightInvRotX, rig.rightInvRotY, rig.rightInvRotZ)
      rightInvRef.current.scale.setScalar(isMobile ? 0.72 : 1.0)
    }

    // 5. Left Foreground Metallic Ledger Bar
    if (barRef.current) {
      barRef.current.position.set(rig.barX, rig.barY, rig.barZ)
      barRef.current.rotation.set(0.15, rig.barRotY, rig.barRotZ)
      barRef.current.scale.setScalar(isMobile ? 0.7 : 1.0)
    }

    // 6. Dual Warm Gold Spotlights
    if (rightGoldSpotRef.current) rightGoldSpotRef.current.intensity = rig.rightGoldIntensity
    if (leftGoldSpotRef.current) leftGoldSpotRef.current.intensity = rig.leftGoldIntensity

    // 7. Full-Width Camera
    camera.position.set(rig.camX, rig.camY, entering ? 2.8 : rig.camZ)
    lookVec.set(rig.lookX, rig.lookY, rig.lookZ)
    camera.lookAt(lookVec)
  })

  return (
    <>
      {/* Photorealistic Commercial Studio Lighting (100% static positions, zero bloom) */}
      <ambientLight intensity={0.20} color="#ebe7df" />
      <directionalLight position={[-3.2, 6.2, 4.8]} intensity={1.55} color="#f7f5f0" />
      <directionalLight position={[5.5, 3.2, -2.8]} intensity={0.95} color="#d4dfee" />
      <spotLight ref={rightGoldSpotRef} position={[4.2, -1.2, 4.2]} intensity={2.6} angle={0.58} penumbra={0.95} color="#ffd074" />
      <spotLight ref={leftGoldSpotRef} position={[-2.2, 1.8, 4.4]} intensity={2.4} angle={0.58} penumbra={0.95} color="#ffcf70" />

      {/* 100% Stationary Pure #050505 Black Studio Backdrop */}
      <mesh position={[0, 0, -10]} scale={[32, 20, 1]}>
        <planeGeometry args={[1, 1]} />
        <shaderMaterial vertexShader={blackStudioBackdropVertex} fragmentShader={blackStudioBackdropFragment} depthWrite={false} />
      </mesh>

      {/* 100% Stationary Dark Satin-Obsidian Studio Tabletop + Soft Contact Shadows */}
      <mesh position={[0, -1.62, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[28, 24, 64, 64]} />
        <shaderMaterial vertexShader={blackStudioFloorVertex} fragmentShader={blackStudioFloorFragment} transparent depthWrite={false} />
      </mesh>
      <ContactShadows
        position={[0, -1.56, 0]}
        opacity={0.55}
        scale={12}
        blur={2.8}
        far={4.5}
        resolution={128}
        frames={1}
        color="#000000"
      />

      {/* Full-Width 3-Zone Financial Composition */}
      <group
        onPointerOver={() => useLandingStore.setState({ hovered: true })}
        onPointerOut={() => useLandingStore.setState({ hovered: false })}
      >
        {/* 1. Right: Brushed Platinum Payment Card */}
        <group ref={cardGroupRef}>
          <mesh geometry={cardCoreGeo}>
            <meshStandardMaterial color="#dcdfe6" metalness={0.96} roughness={0.16} envMapIntensity={1.15} />
          </mesh>
          <mesh geometry={cardFaceGeo} position={[0, 0, CARD_FACE_Z]}>
            <meshPhysicalMaterial
              map={textures.platinumColor}
              normalMap={textures.platinumNormal}
              normalScale={CARD_FRONT_NORMAL_SCALE}
              roughnessMap={textures.platinumRoughness}
              metalnessMap={textures.platinumMetalness}
              metalness={1.0}
              roughness={1.0}
              envMapIntensity={1.05}
              clearcoat={0.04}
              clearcoatRoughness={0.38}
            />
          </mesh>
          <mesh geometry={cardFaceGeo} position={[0, 0, -CARD_FACE_Z]} rotation={[0, Math.PI, 0]}>
            <meshPhysicalMaterial
              map={textures.platinumBackColor}
              normalMap={textures.platinumNormal}
              normalScale={CARD_BACK_NORMAL_SCALE}
              roughnessMap={textures.platinumRoughness}
              metalnessMap={textures.platinumMetalness}
              metalness={1.0}
              roughness={1.0}
              envMapIntensity={1.05}
              clearcoat={0.04}
              clearcoatRoughness={0.40}
            />
          </mesh>
        </group>

        {/* 2. Left Gold Pirate Coin */}
        <CoinMesh
          coinRef={leftCoinRef}
          textures={textures}
          coinFaceGeo={coinFaceGeo}
          coinRimGeo={coinRimGeo}
          coinLipGeo={coinLipGeo}
        />

        {/* 3. Right Gold Pirate Coin */}
        <CoinMesh
          coinRef={rightCoinRef}
          textures={textures}
          coinFaceGeo={coinFaceGeo}
          coinRimGeo={coinRimGeo}
          coinLipGeo={coinLipGeo}
        />

        {/* 4. Left Folded Archival Paper Invoice Sheet */}
        <mesh ref={leftInvRef} geometry={foldedInvoiceGeo}>
          <meshStandardMaterial
            color="#f3efe7"
            map={textures.invoiceColor}
            normalMap={textures.invoiceNormal}
            normalScale={PAPER_NORMAL_SCALE}
            roughnessMap={textures.invoiceRoughness}
            side={THREE.DoubleSide}
            roughness={1.0}
            metalness={0.0}
            envMapIntensity={0.28}
          />
        </mesh>

        {/* 5. Right Curved Archival Paper Invoice Sheet */}
        <mesh ref={rightInvRef} geometry={curvedInvoiceGeo}>
          <meshStandardMaterial
            color="#ede8de"
            map={textures.invoiceColor}
            normalMap={textures.invoiceNormal}
            normalScale={PAPER_NORMAL_SCALE}
            roughnessMap={textures.invoiceRoughness}
            side={THREE.DoubleSide}
            roughness={1.0}
            metalness={0.0}
            envMapIntensity={0.28}
          />
        </mesh>

        {/* 6. Left Foreground Machined Metallic Ledger Bar */}
        <mesh ref={barRef}>
          <boxGeometry args={[0.92, 0.14, 0.22]} />
          <meshStandardMaterial
            color="#a2a6b0"
            normalMap={textures.platinumNormal}
            normalScale={CARD_BACK_NORMAL_SCALE}
            roughnessMap={textures.platinumRoughness}
            metalness={0.94}
            roughness={0.28}
            envMapIntensity={1.05}
          />
        </mesh>
      </group>
    </>
  )
}
