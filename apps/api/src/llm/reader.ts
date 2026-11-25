import OpenAI from 'openai'
import { zodTextFormat } from 'openai/helpers/zod'
import type { z } from 'zod'
import { env } from '../env'

/**
 * The one model behind Sōba's two readers: Telegram calls into trade tickets,
 * and spoken commands into questions, actions and alerts. OpenAI's Responses
 * API with structured outputs, so every answer has the schema's exact shape;
 * plain code checks the values after. Nothing is stored at OpenAI (`store:
 * false`): Sōba keeps only the parsed result, as the consent says.
 */

/** OpenAI's most efficient model: image input and structured outputs, $0.10 / $0.50 per 1M tokens. */
export const READER_MODEL = 'gpt-6-luna'

/** Room for the answer and any reasoning before it. */
const MAX_OUTPUT_TOKENS = 2_000

let client: OpenAI | null = null

/** Reading works on this server: an OpenAI key is configured. */
export function readerAvailable(): boolean {
  return Boolean(env.OPENAI_API_KEY)
}

/** `quota`: the OpenAI account behind the key has no API credit (a ChatGPT plan doesn't include any). */
export type ReadFailure = 'unset' | 'refused' | 'busy' | 'quota' | 'network' | 'auth' | 'failed'

/** OpenAI answers 429 both for "slow down" and for "no credit left"; only the first is worth retrying. */
const outOfCredit = (error: InstanceType<typeof OpenAI.APIError>) =>
  error.type === 'insufficient_quota' ||
  error.code === 'insufficient_quota' ||
  error.code === 'credit_balance_exhausted'
export type ReadOutcome<T> = { ok: true; value: T } | { ok: false; failure: ReadFailure }

export async function readStructured<S extends z.ZodType>(input: {
  /** Names the schema for OpenAI ("ticket", "intent"). */
  name: string
  schema: S
  instructions: string
  text: string
  /** A picture with the text (a screenshot of a call), as base64. */
  image?: { data: string; mediaType: string }
  /** 'none' when someone is waiting on the lens; 'low' for reading calls. */
  effort: 'none' | 'low'
  /** OpenAI's fast tier (twice the price, up to 2.5x quicker): for voice, where a person waits. */
  fast?: boolean
  timeoutMs: number
}): Promise<ReadOutcome<z.infer<S>>> {
  if (!env.OPENAI_API_KEY) return { ok: false, failure: 'unset' }
  client ??= new OpenAI({ apiKey: env.OPENAI_API_KEY, maxRetries: 1 })
  try {
    const response = await client.responses.parse(
      {
        model: READER_MODEL,
        instructions: input.instructions,
        input: input.image
          ? [
              {
                role: 'user',
                content: [
                  { type: 'input_text', text: input.text },
                  {
                    type: 'input_image',
                    detail: 'auto',
                    image_url: `data:${input.image.mediaType};base64,${input.image.data}`,
                  },
                ],
              },
            ]
          : input.text,
        text: { format: zodTextFormat(input.schema, input.name) },
        reasoning: { effort: input.effort },
        max_output_tokens: MAX_OUTPUT_TOKENS,
        store: false,
        ...(input.fast ? { service_tier: 'fast' as const } : {}),
      },
      { timeout: input.timeoutMs },
    )
    const parsed = response.output_parsed as z.infer<S> | null
    if (parsed === null || parsed === undefined) {
      const refused = response.output.some(
        (item) => item.type === 'message' && item.content.some((part) => part.type === 'refusal'),
      )
      return { ok: false, failure: refused ? 'refused' : 'failed' }
    }
    return { ok: true, value: parsed }
  } catch (error) {
    if (error instanceof OpenAI.AuthenticationError || error instanceof OpenAI.PermissionDeniedError) {
      console.warn(`[reader] the OpenAI key was refused (${input.name})`)
      return { ok: false, failure: 'auth' }
    }
    if (error instanceof OpenAI.RateLimitError && outOfCredit(error)) {
      console.warn('[reader] the OpenAI account has no API credit left (platform.openai.com → Billing)')
      return { ok: false, failure: 'quota' }
    }
    if (error instanceof OpenAI.RateLimitError || error instanceof OpenAI.InternalServerError) {
      return { ok: false, failure: 'busy' }
    }
    if (error instanceof OpenAI.APIConnectionError) return { ok: false, failure: 'network' }
    console.warn(`[reader] ${input.name} failed: ${String(error).slice(0, 160)}`)
    return { ok: false, failure: 'failed' }
  }
}
