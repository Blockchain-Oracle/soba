/**
 * Lens 3.0's frame plans (plan R7): what goes on the G2's page, for the
 * glasses (SDK containers) and the website (a canvas) alike.
 */
export {
  type Border,
  type Box,
  CAPTURE_ID,
  classicFrame,
  type FrameImage,
  type FrameText,
  HEADER_ID,
  type LensFrame,
  LINE_BOX,
  PAD,
  textOnlyView,
} from './frame'
export {
  awayLayout,
  detailLayout,
  frameLayout,
  homeLayout,
  listLayout,
  reviewLayout,
  venueOf,
  voiceLayout,
  withLayout,
} from './lens3-screens'
export { lensMeasure, type Measure } from './measure'
export { frameOf, stripSlot } from './templates'
