import {
  AudioFormat,
  CommitStrategy,
  ElevenLabsClient,
  type RealtimeConnection,
  RealtimeEvents,
} from '@elevenlabs/elevenlabs-js'
import { VOICE } from '@soba/core'
import { env } from '../env'

/**
 * Live speech-to-text for one spoken command, with ElevenLabs realtime Scribe.
 * The glasses send 16 kHz mono 16-bit PCM, which is exactly ElevenLabs'
 * pcm_16000, so frames pass straight through. Commit is manual: letting go of
 * the temple is the end of the command, so there is no guessing from silence.
 */

/** Voice works on this server: an ElevenLabs key is configured. */
export function speechAvailable(): boolean {
  return Boolean(env.ELEVENLABS_API_KEY)
}

/** Less than this much audio (0.3 s) is a slip of the finger, not a command. */
const MIN_AUDIO_BYTES = VOICE.sampleRate * 2 * 0.3

let client: ElevenLabsClient | null = null

export interface Transcriber {
  /** One frame of audio from the glasses. */
  push(pcm: Buffer): void
  /** The mic closed: commit, wait for the last words, close. Resolves with everything heard. */
  finish(): Promise<string>
  /** Drop it: nothing more is heard or sent. */
  abort(): void
}

/** ElevenLabs' limits: at most 50 terms of 20 characters each. */
export function cleanKeyterms(terms: string[]): string[] {
  const seen = new Map<string, string>()
  for (const term of terms) {
    const t = term.trim()
    if (!t || t.length > VOICE.keytermMaxChars) continue
    const key = t.toLowerCase()
    if (!seen.has(key)) seen.set(key, t)
    if (seen.size >= VOICE.maxKeyterms) break
  }
  return [...seen.values()]
}

/** Plain words for what went wrong, never the provider's raw text. */
function plainError(kind: string): string {
  switch (kind) {
    case 'auth_error':
      return 'The speech key was refused'
    case 'quota_exceeded':
    case 'rate_limited':
    case 'resource_exhausted':
    case 'queue_overflow':
      return 'Speech is busy right now'
    case 'insufficient_audio_activity':
      return 'Didn’t hear anything'
    default:
      return 'Speech didn’t work this time'
  }
}

export function openTranscriber(opts: {
  keyterms: string[]
  /** Everything heard so far, as it grows. */
  onText: (text: string) => void
  onError: (message: string) => void
}): Transcriber {
  client ??= new ElevenLabsClient({ apiKey: env.ELEVENLABS_API_KEY })
  let conn: RealtimeConnection | null = null
  let open = false
  let closed = false
  let failed = false
  let sentBytes = 0
  const pending: Buffer[] = []
  const committed: string[] = []
  let partial = ''
  let onCommitted: (() => void) | null = null
  let onOpen: (() => void) | null = null

  const heard = () => [...committed, partial].join(' ').replace(/\s+/g, ' ').trim()

  const sendNow = (pcm: Buffer) => {
    if (!conn || !open || closed) return
    try {
      conn.send({ audioBase64: pcm.toString('base64') })
      sentBytes += pcm.length
    } catch {
      // The socket closed under us; the error handler reports it.
    }
  }

  const fail = (kind: string) => {
    if (failed || closed) return
    failed = true
    opts.onError(plainError(kind))
    onCommitted?.()
  }

  const keyterms = cleanKeyterms(opts.keyterms)
  void client.speechToText.realtime
    .connect({
      modelId: VOICE.sttModel,
      audioFormat: AudioFormat.PCM_16000,
      sampleRate: VOICE.sampleRate,
      commitStrategy: CommitStrategy.MANUAL,
      languageCode: 'en',
      // "um, close half my ETH" reads better without the um, on the lens and for the reader.
      noVerbatim: true,
      ...(keyterms.length ? { keyterms } : {}),
    })
    .then((connection) => {
      conn = connection
      if (closed) {
        connection.close()
        return
      }
      connection.on(RealtimeEvents.OPEN, () => {
        open = true
        for (const pcm of pending.splice(0)) sendNow(pcm)
        onOpen?.()
      })
      connection.on(RealtimeEvents.PARTIAL_TRANSCRIPT, (data) => {
        partial = data.text ?? ''
        opts.onText(heard())
      })
      connection.on(RealtimeEvents.COMMITTED_TRANSCRIPT, (data) => {
        if (data.text?.trim()) committed.push(data.text.trim())
        partial = ''
        opts.onText(heard())
        onCommitted?.()
      })
      connection.on(RealtimeEvents.ERROR, (error) => {
        const kind = 'message_type' in error ? error.message_type : 'socket'
        console.warn(
          `[voice] speech error: ${kind} ${'error' in error ? String(error.error).slice(0, 120) : ''}`,
        )
        fail(kind)
      })
      connection.on(RealtimeEvents.AUTH_ERROR, () => fail('auth_error'))
      connection.on(RealtimeEvents.QUOTA_EXCEEDED, () => fail('quota_exceeded'))
      connection.on(RealtimeEvents.CLOSE, () => {
        open = false
        onCommitted?.()
      })
    })
    .catch((error) => {
      console.warn(`[voice] couldn’t open speech: ${String(error).slice(0, 160)}`)
      fail('socket')
    })

  const close = () => {
    if (closed) return
    closed = true
    pending.length = 0
    try {
      conn?.close()
    } catch {
      // already closed
    }
  }

  return {
    push(pcm) {
      if (closed || failed) return
      if (open) sendNow(pcm)
      else pending.push(pcm)
    },

    async finish() {
      if (closed) return heard()
      // Still connecting: give it a moment to open and send what was buffered.
      if (!open && !failed) {
        await new Promise<void>((resolve) => {
          onOpen = resolve
          setTimeout(resolve, VOICE.transcriptWaitMs)
        })
      }
      if (failed || !open || sentBytes < MIN_AUDIO_BYTES) {
        const text = heard()
        close()
        return text
      }
      await new Promise<void>((resolve) => {
        onCommitted = resolve
        setTimeout(resolve, VOICE.transcriptWaitMs)
        try {
          conn?.commit()
        } catch {
          resolve()
        }
      })
      const text = heard()
      close()
      return text
    },

    abort: close,
  }
}

/** The website's mic: a whole recorded clip, at most this long and this large. */
export const CLIP = { model: 'scribe_v2', maxBytes: 2_000_000 } as const

/**
 * A whole recorded clip (Ask Sōba's mic on the website), with ElevenLabs Scribe
 * v2, primed with the user's own coins and apps like the glasses' live speech.
 */
export async function transcribeClip(
  audio: Blob,
  keyterms: string[],
): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
  client ??= new ElevenLabsClient({ apiKey: env.ELEVENLABS_API_KEY })
  try {
    const result = await client.speechToText.convert({
      modelId: CLIP.model,
      file: audio,
      tagAudioEvents: false,
      noVerbatim: true,
      keyterms: cleanKeyterms(keyterms),
    })
    const text = 'text' in result && typeof result.text === 'string' ? result.text.trim() : ''
    return text ? { ok: true, text } : { ok: false, reason: 'Didn’t hear anything' }
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode
    console.warn(`[stt] clip failed: ${String(error).slice(0, 160)}`)
    return {
      ok: false,
      reason:
        status === 401
          ? 'The speech key was refused'
          : status === 429
            ? 'Speech is busy right now'
            : 'Speech didn’t work this time',
    }
  }
}
