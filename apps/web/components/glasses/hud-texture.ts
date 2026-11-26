'use client'

import { DISPLAY, type GlassView, LENS_ICON, PICTURE } from '@soba/core'
import { lensImages, tileRgba } from '@soba/glass-format/pictures'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { SCENE } from '@/components/glasses/scene-palette'

/** The G2's light: one green, at three strengths. */
export const PHOSPHOR = SCENE.phosphor
export const PHOSPHOR_DIM = SCENE.phosphorDim
const PHOSPHOR_NORMAL = 'rgba(125,255,180,0.85)'

/**
 * Draws a GlassView the way the G2 does: green light on black, 2:1. With no
 * view, the `empty` lines are drawn dim and centred (offline, waiting). Every
 * 3D scene that shows the display draws it with this one texture, so they all
 * read the same.
 */
export function useHudTexture(
  view: GlassView | null,
  empty: string[],
  /**
   * The colour of the dim lines (header, hint, dim body). The G2's own is dark; over a bright
   * photograph (the landing's day) additive light that dark vanishes, so a scene may lift it.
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
    const family = getComputedStyle(document.body).fontFamily || 'sans-serif'
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.textBaseline = 'top'
    ctx.font = `400 50px ${family}`
    const pad = 56
    // Header, up to four body lines and the hint fit the 2:1 frame with clear air between them.
    const line = 74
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
      ctx.shadowBlur = glow ? (night ? 26 : 9) : 0
      ctx.fillText(text, x, y)
    }
    if (!view) {
      const lines = emptyKey ? emptyKey.split('\n') : []
      const top = canvas.height / 2 - (lines.length * line) / 2 + 12
      lines.forEach((text, i) => {
        draw(text, canvas.width / 2, top + i * line, dim, 'center')
      })
      texture.needsUpdate = true
      return
    }
    // An alert's icon (2× the lens's 48 px) sits at the right of the first two lines; they stop short of it.
    const iconSize = LENS_ICON.size * 2
    const clip = (text: string, max: number) => {
      let out = text
      while (out && ctx.measureText(out).width > max) out = out.slice(0, -1)
      return out
    }
    draw(view.headerLeft, pad, pad, dim)
    draw(view.headerRight, canvas.width - pad, pad, dim, 'right')
    view.body.forEach((l, i) => {
      const color = l.tone === 'dim' ? dim : l.tone === 'normal' ? PHOSPHOR_NORMAL : PHOSPHOR
      const text = view.icon && i < 2 ? clip(l.text, canvas.width - pad * 2 - iconSize - 24) : l.text
      const lit = l.tone === 'bright' || (night && l.tone === 'normal')
      draw(text, pad, pad + line * (1.25 + i), color, 'left', lit)
      if (l.trail) draw(l.trail, canvas.width - pad, pad + line * (1.25 + i), color, 'right', lit)
    })
    draw(view.hint, pad, canvas.height - pad - 52, dim)
    // Images: the glasses' own tiles. Detail's chart fills the band under the first two lines.
    const tiles = lensImages(view)
    if (tiles.length) {
      const sheet = document.createElement('canvas')
      sheet.width = DISPLAY.width
      sheet.height = DISPLAY.height
      const sheetCtx = sheet.getContext('2d')
      if (sheetCtx) {
        for (const tile of tiles) {
          sheetCtx.putImageData(new ImageData(tileRgba(tile), tile.width, tile.height), tile.x, tile.y)
        }
        ctx.imageSmoothingEnabled = false
        if (view.picture) {
          const top = pad + line * 3.25
          const band = [0, PICTURE.top, PICTURE.width, PICTURE.height] as const
          ctx.drawImage(sheet, ...band, 0, top, canvas.width, canvas.height - pad - 60 - top)
        } else if (view.icon) {
          const top = pad + line * 1.25 + (line * 2 - iconSize) / 2
          const icon = [LENS_ICON.x, LENS_ICON.y, LENS_ICON.size, LENS_ICON.size] as const
          ctx.drawImage(sheet, ...icon, canvas.width - pad - iconSize, top, iconSize, iconSize)
        }
      }
    }
    texture.needsUpdate = true
  }, [view, emptyKey, canvas, texture, dim, night])

  return texture
}
