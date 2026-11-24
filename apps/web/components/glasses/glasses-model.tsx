'use client'

import { Environment, Lightformer, RoundedBox } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing'
import type { GlassView } from '@soba/core'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

/**
 * A pair of smart glasses built in code (no model file): superellipse rims, a
 * bridge, temples thickened where the electronics live, tinted lenses, and the
 * G2 display drawn onto both lenses. Shared by the landing hero (scroll) and the
 * stage used in the app (typing, live mirror), so both show the same glasses.
 */

export const LENS_X = 1.2
export const RIM_A = 1.08
const RIM_B = 0.8
const RIM_WIDTH = 0.1
export const HUD_W = 1.62
export const HUD_H = 0.81

export const PHOSPHOR = '#7dffb4'
const PHOSPHOR_DIM = '#3d9b6b'
const PHOSPHOR_NORMAL = 'rgba(125,255,180,0.85)'

function superellipse(a: number, b: number, n: number, segments = 96): THREE.Vector2[] {
  const points: THREE.Vector2[] = []
  for (let i = 0; i < segments; i++) {
    const t = (i / segments) * Math.PI * 2
    const c = Math.cos(t)
    const s = Math.sin(t)
    points.push(
      new THREE.Vector2(a * Math.sign(c) * Math.abs(c) ** (2 / n), b * Math.sign(s) * Math.abs(s) ** (2 / n)),
    )
  }
  return points
}

/**
 * Draws a GlassView the way the G2 does: green light on black, 2:1. With no
 * view, the `empty` lines are drawn dim and centred (offline, waiting).
 */
function useHudTexture(view: GlassView | null, empty: string[]) {
  const canvas = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 1152
    c.height = 576
    return c
  }, [])
  const texture = useMemo(() => {
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    return t
  }, [canvas])

  const emptyKey = empty.join('\n')
  useEffect(() => {
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const family = getComputedStyle(document.body).fontFamily || 'sans-serif'
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.textBaseline = 'top'
    ctx.font = `400 50px ${family}`
    const pad = 56
    const line = 82
    const draw = (
      text: string,
      x: number,
      y: number,
      color: string,
      align: CanvasTextAlign = 'left',
      glow = false,
    ) => {
      ctx.textAlign = align
      ctx.fillStyle = color
      ctx.shadowColor = glow ? PHOSPHOR : 'transparent'
      ctx.shadowBlur = glow ? 9 : 0
      ctx.fillText(text, x, y)
    }
    if (!view) {
      const lines = emptyKey ? emptyKey.split('\n') : []
      const top = canvas.height / 2 - (lines.length * line) / 2 + 12
      lines.forEach((text, i) => {
        draw(text, canvas.width / 2, top + i * line, PHOSPHOR_DIM, 'center')
      })
      texture.needsUpdate = true
      return
    }
    draw(view.headerLeft, pad, pad, PHOSPHOR_DIM)
    draw(view.headerRight, canvas.width - pad, pad, PHOSPHOR_DIM, 'right')
    view.body.forEach((l, i) => {
      const color = l.tone === 'dim' ? PHOSPHOR_DIM : l.tone === 'normal' ? PHOSPHOR_NORMAL : PHOSPHOR
      draw(l.text, pad, pad + line * (1.35 + i), color, 'left', l.tone === 'bright')
    })
    draw(view.hint, pad, canvas.height - pad - 52, PHOSPHOR_DIM)
    texture.needsUpdate = true
  }, [view, emptyKey, canvas, texture])

  return texture
}

export interface GlassesMaterials {
  frame: THREE.MeshStandardMaterial
  glass: THREE.MeshStandardMaterial
  hud: THREE.MeshBasicMaterial
  seam: THREE.MeshBasicMaterial
  /** A band of light that sweeps across the glass; move it with `sweepGlint`. */
  glint: THREE.ShaderMaterial
}

const GLINT_FROM = -2.4
const GLINT_TO = 2.4
const GLINT_SECONDS = 1.3

/**
 * Places the glint: a sweep starts every `period` seconds, or at `startedAt`
 * (a link, a reveal) when that is more recent.
 */
export function sweepGlint(
  glint: THREE.ShaderMaterial,
  time: number,
  period = 6,
  startedAt = Number.NEGATIVE_INFINITY,
) {
  const since = time - startedAt
  const local = since >= 0 && since < GLINT_SECONDS ? since : time % period
  const k = local / GLINT_SECONDS
  const uniform = glint.uniforms.uSweep
  if (uniform) uniform.value = k <= 1 ? THREE.MathUtils.lerp(GLINT_FROM, GLINT_TO, k) : 99
}

