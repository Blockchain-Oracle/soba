import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { type Card, LENS_ICON, PICTURE } from '@soba/core'
import { drawPicture, imageSlots, sparkText } from '@soba/glass-format/pictures'
import { alertView } from '@soba/glass-format/screens'
import { alertCard } from '../cards/alerts'
import { liquidationEta } from './lens-chart'

describe('Home sparkline', () => {
  it('climbs from the lowest glyph to the highest for a rising hour', () => {
    const rising = sparkText({
      closes: Array.from({ length: 60 }, (_, i) => 100 + i),
      levels: [],
      span: '1h',
      unit: 'usd',
    })
    assert.equal([...rising].length, 8)
    assert.equal([...rising][0], '▁')
    assert.equal([...rising][7], '█')
  })

  it('stays one flat glyph for a bet that only ticks 98c to 99c', () => {
    const flat = sparkText({
      closes: Array.from({ length: 24 }, (_, i) => (i % 3 ? 0.98 : 0.99)),
      levels: [],
      span: '24h',
      unit: 'cents',
    })
    assert.ok(new Set(flat).size <= 2, flat)
  })
})

describe('alert icon', () => {
  const card: Card = alertCard({
    title: 'Hyperliquid',
    lines: ['ETH long 25x liq 4% away', 'mark 1,650'],
    summary: 'x',
    icon: 'warning',
  })

  it('goes beside the first two lines where images can be drawn, and nowhere else', () => {
    const withImages = alertView(card, 0, { now: 0, connected: true, pictures: true })
    assert.equal(withImages.icon, 'warning')
    assert.deepEqual(imageSlots(withImages), [
      { x: LENS_ICON.x, y: LENS_ICON.y, width: LENS_ICON.size, height: LENS_ICON.size },
    ])
    const textOnly = alertView(card, 0, { now: 0, connected: true })
    assert.equal(textOnly.icon, undefined)
  })
})

/** Lens 2.0 pictures (plan §R5.4): the numbers behind the chart, and the tiles it becomes. */

describe('chart numbers', () => {
  it('estimates the time to liquidation only when the price clearly heads there', () => {
    // A long losing 2 a minute, 40 above its liquidation: about 20 minutes.
    const falling = Array.from({ length: 15 }, (_, i) => 1000 - i * 2)
    assert.equal(liquidationEta(falling, 'long', 972, 932), '~20 min')
    // The same price moving away from a short's liquidation: nothing to say.
    assert.equal(liquidationEta(falling, 'short', 972, 1100), null)
    // Noise with no direction: nothing to say.
    const noise = Array.from({ length: 15 }, (_, i) => 1000 + (i % 2 ? 5 : -5))
    assert.equal(liquidationEta(noise, 'long', 1000, 900), null)
  })
})

describe('chart picture', () => {
  /** Rows of the 576×128 band with any ink in them (both tiles side by side). */
  const litRows = (tiles: ReturnType<typeof drawPicture>, fromX: number) => {
    const rows = new Set<number>()
    for (const t of tiles)
      for (let y = 0; y < t.height; y++)
        for (let x = 0; x < t.width; x++)
          if (t.x + x >= fromX && (t.fb.data[y * t.width + x] ?? 0) > 0) rows.add(y)
    return rows
  }

  it('draws the line into two tiles the glasses accept, with ink', () => {
    const tiles = drawPicture({
      closes: Array.from({ length: 60 }, (_, i) => 1700 + Math.sin(i / 4) * 10),
      levels: [
        { label: 'entry', price: 2304 },
        { label: 'liq', price: 1977 },
      ],
      span: '1h',
      caption: 'liq 17% away',
      unit: 'usd',
    })
    assert.equal(tiles.length, 2)
    for (const t of tiles) {
      assert.ok(t.width <= 288 && t.height <= 144, "tile within the SDK's limit")
      assert.equal(t.y, PICTURE.top)
    }
    assert.ok(tiles.reduce((n, t) => n + t.fb.data.filter((v) => v > 0).length, 0) > 200)
  })

  it('keeps a bet trading 98c to 99c flat instead of blowing 1c up into swings', () => {
    const tiles = drawPicture({
      closes: Array.from({ length: 24 }, (_, i) => (i % 3 ? 0.98 : 0.99)),
      levels: [],
      span: '24h',
      unit: 'cents',
    })
    // Below the caption row, the line covers a sliver of the band's height.
    const rows = [...litRows(tiles, 0)].filter((y) => y > 14)
    assert.ok(rows.length > 0 && Math.max(...rows) - Math.min(...rows) < PICTURE.height / 4)
  })
})
