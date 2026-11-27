import assert from 'node:assert/strict'
import { after, it, mock } from 'node:test'
import { db } from '../db/client'
import { env } from '../env'
import { edit, send } from './api'
import { getBot } from './bot'
import { telegramClient } from './client'
import { telegramNotice } from './notify'

const originalToken = env.TELEGRAM_BOT_TOKEN
env.TELEGRAM_BOT_TOKEN = '123456:local-test-only'
after(() => {
  env.TELEGRAM_BOT_TOKEN = originalToken
  mock.restoreAll()
})

let link: { chatId: string; alerts: boolean; receipts: boolean } | null = null
mock.method(db, 'select', () => {
  const query = { from: () => query, where: () => query, limit: async () => (link ? [link] : []) }
  return query as never
})
const calls: { method: string; payload: Record<string, unknown> }[] = []
let response: 'sent' | 'refused' | 'unknown' = 'sent'
const client = telegramClient()!
// Terminal in-memory transport: these tests never send anything to Telegram.
client.api.config.use(async (_previous, method, payload) => {
  calls.push({ method, payload: payload as unknown as Record<string, unknown> })
  if (method === 'getMe')
    return { ok: true, result: { id: 1, is_bot: true, first_name: 'Test', username: 'soba_test' } } as never
  if (response === 'unknown') throw new Error('local simulated connection loss')
  if (response === 'refused')
    return { ok: false, error_code: 403, description: 'local simulated blocked bot' } as never
  return { ok: true, result: { message_id: 1 } } as never
})

it('reports unlinked, muted, rejected and uncertain notices separately from confirmed delivery', async () => {
  const notice = () => telegramNotice('local', 'alert', { title: 'Test', text: ['No trade'] })
  assert.equal(await notice(), 'not-sent')
  link = { chatId: '1', alerts: false, receipts: true }
  assert.equal(await notice(), 'not-sent')
  assert.equal(calls.length, 0)
  link.alerts = true
  response = 'refused'
  assert.equal(await notice(), 'not-sent')
  response = 'unknown'
  assert.equal(await notice(), 'unconfirmed')
  response = 'sent'
  assert.equal(await notice(), 'sent')
})

it('background sends and update replies share the configured bot; settlement explicitly removes buttons', async () => {
  response = 'sent'
  const bot = getBot()!
  assert.equal(bot, client)
  await bot.init()
  await send('1', 'Background notice')
  await bot.handleUpdate({
    update_id: 1,
    message: {
      message_id: 2,
      date: 1,
      chat: { id: 1, type: 'private', first_name: 'Test' },
      from: { id: 1, is_bot: false, first_name: 'Test' },
      text: '/help',
      entities: [{ offset: 0, length: 5, type: 'bot_command' }],
    },
  })
  assert.ok(calls.some((c) => c.method === 'sendMessage' && c.payload.text === 'Background notice'))
  // /help is a picture now (R6-10): the three ways drawn, with a one-line caption.
  assert.ok(calls.some((c) => c.method === 'sendPhoto' && String(c.payload.caption).includes('three ways')))
  await edit({ chatId: '1', messageId: 2 }, 'Expired')
  assert.deepEqual(JSON.parse(JSON.stringify(calls.at(-1)?.payload.reply_markup)), { inline_keyboard: [] })
})