/** The materials, exposed so a scene can brighten the display or the seams (a keystroke, a link). */
export function useGlassesMaterials(
  view: GlassView | null,
  empty: string[] = [],
  /** No reflection map (phones): a less metallic frame that direct light can shape. */
  lit = false,
): GlassesMaterials {
  const map = useHudTexture(view, empty)
  const frame = useMemo(
    () =>
      new THREE.MeshStandardMaterial(
        lit
          ? { color: '#22262a', metalness: 0.2, roughness: 0.42 }
          : { color: '#16181a', metalness: 0.55, roughness: 0.32 },
      ),
    [lit],
  )
  const glass = useMemo(
    () =>
      // Standard, not physical: clearcoat compiles a much larger shader for a glint we draw ourselves.
      new THREE.MeshStandardMaterial({
        color: '#9fd8bd',
        transparent: true,
        opacity: 0.16,
        roughness: 0.05,
        metalness: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    [],
  )
  const hud = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [map],
  )
  const seam = useMemo(() => new THREE.MeshBasicMaterial({ color: PHOSPHOR, toneMapped: false }), [])
  const glint = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uSweep: { value: 99 }, uStrength: { value: 0.13 } },
        vertexShader: `
          varying vec2 vP;
          void main() {
            vP = position.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        // A slanted bright band with a thin echo behind it, like light crossing curved glass.
        fragmentShader: `
          uniform float uSweep;
          uniform float uStrength;
          varying vec2 vP;
          void main() {
            float d = (vP.x + vP.y * 0.55) - uSweep;
            float band = exp(-d * d * 42.0) + 0.5 * exp(-(d + 0.16) * (d + 0.16) * 260.0);
            gl_FragColor = vec4(vec3(0.82, 1.0, 0.9) * band * uStrength, 1.0);
          }`,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  )
  return { frame, glass, hud, seam, glint }
}

/** The glasses themselves, centred on the bridge, facing +z. Wrap in a group to move them. */
export function GlassesModel({ materials }: { materials: GlassesMaterials }) {
  const { frame, glass, hud, seam, glint } = materials
  const rim = useMemo(() => {
    const outer = new THREE.Shape(superellipse(RIM_A, RIM_B, 3.4))
    outer.holes.push(new THREE.Path(superellipse(RIM_A - RIM_WIDTH, RIM_B - RIM_WIDTH, 3.4).reverse()))
    const geometry = new THREE.ExtrudeGeometry(outer, {
      depth: 0.1,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 3,
      curveSegments: 48,
    })
    geometry.translate(0, 0, -0.05)
    return geometry
  }, [])
  const lens = useMemo(
    () => new THREE.ShapeGeometry(new THREE.Shape(superellipse(RIM_A - RIM_WIDTH, RIM_B - RIM_WIDTH, 3.4))),
    [],
  )
  const bridge = useMemo(() => {
    const inner = LENS_X - RIM_A + 0.02
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-inner, 0.32, 0),
      new THREE.Vector3(0, 0.46, 0.04),
      new THREE.Vector3(inner, 0.32, 0),
    ])
    return new THREE.TubeGeometry(curve, 32, 0.055, 12, false)
  }, [])

  return (
    <>
      {[-LENS_X, LENS_X].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh geometry={rim} material={frame} />
          <mesh geometry={lens} material={glass} position={[0, 0, 0.005]} />
          <mesh geometry={lens} material={glint} position={[0, 0, 0.012]} />
          {/* The display floats just inside each lens, as the G2 projects it. */}
          <mesh position={[0, -0.02, 0.03]} material={hud}>
            <planeGeometry args={[HUD_W, HUD_H]} />
          </mesh>
        </group>
      ))}
      <mesh geometry={bridge} material={frame} />
      {[-1, 1].map((side) => (
        <group
          key={side}
          position={[side * (LENS_X + RIM_A - 0.02), 0.34, -0.05]}
          rotation={[0, side * 0.06, 0]}
        >
          {/* hinge block holding the electronics */}
          <RoundedBox args={[0.16, 0.26, 1.5]} radius={0.06} position={[0, 0, -0.75]} material={frame} />
          <RoundedBox args={[0.1, 0.16, 2.8]} radius={0.05} position={[0, 0, -2.85]} material={frame} />
          {/* ear tip, bent down */}
          <RoundedBox
            args={[0.1, 0.16, 1.1]}
            radius={0.05}
            position={[0, -0.28, -4.55]}
            rotation={[0.5, 0, 0]}
            material={frame}
          />
          {/* a thin phosphor seam along the temple: the product's own signal */}
          <mesh position={[side * 0.081, 0.02, -1.0]} material={seam}>
            <boxGeometry args={[0.004, 0.02, 1.1]} />
          </mesh>
        </group>
      ))}
    </>
  )
}

/** Light behaves like light, the object stays dark: a key light, green rim lights, soft reflections. */
export function StudioLights({ reflections = true }: { reflections?: boolean }) {
  return (
    <>
      <color attach="background" args={['#000000']} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[4, 5, 6]} intensity={1.6} color="#ffffff" />
      <pointLight position={[-4, 1.5, -3]} intensity={60} color="#34d59a" distance={14} />
      <pointLight position={[5, -1, -2]} intensity={25} color="#7dffb4" distance={12} />
      {/* Soft reflections on the frame; phones skip them (they render a cubemap on mount). */}
      {!reflections && <hemisphereLight args={['#d8efe6', '#020403', 0.9]} />}
      {reflections && (
        <Environment resolution={128}>
          <Lightformer form="rect" intensity={2.5} position={[0, 4, 4]} scale={[8, 1.2, 1]} />
          <Lightformer form="rect" intensity={1.2} color="#34d59a" position={[-6, 0, -2]} scale={[1, 6, 1]} />
          <Lightformer form="rect" intensity={0.8} position={[6, 1, 2]} scale={[1, 4, 1]} />
        </Environment>
      )}
    </>
  )
}

/** Phosphor bloom on the display and seams; a vignette to sink the edges. */
export function Glow() {
  return (
    <EffectComposer>
      <Bloom mipmapBlur luminanceThreshold={0.25} intensity={1.1} radius={0.6} />
      <Vignette eskil={false} offset={0.25} darkness={0.7} />
    </EffectComposer>
  )
}

/**
 * Compiles every shader in the scene before the first frame, in parallel where
 * the browser supports it (KHR_parallel_shader_compile), instead of stalling
 * the page on the first render. Calls `onReady` when done.
 */
export function CompileFirst({ onReady }: { onReady: () => void }) {
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    let live = true
    gl.compileAsync(scene, camera)
      .catch(() => undefined)
      .then(() => {
        if (live) onReady()
      })
    return () => {
      live = false
    }
  }, [gl, scene, camera, onReady])
  return null
}
