'use client'

import { Canvas, useFrame, useThree } from '@react-three/fiber'
import type { GlassView } from '@soba/core'
import type { MotionValue } from 'motion/react'
import { useCallback, useRef, useState } from 'react'
import * as THREE from 'three'
import {
  CompileFirst,
  GlassesModel,
  Glow,
  HUD_H,
  HUD_W,
  LENS_X,
  StudioLights,
  sweepGlint,
  useGlassesMaterials,
} from '@/components/glasses/glasses-model'

/**
 * The landing hero: scroll turns the glasses to face you, then moves the
 * camera into the right lens until the display fills the screen.
 */

const FOV = 32
const TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
/** Hinge to hinge, plus a little air, so the whole frame fits a portrait screen. */
const GLASSES_SPAN = 5.1

function ScrollRig({
  view,
  progress,
  lit,
}: {
  view: GlassView | null
  progress: MotionValue<number>
  lit: boolean
}) {
  const group = useRef<THREE.Group>(null)
  const materials = useGlassesMaterials(view, [], lit)
  const { camera, pointer, size } = useThree()
  const narrow = size.width < 768

  // Camera distances come from the screen's shape, not fixed numbers: the
  // frame must fit a tall phone as well as a wide monitor.
  const aspect = size.width / Math.max(size.height, 1)
  const visibleHeight = (z: number) => 2 * z * TAN_HALF_FOV
  const startZ = Math.max(9, GLASSES_SPAN / (2 * TAN_HALF_FOV * aspect))
  // End of the dive: the whole display readable, sitting in the top 70%
  // so the closing line underneath never covers it.
  const endZ = Math.max(
    (HUD_W * 1.06) / (2 * TAN_HALF_FOV * aspect),
    (HUD_H * 1.06) / (2 * TAN_HALF_FOV * 0.7),
  )
  const endDrop = visibleHeight(endZ) * 0.15
  const startLift = narrow ? visibleHeight(startZ) * 0.23 : 0.15

  const smooth = useRef(0)
  useFrame((state, delta) => {
    const g = group.current
    if (!g) return
    smooth.current = THREE.MathUtils.damp(smooth.current, progress.get(), 6, delta)
    const p = smooth.current
    // 0 → 0.55: turn to face you; 0.55 → 1: fly into the right lens.
    const turn = THREE.MathUtils.smoothstep(p, 0, 0.55)
    const dive = THREE.MathUtils.smoothstep(p, 0.55, 1)
    const t = state.clock.elapsedTime
    sweepGlint(materials.glint, t, 6.5)
    g.rotation.y = THREE.MathUtils.lerp(narrow ? -0.3 : -0.62, 0, turn) + pointer.x * 0.06 * (1 - dive)
    g.rotation.x =
      THREE.MathUtils.lerp(0.14, 0, turn) - pointer.y * 0.04 * (1 - dive) + Math.sin(t * 0.8) * 0.012
    g.position.x = THREE.MathUtils.lerp(narrow ? 0 : 1.6, 0, turn)
    g.position.y = THREE.MathUtils.lerp(startLift, 0, turn) + Math.sin(t * 1.1) * 0.03 * (1 - dive)
    const drop = THREE.MathUtils.lerp(0, endDrop, dive)
    camera.position.set(
      THREE.MathUtils.lerp(0, LENS_X, dive),
      THREE.MathUtils.lerp(0.2, -drop, dive),
      THREE.MathUtils.lerp(startZ, endZ, dive),
    )
    camera.lookAt(THREE.MathUtils.lerp(0, LENS_X, dive), -drop, 0)
  })

  return (
    <group ref={group}>
      <GlassesModel materials={materials} />
    </group>
  )
}

export default function GlassesScene({
  view,
  progress,
  active = true,
}: {
  view: GlassView | null
  progress: MotionValue<number>
  /** False while the hero is off-screen: no frames are drawn. */
  active?: boolean
}) {
  const phone = typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches
  const [compiled, setCompiled] = useState(false)
  const ready = useCallback(() => setCompiled(true), [])
  return (
    <Canvas
      frameloop={active && compiled ? 'always' : 'never'}
      dpr={phone ? [1, 1.5] : [1, 1.75]}
      camera={{ position: [0, 0.2, 9], fov: FOV, near: 0.1, far: 80 }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      aria-hidden
    >
      <StudioLights reflections={!phone} />
      <CompileFirst onReady={ready} />
      <ScrollRig view={view} progress={progress} lit={phone} />
      {/* Phones skip the bloom pass: the display draws its own glow. */}
      {!phone && <Glow />}
    </Canvas>
  )
}
