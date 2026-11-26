import { AudioInputSource, type EvenAppBridge } from '@evenrealities/even_hub_sdk'
import { type MicSource, VOICE } from '@soba/core'
import type { Navigator } from '@soba/glass-format/navigator'
import type { Socket } from '@soba/glass-format/socket'

/**
 * Hold to talk, on the plugin side. The mic opens on the press, before the
 * server answers, so the first word isn't lost. Audio goes to the server as
 * binary frames, and the mic stays open a moment after release so the last
 * syllable is heard too. The plugin never sees a transcript it acts on: the
 * server sends back the words to show and, at the end, a card.
 */
export class VoiceControl {
  private how: 'hold' | 'tap' | null = null
  private closing: ReturnType<typeof setTimeout> | null = null
  /** From the phone page / website (prefs). */
  mic: MicSource = 'glasses'

  constructor(
    private readonly deps: {
      bridge: EvenAppBridge
      navigator: Navigator
      socket: () => Socket | null
    },
  ) {}

  /** How the mic was opened, while it is open. */
  get mode(): 'hold' | 'tap' | null {
    return this.how
  }

  begin(how: 'hold' | 'tap'): void {
    if (this.how || !this.deps.navigator.canTalk) return
    const socket = this.deps.socket()
    if (!socket) return
    this.how = how
    this.deps.navigator.voiceStart(how)
    const source = this.mic === 'phone' ? AudioInputSource.Phone : AudioInputSource.Glasses
    void this.deps.bridge.audioControl(true, source).catch(() => {})
    socket.send({ t: 'voice', on: true })
  }

  /** One frame from the mic (16 kHz mono 16-bit PCM). */
  audio(pcm: Uint8Array): void {
    if (this.how) this.deps.socket()?.sendBinary(pcm)
  }

  /** Release, or the tap that ends tap-to-talk: keep listening for the tail, then hand over. */
  end(): void {
    if (!this.how || this.closing) return
    this.deps.navigator.voiceHeard('thinking')
    this.closing = setTimeout(() => {
      this.closing = null
      this.closeMic()
      this.deps.socket()?.send({ t: 'voice', on: false })
    }, VOICE.tailMs)
  }

  /** Double-tap: nothing is sent, and the lens goes back to the deck. */
  cancel(): void {
    this.clearClosing()
    this.closeMic()
    this.deps.socket()?.send({ t: 'voiceCancel' })
    this.deps.navigator.voiceEnd()
  }

  /** The server finished (a card arrived), refused, or the connection dropped: the mic goes off. */
  settled(): void {
    this.clearClosing()
    this.closeMic()
  }

  private clearClosing(): void {
    if (this.closing) clearTimeout(this.closing)
    this.closing = null
  }

  private closeMic(): void {
    if (!this.how) return
    this.how = null
    void this.deps.bridge.audioControl(false).catch(() => {})
  }
}
