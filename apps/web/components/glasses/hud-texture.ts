'use client'

import type { GlassView } from '@soba/core'
import { frameOf, lensMeasure } from '@soba/glass-format/frame'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { SCENE } from '@/components/glasses/scene-palette'
import { paintFrame } from '@/components/lens/draw-frame'

/** The G2's light: one green, at three strengths. */
export const PHOSPHOR = SCENE.phosphor
const PHOSPHOR_DIM = SCENE.phosphorDim

/**
 * Draws a GlassView the way the G2 does: green light on black, 2:1, from the
 * very frame plan the glasses get (Lens 3.0). With no view, the `empty` lines
 * are drawn dim and centred (offline, waiting). Every 3D scene that shows the
 * display draws it with this one texture, so they all read the same.
 */
export function useHudTexture(
  view: GlassView | null,
  empty: string[],
  /**
   * The colour of the dim lines. The G2's own is dark; over a bright photograph (the landing's
   * day) additive light that dark vanishes, so a scene may lift it: any colour but the default lifts.
   */
  dim: string = PHOSPHOR_DIM,
  /** After dusk the light blooms: every lit line glows wider (the landing's night). */
  night = false,
) {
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
    const paint = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      if (view) {
        paintFrame(ctx, frameOf(view, lensMeasure), {
          scale: canvas.width / 576,
          lift: dim === PHOSPHOR_DIM ? 0 : 0.25,
          glow: night ? 12 : 3,
        })
      } else {
        const lines = emptyKey ? emptyKey.split('\n') : []
        ctx.textAlign = 'center'
        ctx.textBaseline = 'top'
        ctx.fillStyle = dim
        ctx.font = `400 46px ${getComputedStyle(document.body).fontFamily || 'sans-serif'}`
        const top = canvas.height / 2 - (lines.length * 70) / 2
        lines.forEach((text, i) => {
          ctx.fillText(text, canvas.width / 2, top + i * 70)
        })
      }
      texture.needsUpdate = true
    }
    paint()
    void document.fonts?.ready.then(paint)
  }, [view, emptyKey, canvas, texture, dim, night])

  return texture
}
