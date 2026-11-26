'use client'

import { Environment, Lightformer, useGLTF } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import type { GlassView } from '@soba/core'
import type { MotionValue } from 'motion/react'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useHudTexture } from '@/components/glasses/hud-texture'

/**
 * The day's 3D stage (plan §R5.7): the G2-style pair from Blender
 * (scripts/glasses/g2_model.py, exported as public/models/g2.glb), drawn on a
 * transparent canvas over the scene plates.
 *
 * `worn` moves the camera: at 0 the pair is the object on the table, three-
 * quarter like Abu's render; at 1 you're wearing them, looking out through the
 * frame at the day with Sōba lit in the right lens. `daylight` sets the light
 * on the frame and how strongly the lens shows against the world (the G2's
 * display is light added to what you see: faint at noon, bright at night).
 */

const MODEL = '/models/g2.glb'
useGLTF.preload(MODEL)

/**
 * The G2 has a display in each lens. Worn, Sōba lights the wearer's right one (hud_L in the
 * model's space); on the table, the one on the viewer's right, clear of the far temple.
 */
const WORN_DISPLAY = 'hud_L'
const TABLE_DISPLAY = 'hud_R'
const WORN_DISPLAY_SCALE = 1.3
const DISPLAY_X = -0.0371

/** Camera poses, in metres around the pair (glTF space: +Z out of the front of the glasses). */
const OBJECT = { angle: 0.36, radius: 0.33, y: 0.034, fov: 30 }
/** On the table the pair sits beside the copy: right of it on wide screens, under it on phones. */
const BESIDE = { x: -0.062, y: 0.004 }
const UNDER = { x: 0, y: 0.03 }
/** On a stage of its own (the sandbox): in the middle. */
const CENTRE = { x: 0, y: 0 }
const WORN = { angle: Math.PI, radius: 0.095, y: 0.004, fov: 50 }

const ease = (t: number) => t * t * (3 - 2 * t)

function useDayMaterials() {
  return useMemo(
    () => ({
      // Black acetate: deep, glossy, with a clear coat that catches the room.
      acetate: new THREE.MeshPhysicalMaterial({
        color: '#0a0c0c',
        roughness: 0.26,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.15,
      }),
      hinge: new THREE.MeshStandardMaterial({
        color: '#a3a8a6',
        metalness: 1,
        roughness: 0.26,
        envMapIntensity: 1.2,
      }),
      // Clear glass over the page behind: a faint tint and its reflections, nothing more.
      lens: new THREE.MeshPhysicalMaterial({
        color: '#dcefe5',
        roughness: 0.03,
        metalness: 0,
        transparent: true,
        opacity: 0.1,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.6,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      // The display: light added to the world, never a dark box.
      display: new THREE.MeshBasicMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    }),
    [],
  )
}

function Pair({
  view,
  worn,
  daylight,
  phone,
  night,
  centered,
}: {
  view: GlassView | null
  worn: MotionValue<number>
  daylight: MotionValue<number>
  phone: boolean
  night: boolean
  centered: boolean
}) {
  const { scene } = useGLTF(MODEL)
  const materials = useDayMaterials()
  // Its dim lines drawn brighter than the G2's: over a daylit street, the device's dark green vanishes.
  const screen = useHudTexture(view, [], LANDING_DIM, night)
  const { camera, size } = useThree()
  const smooth = useRef({ worn: worn.get(), daylight: daylight.get(), behind: false })

  // glTF UVs run top-down: the canvas must not be flipped again.
  useEffect(() => {
    screen.flipY = false
    screen.wrapS = THREE.RepeatWrapping
    screen.needsUpdate = true
    materials.display.map = screen
    materials.display.needsUpdate = true
  }, [screen, materials])

  const pair = useMemo(() => {
    const root = scene.clone(true)
    const displays: Record<string, THREE.Mesh> = {}
    root.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const name = mesh.name
      if (name.startsWith('hud_')) {
        mesh.material = materials.display
        mesh.visible = name === TABLE_DISPLAY
        mesh.renderOrder = 3
        // Worn, the screen reads larger, as the G2's image floats a little way out; still inside the lens.
        // (Multiply: the compressed model keeps its dequantisation in each part's own scale.)
        if (name === WORN_DISPLAY) mesh.scale.multiplyScalar(WORN_DISPLAY_SCALE)
        displays[name] = mesh
      } else if (name.startsWith('Lens')) {
        mesh.material = materials.lens
        mesh.renderOrder = 2
      } else if (name.startsWith('Hinge')) {
        mesh.material = materials.hinge
      } else {
        mesh.material = materials.acetate
      }
    })
    return { root, displays }
  }, [scene, materials])

  useFrame((state, delta) => {
    const s = smooth.current
    s.worn = THREE.MathUtils.damp(s.worn, worn.get(), 5, delta)
    s.daylight = THREE.MathUtils.damp(s.daylight, daylight.get(), 3, delta)
    const w = ease(THREE.MathUtils.clamp(s.worn, 0, 1))
    const aspect = size.width / Math.max(size.height, 1)

    // Far enough on the table that the whole pair fits any screen shape.
    const objectRadius = Math.max(
      OBJECT.radius,
      0.19 / (2 * Math.tan(THREE.MathUtils.degToRad(OBJECT.fov / 2)) * aspect),
    )
    // Worn on a phone, the right lens fills the screen; on wider screens both lenses frame the view.
    const wornX = phone ? DISPLAY_X : 0
    const angle = THREE.MathUtils.lerp(OBJECT.angle, WORN.angle, w)
    // The radius closes late, so the camera swings round the outside before slipping in behind.
    const radius = THREE.MathUtils.lerp(
      objectRadius,
      WORN.radius,
      ease(THREE.MathUtils.clamp((w - 0.15) / 0.85, 0, 1)),
    )
    const t = state.clock.elapsedTime
    const breathe = (1 - w) * 0.004
    // Pan (camera and target together) so the pair on the table clears the copy; gone once worn.
    const pan = centered ? CENTRE : aspect > 1.15 ? BESIDE : UNDER
    const panX = pan.x * (1 - w)
    const panY = pan.y * (1 - w)
    camera.position.set(
      Math.sin(angle) * radius + wornX * w + panX,
      THREE.MathUtils.lerp(OBJECT.y, WORN.y, w) + Math.sin(t * 0.6) * breathe + panY,
      Math.cos(angle) * radius,
    )
    const look = new THREE.Vector3(
      wornX * w + panX,
      0.004 + panY,
      THREE.MathUtils.lerp(-0.02, 1, ease(THREE.MathUtils.clamp((w - 0.5) / 0.5, 0, 1))),
    )
    camera.lookAt(look)
    const cam = camera as THREE.PerspectiveCamera
    const fov = THREE.MathUtils.lerp(OBJECT.fov, phone ? WORN.fov + 14 : WORN.fov, w)
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov
      cam.updateProjectionMatrix()
    }

    // From behind, the display reads the right way round.
    const behind = camera.position.z < 0
    if (behind !== s.behind) {
      s.behind = behind
      screen.repeat.x = behind ? -1 : 1
      screen.offset.x = behind ? 1 : 0
      const worn = pair.displays[WORN_DISPLAY]
      const table = pair.displays[TABLE_DISPLAY]
      if (worn) worn.visible = behind
      if (table) table.visible = !behind
    }
    // Light added to the world: strong enough to read by day, glowing at night.
    materials.display.color.setScalar(1 + 0.35 * (1 - s.daylight))
  })

  return <primitive object={pair.root} />
}

