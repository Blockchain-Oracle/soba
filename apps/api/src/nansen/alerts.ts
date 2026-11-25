import { createHmac, timingSafeEqual } from 'node:crypto'
import { NANSEN } from '@soba/core'
import { env } from '../env'
import { nansenAlerts, nansenAvailable } from './client'

/**
 * Nansen Smart Alerts on a user's own wallet: when money moves in or out of a
 * connected Live Trust Wallet, Nansen posts to Sōba's webhook, and Sōba shows
 * it on the glasses, the website and Telegram like any other alert. These are
 * plain transfer alerts on the user's own address, not Smart Money alerts
 * (which Nansen's guide restricts). Creating and deleting alerts is free.
 */

/** Where Nansen posts: a public https origin (the production API, or a tunnel in development). */
export function webhookUrl(): string | null {
  const origin = env.NANSEN_WEBHOOK_ORIGIN ?? (env.API_ORIGIN.startsWith('https://') ? env.API_ORIGIN : null)
  return origin ? `${origin.replace(/\/$/, '')}/api/nansen-webhook` : null
}

export function walletAlertsAvailable(): boolean {
  return nansenAvailable() && Boolean(env.NANSEN_WEBHOOK_SECRET) && webhookUrl() !== null
}

/** Sōba's wallet networks → Nansen chains (mainnets only). */
export const NANSEN_CHAINS = ['ethereum', 'base', 'arbitrum', 'polygon', 'bnb'] as const

/** Start watching an address; returns Nansen's alert id, or null when it couldn't. */
export async function watchWalletAddress(address: string, label: string): Promise<string | null> {
  const url = webhookUrl()
  if (!walletAlertsAvailable() || !url || !env.NANSEN_WEBHOOK_SECRET) return null
  const created = await nansenAlerts<Record<string, unknown>>('POST', '/smart-alert', {
    name: `Sōba · ${label}`,
    type: 'common-token-transfer',
    timeWindow: 'realtime',
    channels: [{ type: 'webhook', data: { webhookUrl: url, secret: env.NANSEN_WEBHOOK_SECRET } }],
    data: {
      chains: [...NANSEN_CHAINS],
      subjects: [{ type: 'address', value: address.toLowerCase() }],
      events: ['send', 'receive'],
      usdValue: { min: NANSEN.walletAlertMinUsd },
      inclusion: {},
      exclusion: {},
    },
    isEnabled: true,
  })
  if (!created.ok) return null
  const id = created.value.id ?? (created.value.data as Record<string, unknown> | undefined)?.id
  return typeof id === 'string' ? id : null
}

export async function unwatchWalletAddress(alertId: string): Promise<void> {
  await nansenAlerts('DELETE', `/smart-alert/${encodeURIComponent(alertId)}`)
}

/** Nansen signs each delivery: X-Nansen-Signature = "sha256=" + HMAC-SHA256(raw body, secret). */
export function signatureValid(rawBody: string, header: string | undefined): boolean {
  if (!env.NANSEN_WEBHOOK_SECRET || !header) return false
  const expected = `sha256=${createHmac('sha256', env.NANSEN_WEBHOOK_SECRET).update(rawBody, 'utf8').digest('hex')}`
  const a = Buffer.from(header.trim())
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}
