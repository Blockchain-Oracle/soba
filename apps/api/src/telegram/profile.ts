import { iconSvg } from '@soba/brand'
import { type Api, InputFile } from 'grammy'
import type { BotCommand, BotFullInfo } from 'grammy/types'
import { svgPng } from './render/draw'

/**
 * How the bot presents itself in Telegram: its photo (the Sōba mark), the
 * command menu in private chats (one per panel), the text in an empty chat and
 * on its profile, and guest mode (Bot API 10.5), which lets anyone tag the bot
 * under a call in a group it isn't a member of. Kept in code so every server,
 * and a new bot token, is set up the same way. Only what differs is written.
 */

const COMMANDS: BotCommand[] = [
  { command: 'start', description: 'Your Sōba home' },
  { command: 'calls', description: 'Calls waiting, and how your callers did' },
  { command: 'open', description: 'What’s open now' },
  { command: 'today', description: 'Your day in one picture' },
  { command: 'money', description: 'Add money to an app' },
  { command: 'settings', description: 'What I send you' },
  { command: 'help', description: 'How to send me calls' },
  { command: 'privacy', description: 'What I read, and turning it off' },
]

/** Shown in an empty chat, under "What can this bot do?" (512 characters at most). */
const DESCRIPTION = [
  'Sōba puts your trading on Even G2 glasses. Here in Telegram: your home, your day in a picture, add money, and trading calls.',
  'Forward me a call: it reaches your glasses, and you can copy it there or here. Nothing trades without your yes.',
].join('\n\n')

/** On the profile page and when the bot is shared (120 characters at most). */
const SHORT_DESCRIPTION = 'Your Sōba trading, calls and alerts, next to your Even G2 glasses.'

const PRIVATE_CHATS = { type: 'all_private_chats' } as const

const sameCommands = (a: readonly BotCommand[], b: readonly BotCommand[]) =>
  a.length === b.length &&
  a.every((c, i) => c.command === b[i]?.command && c.description === b[i]?.description)

/** Bring the bot's Telegram settings in line; returns what changed. */
export async function syncBotProfile(api: Api, me: BotFullInfo): Promise<string[]> {
  const [commands, { description }, { short_description }, photos] = await Promise.all([
    api.getMyCommands({ scope: PRIVATE_CHATS }),
    api.getMyDescription(),
    api.getMyShortDescription(),
    api.getUserProfilePhotos(me.id, { limit: 1 }),
  ])
  const changed: string[] = []
  if (!me.supports_guest_queries) {
    await api.setMySettings({ supports_guest_queries: true })
    changed.push('guest mode on')
  }
  if (!sameCommands(commands, COMMANDS)) {
    await api.setMyCommands(COMMANDS, { scope: PRIVATE_CHATS })
    changed.push('commands')
  }
  if (description !== DESCRIPTION) {
    await api.setMyDescription(DESCRIPTION)
    changed.push('description')
  }
  if (short_description !== SHORT_DESCRIPTION) {
    await api.setMyShortDescription(SHORT_DESCRIPTION)
    changed.push('short description')
  }
  // The mark as the bot's photo, once: Telegram crops it to a circle, so the square plate.
  if (photos.total_count === 0) {
    const photo = await svgPng(iconSvg({ rounded: false, title: false }), 640)
    await api.setMyProfilePhoto({ type: 'static', photo: new InputFile(photo, 'soba.png') })
    changed.push('profile photo')
  }
  return changed
}
