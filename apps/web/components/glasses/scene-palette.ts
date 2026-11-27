/**
 * The 3D scenes' colours. WebGL materials and lights take real colour values,
 * not CSS variables, so this is the one file the design lint lets name them.
 * The G2's display is one green at a few strengths; the frame stays near
 * black so the light reads.
 */
export const SCENE = {
  /** The G2's light, full and dim. */
  phosphor: '#7dffb4',
  /** The same green as numbers, for drawing the lens's pixels on a canvas. */
  phosphorRgb: [125, 255, 180] as const,
  phosphorDim: '#3d9b6b',
  /** The frame: lit for phones (no reflection map), glossy with reflections. */
  frameLit: '#22262a',
  frameGloss: '#16181a',
  /** The lens tint. */
  glass: '#9fd8bd',
  background: '#000000',
  keyLight: '#ffffff',
  /** The green rim lights and their reflection strip. */
  rim: '#34d59a',
  /** Sky and ground for the phones' simple light. */
  sky: '#d8efe6',
  ground: '#020403',
} as const
