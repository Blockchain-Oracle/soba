'use client'

import { Environment, Lightformer, useGLTF } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import type { GlassView } from '@soba/core'
import type { MotionValue } from 'motion/react'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useHudTexture } from '@/components/glasses/hud-texture'

/**
 * The film's 3D pair (plan R7, Part B): the Blender G2-style pair
 * (public/models/g2.glb) on a transparent canvas over the film's video. One
 * camera, three places, never a cut:
 *
 * - `worn` 0: the pair as an object on the render stage, three-quarter.
 * - `worn` 1 with `zoom` 0: through the lens. The camera sits just behind the
 *   wearer's right lens, its rim running down the right edge of the screen.
 * - `zoom` 1: full view. The camera eases up to the glass until the rim leaves
 *   the frame and Sōba floats in the world, the way Even films the G2.
 *
 * The display shows Lens 3.0's real frame (`useHudTexture` paints the same
 * frame plan the glasses get) as light added to the world.
 */

const MODEL = '/models/g2.glb'
useGLTF.preload(MODEL)

/** Worn, Sōba lights the wearer's right display (hud_L in the model's space). */
const WORN_DISPLAY = 'hud_L'
const TABLE_DISPLAY = 'hud_R'
const DISPLAY_X = -0.0371

/** Camera poses, in metres around the pair (glTF space: +Z out of the front of the glasses). */
const OBJECT = { angle: 0.36, radius: 0.31, y: 0.03, fov: 30 }
/** Through the right lens: a little inboard of its centre, so its outer rim runs down the screen's right edge. */
const THROUGH = { x: DISPLAY_X * 0.62, radius: 0.062, y: 0.006, fov: 62 }
/** Full view: right behind the display, close enough that the rim is outside the frame. */
const FULL = { x: DISPLAY_X * 1.1, radius: 0.04, y: 0.0, fov: 56 }
/**
 * Phones upright: the horizontal view is narrow, so the display's whole width has to fit. The
 * camera sits a little toward the nose and aims back at the display: the outer rim, nearer than
 * the display, slides off its right edge instead of covering the end of every line.
 */
const PHONE = { throughRadius: 0.084, fullRadius: 0.07, fov: 72, inboard: 0.72 }

const ease = (t: number) => t * t * (3 - 2 * t)
const clamp01 = (t: number) => THREE.MathUtils.clamp(t, 0, 1)

