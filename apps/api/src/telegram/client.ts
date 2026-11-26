import { autoRetry } from '@grammyjs/auto-retry'
import { apiThrottler } from '@grammyjs/transformer-throttler'
import { Bot } from 'grammy'
import { env } from '../env'

// Replies, notices and edits share one limiter. Every retry passes through it.
let client: Bot | null = null

export function telegramClient(): Bot | null {
  if (!env.TELEGRAM_BOT_TOKEN) return null
  if (!client) {
    client = new Bot(env.TELEGRAM_BOT_TOKEN)
    client.api.config.use(
      apiThrottler(),
      autoRetry({ maxRetryAttempts: 2, maxDelaySeconds: 5, rethrowHttpErrors: true }),
    )
  }
  return client
}
