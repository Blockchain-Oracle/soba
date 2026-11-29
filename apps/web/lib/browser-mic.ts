/**
 * The website's microphone for the glasses: audio as the G2 sends it, 16 kHz
 * mono 16-bit little-endian PCM, in 100 ms frames, so the server's voice
 * session (live caption, then the read-back) can't tell the two apart.
 * The browser resamples (an AudioContext at 16 kHz); an AudioWorklet turns
 * floats into PCM off the main thread.
 */

/** Samples per frame: 100 ms at 16 kHz. */
const FRAME = 1600
const RATE = 16_000

const WORKLET = `
class SobaPcm extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Int16Array(${FRAME}); this.n = 0 }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0]
    if (ch) for (let i = 0; i < ch.length; i++) {
      const s = Math.max(-1, Math.min(1, ch[i]))
      this.buf[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.buffer.slice(0)); this.n = 0 }
    }
    return true
  }
}
registerProcessor('soba-pcm', SobaPcm)
`

export type MicFailure = 'denied' | 'unavailable'

/** Open the mic and stream frames until the returned stop() is called. */
export async function openMic(onFrame: (pcm: Uint8Array) => void): Promise<() => void> {
  if (!navigator.mediaDevices?.getUserMedia)
    throw Object.assign(new Error('No microphone'), { kind: 'unavailable' })
  const stream = await navigator.mediaDevices
    .getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
    .catch((error: unknown) => {
      const denied =
        error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError')
      throw Object.assign(new Error('Microphone refused'), { kind: denied ? 'denied' : 'unavailable' })
    })
  const context = new AudioContext({ sampleRate: RATE })
  const release = () => {
    for (const track of stream.getTracks()) track.stop()
    void context.close().catch(() => {})
  }
  let source: MediaStreamAudioSourceNode
  let node: AudioWorkletNode
  try {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))
    await context.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url))
    source = context.createMediaStreamSource(stream)
    node = new AudioWorkletNode(context, 'soba-pcm')
  } catch {
    // The mic was granted but the audio graph failed: never leave the track (and its light) on.
    release()
    throw Object.assign(new Error('Microphone unavailable'), { kind: 'unavailable' })
  }
  node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => onFrame(new Uint8Array(e.data))
  source.connect(node)
  return () => {
    node.port.onmessage = null
    source.disconnect()
    node.disconnect()
    release()
  }
}

export const micFailureOf = (error: unknown): MicFailure =>
  (error as { kind?: MicFailure } | null)?.kind === 'denied' ? 'denied' : 'unavailable'
