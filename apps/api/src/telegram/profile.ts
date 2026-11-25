import type { Api } from 'grammy'
import type { BotCommand, UserFromGetMe } from 'grammy/types'

/**
 * How the bot presents itself in Telegram: the command menu in private chats,
 * the text in an empty chat and on its profile, and guest mode (Bot API 10.5),
 * which lets anyone tag the bot under a call in a group it isn't a member of.
 * Kept in code so every server, and a new bot token, is set up the same way.
 * Only what differs is written.
 */

const COMMANDS: BotCommand[] = [
  { command: 'start', description: 'Link your Sōba account' },
  { command: 'help', description: 'Three ways to send me calls' },
  { command: 'privacy', description: 'What I read, and turn call reading on or off' },
]

/** Shown in an empty chat, under "What can this bot do?" (512 characters at most). */
const DESCRIPTION = [
  'I put trading calls on your Sōba glasses.',
  'Forward me a call, tag me under one in a group, or add me to your channel. Each call shows up on your glasses with a Copy button, and I keep my message here up to date: copied, first target, stop.',
  'OpenAI reads each call; only the trade details are kept. Nothing trades unless you tap on your glasses.',
].join('\n\n')

/** On the profile page and when the bot is shared (120 characters at most). */
const SHORT_DESCRIPTION =
  'Trading calls from Telegram, straight to your Sōba glasses. Nothing trades unless you tap.'

const PRIVATE_CHATS = { type: 'all_private_chats' } as const

/** setMySettings came with Bot API 10.5, after grammY 1.46; grammY's raw API sends any method. */
type SettingsApi = { setMySettings(payload: { supports_guest_queries: boolean }): Promise<true> }

const sameCommands = (a: readonly BotCommand[], b: readonly BotCommand[]) =>
  a.length === b.length &&
  a.every((c, i) => c.command === b[i]?.command && c.description === b[i]?.description)

/** Bring the bot's Telegram settings in line; returns what changed. */
export async function syncBotProfile(api: Api, me: UserFromGetMe): Promise<string[]> {
  const [commands, { description }, { short_description }] = await Promise.all([
    api.getMyCommands({ scope: PRIVATE_CHATS }),
    api.getMyDescription(),
    api.getMyShortDescription(),
  ])
  const changed: string[] = []
  if (!me.supports_guest_queries) {
    await (api.raw as unknown as SettingsApi).setMySettings({ supports_guest_queries: true })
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
  return changed
}