/** The dim lines on the landing's lens: legible light over a bright photograph. */
const LANDING_DIM = '#6ccf98'

function Lights({ daylight }: { daylight: MotionValue<number> }) {
  const key = useRef<THREE.DirectionalLight>(null)
  const ambient = useRef<THREE.AmbientLight>(null)
  const dusk = useMemo(() => new THREE.Color('#ffc58f'), [])
  const noon = useMemo(() => new THREE.Color('#f3fbf6'), [])
  useFrame(() => {
    const d = daylight.get()
    if (key.current) {
      key.current.intensity = 0.5 + 2.2 * d
      key.current.color.copy(dusk).lerp(noon, d)
    }
    if (ambient.current) ambient.current.intensity = 0.08 + 0.35 * d
  })
  return (
    <>
      <ambientLight ref={ambient} color="#cfe2d8" />
      <directionalLight ref={key} position={[-0.6, 0.9, 0.8]} />
      {/* Soft studio panels, only for what the frame and lenses reflect. */}
      <Environment resolution={256} frames={1}>
        <Lightformer
          form="rect"
          intensity={2.2}
          color="#f3fbf6"
          position={[0, 2.2, 1.2]}
          scale={[4, 1.2, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.9}
          color="#a8e6be"
          position={[-2.4, 0.4, 0.6]}
          scale={[1, 3, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.6}
          color="#e3f1e9"
          position={[2.4, 0.2, -0.8]}
          scale={[1, 3, 1]}
        />
      </Environment>
    </>
  )
}

export default function DayCanvas({
  view,
  worn,
  daylight,
  active,
  phone,
  night = false,
  centered = false,
  onReady,
}: {
  view: GlassView | null
  worn: MotionValue<number>
  daylight: MotionValue<number>
  /** After dusk: the lens's light blooms. */
  night?: boolean
  /** The pair in the middle of its own stage, not beside the landing's copy. */
  centered?: boolean
  /** False while the story is off-screen: no frames are drawn. */
  active: boolean
  phone: boolean
  onReady?: () => void
}) {
  return (
    <Canvas
      frameloop={active ? 'always' : 'never'}
      dpr={phone ? [1, 1.5] : [1, 1.75]}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
      camera={{ fov: OBJECT.fov, near: 0.004, far: 20, position: [0.14, 0.034, 0.38] }}
      onCreated={() => onReady?.()}
      aria-hidden
    >
      <Lights daylight={daylight} />
      <Pair view={view} worn={worn} daylight={daylight} phone={phone} night={night} centered={centered} />
    </Canvas>
  )
}
