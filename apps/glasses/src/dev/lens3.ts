import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { SAMPLES } from '@soba/glass-format/dev-samples'
import { InputFilter } from '../glasses/input'
import { Renderer } from '../glasses/renderer'

/**
 * DEVELOPMENT ONLY (lens3.html, never in the build): draws every Lens 3.0
 * template through the plugin's real Renderer, so the simulator (or a G2)
 * shows the firmware's own fonts, outlines and images. Swipe down for the
 * next template, up for the previous one.
 */
const bridge = await waitForEvenAppBridge()
let at = 0
const show = () => {
  const sample = SAMPLES[at]
  if (!sample) return
  console.info(`[lens3] ${at + 1}/${SAMPLES.length} ${sample.name}`)
  renderer.show(sample.view)
}
const renderer = new Renderer(
  bridge,
  () => ({ access: 'member', state: { paused: false, mode: 'live' } }),
  () => {},
  () => input.notifyTextUpdate(),
)
const input = new InputFilter({
  gesture: (g) => {
    if (g === 'down') at = (at + 1) % SAMPLES.length
    else if (g === 'up') at = (at - 1 + SAMPLES.length) % SAMPLES.length
    else return
    show()
  },
  menu: () => {},
  lifecycle: () => {},
})
bridge.onEvenHubEvent((event) => input.handle(event))
show()
