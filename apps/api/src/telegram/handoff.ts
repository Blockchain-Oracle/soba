import { VENUES } from '@soba/core'
import { InlineKeyboard } from 'grammy'
import { env } from '../env'
import { liveFor } from '../live/user-live'
import { html, send } from './api'
import { depositFor, sendPicture } from './panels'
import { type DepositData, depositCard } from './render/cards'
import { linkForUser } from './repo'

/** The words under a deposit card: what to send, where, the address to copy, and the arrival promise. */
export function depositCaption(data: DepositData): string {
  return [
    `📥 <b>Send ${html(data.coin)} on ${html(data.network)}</b> to your ${html(VENUES[data.venue].name)}`,
    `<code>${html(data.address)}</code>`,
    data.tag ? `Tag / memo: <code>${html(data.tag)}</code>` : '',
    html(data.note),
    'I’ll tell you here when it arrives.',
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * An app's deposit address sent to the owner's Telegram (the lens's "Send it
 * to Telegram"): the card with its QR, the address to copy, and the arrival
 * watch started, as the bot's own Add money does.
 */
export async function sendDepositToTelegram(
  userId: string,
  connectionId: string,
  net: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const link = await linkForUser(userId).catch(() => null)
  if (!link) return { ok: false, error: 'Telegram isn’t linked' }
  const found = await depositFor(userId, connectionId, net)
  if ('error' in found) return { ok: false, error: found.error }
  const sent = await sendPicture(
    link.chatId,
    depositCard(found.data, found.mode),
    depositCaption(found.data),
    new InlineKeyboard().copyText('📋 Copy address', found.data.address),
  )
  if (!sent) return { ok: false, error: 'Telegram didn’t take it. Try again' }
  liveFor(userId).watchArrival(connectionId)
  return { ok: true }
}

/**
 * A won bet's claim, handed to the phone (the lens's "Send the claim link to
 * Telegram"): claiming needs the owner's own wallet, so the button opens the
 * app's Claim tab on the website, where that wallet signs it.
 */
export async function sendClaimToTelegram(
  userId: string,
  claim: { app: string; usd: string; venue: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const link = await linkForUser(userId).catch(() => null)
  if (!link) return { ok: false, error: 'Telegram isn’t linked' }
  const web = env.WEB_ORIGIN.replace(/\/$/, '')
  const sent = await send(
    link.chatId,
    [
      `🏆 <b>${html(claim.usd)} won on ${html(claim.app)}</b>`,
      'Claim it with your own wallet: it opens on Sōba.',
    ].join('\n'),
    new InlineKeyboard().url('Claim on Sōba ↗', `${web}/app/${claim.venue}?tab=claim`),
  )
  return sent ? { ok: true } : { ok: false, error: 'Telegram didn’t take it. Try again' }
}
