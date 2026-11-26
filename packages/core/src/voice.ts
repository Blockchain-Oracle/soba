import { z } from 'zod'

/**
 * Hold to talk on the glasses. While the temple is held, the mic streams to the
 * server, ElevenLabs writes the words live, and on release OpenAI turns them
 * into a question, an action or an alert. Voice only fills the ticket: a tap
 * on the read-back sends it.
 */
export const VOICE = {
  /** ElevenLabs realtime Scribe: the most accurate live model. */
  sttModel: 'scribe_v3_live',
  /** The glasses' mic (and ElevenLabs' pcm_16000): 16 kHz, mono, 16-bit little-endian. */
  sampleRate: 16_000,
  /** Keep the mic open this long after release, so the last syllable isn't cut. */
  tailMs: 300,
  /** Nobody holds a command this long: stop on our own (also ends a tap-to-talk left open). */
  maxListenMs: 20_000,
  /** How long to wait for the final words after release. */
  transcriptWaitMs: 5_000,
  /** A spoken trade waits this long for its tap, then it's gone. */
  ticketTtlMs: 2 * 60_000,
  /** Spoken amounts (margin, buying more) above this are refused. */
  maxUsd: 1_000,
  /** ElevenLabs keyterm limits: the user's coins and apps help it hear tickers. */
  maxKeyterms: 50,
  keytermMaxChars: 20,
  /** The live caption on the lens is resent at most this often. */
  captionEveryMs: 250,
  /** The largest audio frame accepted from the plugin (one second). */
  maxFrameBytes: 32_000,
  /** Spoken commands per pair of glasses per minute (speech and the reader both cost money). */
  perMinute: 6,
  /** The sandbox's typed commands: the longest accepted, and how many all guests get an hour. */
  typedMaxChars: 200,
  guestsPerHour: 400,
  /** The lens shows the end of the caption, this many characters. */
  captionChars: 96,
} as const

/** Which microphone voice uses: the glasses' own, or the phone's (quieter rooms, or a headset). */
export const MicSourceSchema = z.enum(['glasses', 'phone'])
export type MicSource = z.infer<typeof MicSourceSchema>

export const VoiceSettingsSchema = z.object({ mic: MicSourceSchema })
export type VoiceSettings = z.infer<typeof VoiceSettingsSchema>

/** Where a spoken command stands, for the lens: listening (with the words so far) or working it out. */
export const VoiceStateSchema = z.enum(['listening', 'thinking', 'off'])
export type VoiceState = z.infer<typeof VoiceStateSchema>