function useMaterials() {
  return useMemo(
    () => ({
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
      // Clear glass: a faint tint and its reflections, so the world reads through it.
      lens: new THREE.MeshPhysicalMaterial({
        color: '#dcefe5',
        roughness: 0.03,
        metalness: 0,
        transparent: true,
        opacity: 0.08,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        envMapIntensity: 1.4,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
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

/** The dim lines over a daylit street: the G2's own dark green would vanish there. */
const FILM_DIM = '#6ccf98'

function Pair({
  view,
  worn,
  zoom,
  daylight,
  night,
  phone,
}: {
  view: GlassView | null
  worn: MotionValue<number>
  zoom: MotionValue<number>
  daylight: MotionValue<number>
  /** The chapter is at night: the lens glows more (passed in, so it changes with the chapter, not after it). */
  night: boolean
  phone: boolean
}) {
  const { scene } = useGLTF(MODEL)
  const materials = useMaterials()
  const screen = useHudTexture(view, [], FILM_DIM, night)
  const { camera, size } = useThree()
  const smooth = useRef({ worn: worn.get(), zoom: zoom.get(), daylight: daylight.get(), behind: false })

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
        // Worn, the image floats a little way out and reads larger; still inside the lens.
        if (name === WORN_DISPLAY) mesh.scale.multiplyScalar(1.3)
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
    s.worn = THREE.MathUtils.damp(s.worn, worn.get(), 4, delta)
    s.zoom = THREE.MathUtils.damp(s.zoom, zoom.get(), 3, delta)
    s.daylight = THREE.MathUtils.damp(s.daylight, daylight.get(), 3, delta)
    const w = ease(clamp01(s.worn))
    const z = ease(clamp01(s.zoom))
    const aspect = size.width / Math.max(size.height, 1)

    // The worn pose: through the lens, eased to full view. A phone held upright sees a narrow slice,
    // so there the camera centres on the display and stays far enough back for its whole width.
    const phoneRadius = THREE.MathUtils.lerp(PHONE.throughRadius, PHONE.fullRadius, z)
    const phoneX = DISPLAY_X * PHONE.inboard
    const worn3 = phone
      ? {
          x: phoneX,
          // Where to look (at z = 1 m ahead) so the display sits in the middle of the screen.
          aim: phoneX + (DISPLAY_X - phoneX) * ((1 + phoneRadius) / phoneRadius),
          radius: phoneRadius,
          y: THREE.MathUtils.lerp(THROUGH.y, FULL.y, z),
          fov: PHONE.fov,
        }
      : (() => {
          const x = THREE.MathUtils.lerp(THROUGH.x, FULL.x, z)
          return {
            x,
            aim: x,
            radius: THREE.MathUtils.lerp(THROUGH.radius, FULL.radius, z),
            y: THREE.MathUtils.lerp(THROUGH.y, FULL.y, z),
            fov: THREE.MathUtils.lerp(THROUGH.fov, FULL.fov, z),
          }
        })()
    // On the table, far enough that the whole pair fits any screen shape.
    const objectRadius = Math.max(
      OBJECT.radius,
      0.19 / (2 * Math.tan(THREE.MathUtils.degToRad(OBJECT.fov / 2)) * aspect),
    )
    const angle = THREE.MathUtils.lerp(OBJECT.angle, Math.PI, w)
    // The radius closes late: the camera swings round the outside before slipping in behind.
    const radius = THREE.MathUtils.lerp(objectRadius, worn3.radius, ease(clamp01((w - 0.15) / 0.85)))
    const t = state.clock.elapsedTime
    // A breath of life on the table; a person's slight sway when worn.
    const sway = (1 - w) * 0.004 * Math.sin(t * 0.6) + w * 0.0006 * Math.sin(t * 0.9)
    camera.position.set(
      Math.sin(angle) * radius + worn3.x * w,
      THREE.MathUtils.lerp(OBJECT.y, worn3.y, w) + sway,
      Math.cos(angle) * radius,
    )
    camera.lookAt(
      new THREE.Vector3(worn3.aim * w, 0.004, THREE.MathUtils.lerp(-0.02, 1, ease(clamp01((w - 0.5) / 0.5)))),
    )
    const cam = camera as THREE.PerspectiveCamera
    const fov = THREE.MathUtils.lerp(OBJECT.fov, worn3.fov, w)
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
      const wornDisplay = pair.displays[WORN_DISPLAY]
      const table = pair.displays[TABLE_DISPLAY]
      if (wornDisplay) wornDisplay.visible = behind
      if (table) table.visible = !behind
    }
    // Light added to the world: strong enough to read by day, glowing at night.
    materials.display.color.setScalar(1.05 + 0.35 * (1 - s.daylight))
  })

  return <primitive object={pair.root} />
}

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

export default function FilmCanvas({
  view,
  worn,
  zoom,
  daylight,
  night,
  active,
  phone,
  onReady,
}: {
  view: GlassView | null
  worn: MotionValue<number>
  zoom: MotionValue<number>
  daylight: MotionValue<number>
  night: boolean
  /** False while the film is off-screen: no frames are drawn. */
  active: boolean
  phone: boolean
  onReady?: () => void
}) {
  return (
    <Canvas
      frameloop={active ? 'always' : 'never'}
      dpr={phone ? [1, 1.5] : [1, 1.75]}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
      camera={{ fov: OBJECT.fov, near: 0.004, far: 20, position: [0.14, 0.03, 0.36] }}
      onCreated={() => onReady?.()}
      aria-hidden
    >
      <Lights daylight={daylight} />
      <Pair view={view} worn={worn} zoom={zoom} daylight={daylight} night={night} phone={phone} />
    </Canvas>
  )
}
