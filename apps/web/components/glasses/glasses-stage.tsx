'use client'

import { Canvas, useFrame, useThree } from '@react-three/fiber'
import type { GlassView } from '@soba/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import {
  CompileFirst,
  GlassesModel,
  Glow,
  LENS_X,
  PHOSPHOR,
  StudioLights,
  sweepGlint,
  useGlassesMaterials,
} from '@/components/glasses/glasses-model'

export type StagePose = 'lens' | 'pair'

export interface GlassesStageProps {
  view: GlassView | null
  /** Drawn dim in the middle of the lens when there is no view. */
  empty?: string[]
  /**
   * `lens`: a close three-quarter view of the right lens, so its text stays
   * readable. `pair`: turned to face you, both lenses, seams lit.
   */
  pose?: StagePose
  /** Bump it to shake the glasses "no" (a wrong code). */
  shake?: number
  /** False while the stage is off-screen: no frames are drawn. */
  active?: boolean
  /** Called once the glasses are compiled and drawn: the page can swap its stand-in for them. */
  onReady?: () => void
}

const FOV = 30
const TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
/** How far the glasses are turned in the close view: the right lens comes forward. */
const LENS_YAW = -0.42

/** The pointer anywhere on the page, -1…1, so the glasses look towards it. */
function useWindowPointer() {
  const pointer = useRef({ x: 0, y: 0 })
  useEffect(() => {
    const move = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1
      pointer.current.y = -((e.clientY / window.innerHeight) * 2 - 1)
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => window.removeEventListener('pointermove', move)
  }, [])
  return pointer
}

function StageRig({
  view,
  empty = [],
  pose = 'lens',
  shake = 0,
  lit = false,
}: GlassesStageProps & { lit?: boolean }) {
  const group = useRef<THREE.Group>(null)
  const materials = useGlassesMaterials(view, empty, lit)
  const { camera, size } = useThree()
  const pointer = useWindowPointer()

  const look = useRef({ x: 0, y: 0 })
  const flash = useRef(0)
  const shakeAt = useRef(Number.NEGATIVE_INFINITY)
  const paired = useRef(pose === 'pair' ? 1 : 0)
  const glintAt = useRef(Number.NEGATIVE_INFINITY)

  // Every change on the display is a refresh: the lens flashes, like the G2 redrawing.
  useEffect(() => {
    if (view) flash.current = Math.max(flash.current, 0.7)
  }, [view])
  useEffect(() => {
    if (shake) shakeAt.current = performance.now() / 1000
  }, [shake])
  useEffect(() => {
    if (pose !== 'pair') return
    flash.current = 1.6
    glintAt.current = -1 // start a sweep on the next frame
  }, [pose])

  const aspect = size.width / Math.max(size.height, 1)
  const fit = (width: number, height: number) =>
    Math.max(width / (2 * TAN_HALF_FOV * aspect), height / (2 * TAN_HALF_FOV))
  // Phones look straight into the lens (the rim may crop) so the code stays legible;
  // wider stages show the bridge and the other lens too.
  const narrow = size.width < 520
  const closeDistance = narrow ? fit(1.95, 1.15) : fit(2.75, 1.7)
  const towardBridge = narrow ? 0.12 : 0.35
  const pairDistance = fit(5.0, 2.3)

  useFrame((state, delta) => {
    const g = group.current
    if (!g) return
    const t = state.clock.elapsedTime
    paired.current = THREE.MathUtils.damp(paired.current, pose === 'pair' ? 1 : 0, 2.4, delta)
    const p = paired.current
    look.current.x = THREE.MathUtils.damp(look.current.x, pointer.current.x, 3, delta)
    look.current.y = THREE.MathUtils.damp(look.current.y, pointer.current.y, 3, delta)

    const since = performance.now() / 1000 - shakeAt.current
    const shakeX = since < 0.55 ? Math.sin(since * 44) * 0.08 * (1 - since / 0.55) : 0
    const yaw = THREE.MathUtils.lerp(LENS_YAW, 0, p)
    g.rotation.y = yaw + look.current.x * 0.14
    g.rotation.x = -look.current.y * 0.08 + Math.sin(t * 0.7) * 0.015
    g.position.set(shakeX, Math.sin(t * 1.1) * 0.035, 0)

    if (glintAt.current === -1) glintAt.current = t
    sweepGlint(materials.glint, t, 5.5, glintAt.current)
    flash.current = THREE.MathUtils.damp(flash.current, 0, 4, delta)
    materials.hud.color.setScalar(1 + p * 0.2 + flash.current * 1.4)
    materials.seam.color.set(PHOSPHOR).multiplyScalar(1 + flash.current * 3 + p * 1.5)

    // Close on the right lens (a little towards the bridge), or back for the pair.
    const lensX = LENS_X * Math.cos(yaw)
    const lensZ = -LENS_X * Math.sin(yaw)
    const lookX = THREE.MathUtils.lerp(lensX - towardBridge, 0, p)
    const lookZ = THREE.MathUtils.lerp(lensZ, 0, p)
    camera.position.set(
      lookX + THREE.MathUtils.lerp(0.25, 0, p),
      0.18,
      lookZ + THREE.MathUtils.lerp(closeDistance, pairDistance, p),
    )
    camera.lookAt(lookX, -0.02, lookZ)
  })

  return (
    <group ref={group}>
      <GlassesModel materials={materials} />
    </group>
  )
}

/** The glasses on a dark stage, showing a GlassView live. Loaded only where WebGL is available. */
export default function GlassesStage({ active = true, onReady, ...props }: GlassesStageProps) {
  const phone = typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
  const [compiled, setCompiled] = useState(false)
  const ready = useCallback(() => {
    setCompiled(true)
    onReady?.()
  }, [onReady])
  return (
    <Canvas
      frameloop={active && compiled ? 'always' : 'never'}
      dpr={phone ? [1, 1.5] : [1, 1.75]}
      camera={{ position: [0, 0.2, 6], fov: FOV, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      aria-hidden
    >
      <StudioLights reflections={!phone} />
      <CompileFirst onReady={ready} />
      <StageRig {...props} lit={phone} />
      {!phone && <Glow />}
    </Canvas>
  )
}
