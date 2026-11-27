import { formatUsd, type Portfolio, VENUES } from '@soba/core'
import { InlineKeyboard, InputFile } from 'grammy'
import { recentCalls, scorecards } from '../calls/repo'
import { getConnection, liveConnections } from '../connections/repo'
import { env } from '../env'
import { portfolioHistory } from '../history/history'
import { liveFor } from '../live/user-live'
import { polymarketDeposit } from '../venues/polymarket/bridge'
import { html } from './api'
import { telegramClient } from './client'
import {
  bannerCard,
  type CallRowData,
  callsCard,
  type DayData,
  type DepositData,
  dayCard,
  homeCard,
  moneyCard,
  type OpenRow,
  openCard,
} from './render/cards'
import { type El, png } from './render/draw'
import { linkForUser, type TelegramLinkRow } from './repo'

/**
 * The bot's home (R6-10, `12-telegram-bot.md` §6.3): one photo message whose
 * picture, caption and buttons change in place as you tap, so the chat never
 * fills with menus. Home · Open now · Today · Calls · Add money · Settings.
 * Every picture's numbers are also in its caption.
 */

export type PanelId = 'home' | 'open' | 'today' | 'calls' | 'money' | 'settings'
export interface Panel {
  picture: El
  caption: string
  keyboard: InlineKeyboard
}

const WEBSITE = () => env.WEB_ORIGIN.replace(/\/$/, '')
const world = (p: Portfolio) => (p.mode === 'test' ? 'Practice' : 'Real')
const signed = (n: number) => `${n >= 0 ? '+' : '−'}${formatUsd(Math.abs(n))}`
const ago = (ms: number) => {
  const m = Math.max(1, Math.round((Date.now() - ms) / 60_000))
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`
}
const back = (k: InlineKeyboard) => k.row().text('← Home', 'p:home')
/** How long a panel waits for the day's history before drawing without its line. */
const HISTORY_WAIT_MS = 3000

async function dayOf(userId: string): Promise<{ portfolio: Portfolio; data: DayData }> {
  const live = liveFor(userId)
  const portfolio = await live.readPortfolio()
  // The day's line is a nice-to-have: a slow app's history never holds the panel up.
  const history = await Promise.race([
    portfolioHistory({
      connections: await liveConnections(userId),
      mode: portfolio.mode,
      range: '1d',
      live: live.liveValues(),
    }).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), HISTORY_WAIT_MS)),
  ])
  const worth = portfolio.totals.valueUsd
  const first = history?.value.find((v) => v !== null) ?? null
  // Today's change only when every app has a value now: a missing one would read as a loss.
  const complete = portfolio.connections.every((c) => c.valueUsd !== null)
  const todayUsd = complete && worth !== null && first !== null ? worth - first : null
  const calls = (await recentCalls(userId, 30)).filter((c) => c.status === 'armed')
  return {
    portfolio,
    data: {
      mode: portfolio.mode,
      worthUsd: worth,
      todayUsd,
      todayPct: todayUsd !== null && first ? (todayUsd / first) * 100 : null,
      day: history?.value ?? [],
      open: portfolio.totals.positions + portfolio.totals.predictions,
      callsWaiting: calls.length,
      glassesOn: live.glassesOn,
      apps: portfolio.connections.map((c) => ({ venue: c.venue, valueUsd: c.valueUsd })),
    },
  }
}

async function home(userId: string): Promise<Panel> {
  const { portfolio, data } = await dayOf(userId)
  const lines = [
    `<b>Sōba</b> · ${world(portfolio)}`,
    data.worthUsd === null
      ? portfolio.connections.length
        ? 'Reading your apps…'
        : `Nothing connected in ${world(portfolio)} yet. Connect an app and it shows here.`
      : `Worth <b>${formatUsd(data.worthUsd)}</b>${data.todayUsd !== null ? ` · today ${signed(data.todayUsd)}` : ''}`,
    `${data.open} open${data.callsWaiting ? ` · ${data.callsWaiting} ${data.callsWaiting === 1 ? 'call' : 'calls'} waiting` : ''}`,
    data.glassesOn ? '👓 Glasses on: new calls go there first.' : '👓 Glasses off: I’ll ask you here.',
  ]
  return {
    picture: homeCard(data),
    caption: lines.join('\n'),
    keyboard: (portfolio.connections.length
      ? new InlineKeyboard()
      : new InlineKeyboard().url('➕ Connect an app ↗', `${WEBSITE()}/app?connect=apps`).row()
    )
      .text(data.callsWaiting ? `📥 Calls · ${data.callsWaiting}` : '📥 Calls', 'p:calls')
      .text('📊 Open now', 'p:open')
      .row()
      .text('🗓 Today', 'p:today')
      .text('💰 Add money', 'p:money')
      .row()
      .text('⚙️ Settings', 'p:settings')
      .url('Open Sōba ↗', `${WEBSITE()}/app`),
  }
}

async function openNow(userId: string): Promise<Panel> {
  const portfolio = await liveFor(userId).readPortfolio()
  const rows: OpenRow[] = portfolio.connections
    .flatMap((c) =>
      c.positions.map((p) => {
        const value = Math.abs(p.size) * p.markPrice
        const margin = value / Math.max(1, p.leverage)
        return {
          symbol: p.symbol,
          side: p.side,
          leverage: Math.round(p.leverage),
          venue: c.venue,
          valueUsd: value,
          pnlUsd: p.unrealizedPnlUsd,
          pnlPct: margin > 0 ? (p.unrealizedPnlUsd / margin) * 100 : null,
        }
      }),
    )
    .sort((a, b) => b.valueUsd - a.valueUsd)
  const bets = portfolio.connections.flatMap((c) => c.predictions)
  const lines = [
    `<b>Open now</b> · ${world(portfolio)}`,
    ...rows
      .slice(0, 8)
      .map(
        (r) =>
          `${r.symbol} ${r.side} ${r.leverage}x · ${VENUES[r.venue].name} · ${signed(r.pnlUsd)}${r.pnlPct !== null ? ` (${r.pnlPct >= 0 ? '+' : ''}${r.pnlPct.toFixed(1)}%)` : ''}`,
      ),
    ...bets.slice(0, 4).map((b) => `${html(b.title)} · ${b.outcome} · ${signed(b.pnlUsd)}`),
    rows.length + bets.length === 0 ? 'Nothing open right now.' : '',
  ].filter(Boolean)
  return {
    picture: openCard(rows, portfolio.mode),
    caption: lines.join('\n').slice(0, 1000),
    keyboard: back(
      new InlineKeyboard().text('🔄 Refresh', 'p:open').url('Open in Sōba ↗', `${WEBSITE()}/app`),
    ),
  }
}

async function today(userId: string, timeZone: string | null): Promise<Panel> {
  const { portfolio, data } = await dayOf(userId)
  const date = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: timeZone ?? 'UTC',
  }).format(new Date())
  const lines = [
    `🗓 <b>Your day</b> · ${date} · ${world(portfolio)}`,
    data.worthUsd !== null ? `Worth ${formatUsd(data.worthUsd)}` : 'No apps connected in this world.',
    data.todayUsd !== null ? `Today ${signed(data.todayUsd)}` : '',
    `${data.open} open`,
    ...portfolio.connections.map(
      (c) => `• ${VENUES[c.venue].name}: ${c.valueUsd === null ? '—' : formatUsd(c.valueUsd)}`,
    ),
  ].filter(Boolean)
  return {
    picture: dayCard(data, date),
    caption: lines.join('\n'),
    keyboard: back(new InlineKeyboard().url('Open Sōba ↗', `${WEBSITE()}/app`)),
  }
}

async function calls(userId: string): Promise<Panel> {
  const portfolio = await liveFor(userId).readPortfolio()
  const waiting = (await recentCalls(userId, 30)).filter((c) => c.status === 'armed')
  const rows: CallRowData[] = waiting.map((c) => ({
    symbol: c.ticket.symbol,
    side: c.ticket.side,
    leverage: c.ticket.leverage ?? null,
    source: c.source.title,
    age: ago(c.receivedAt),
  }))
  const record = (await scorecards(userId))
    .filter((s) => s.hitRate !== null)
    .slice(0, 4)
    .map((s) => `${html(s.title)}: ${s.hits} of ${s.hits + s.stops} reached the first target first`)
  const lines = [
    `📥 <b>Calls</b> · ${world(portfolio)}`,
    ...(waiting.length
      ? waiting
          .slice(0, 5)
          .map(
            (c) =>
              `${c.ticket.symbol} ${c.ticket.side}${c.ticket.leverage ? ` ${c.ticket.leverage}x` : ''} · from ${html(c.source.title)} · ${ago(c.receivedAt)}`,
          )
      : ['No calls waiting. Forward a trading call here and it reaches your glasses.']),
    ...(record.length ? ['', '<b>How your callers did</b>', ...record] : []),
  ]
  return {
    picture: callsCard(rows, portfolio.mode),
    caption: lines.join('\n').slice(0, 1000),
    keyboard: back(new InlineKeyboard().url('All calls ↗', `${WEBSITE()}/app/automate?tab=callers`)),
  }
}

async function money(userId: string): Promise<Panel> {
  const live = liveFor(userId)
  const portfolio = await live.readPortfolio()
  const views = portfolio.connections
    .map((c) => live.fundView(c.connectionId))
    .filter((v): v is NonNullable<typeof v> => v !== null)
  const keyboard = new InlineKeyboard()
  views.forEach((v, i) => {
    if (i > 0 && i % 2 === 0) keyboard.row()
    keyboard.text(v.app, `pm:${v.connectionId}`)
  })
  const lines = [
    `💰 <b>Add money</b> · ${world(portfolio)}`,
    ...views.map((v) => {
      const unread = v.readiness.state === 'checking' || v.readiness.state === 'unreadable'
      const free = v.readiness.freeUsd
      const amount = unread
        ? v.readiness.state === 'checking'
          ? 'checking…'
          : 'can’t read it now'
        : free !== null && free !== undefined
          ? `${formatUsd(free)} free`
          : '—'
      return `• ${v.app}: ${amount}${!unread && v.readiness.short ? ` · ${html(v.readiness.short)}` : ''}`
    }),
    views.length ? 'Pick an app to see how to add money there.' : 'No apps connected in this world.',
  ]
  return {
    picture: moneyCard(
      views.map((v) => ({
        venue: v.venue as never,
        freeUsd: v.readiness.freeUsd ?? null,
        totalUsd: v.totalUsd,
        short: v.readiness.short,
        state: v.readiness.state,
      })),
      portfolio.mode,
    ),
    caption: lines.join('\n'),
    keyboard: back(keyboard),
  }
}

function settings(link: TelegramLinkRow, pausedUntil: number | null): Panel {
  const on = (v: boolean) => (v ? '✅' : '⬜️')
  const clock = (ms: number) =>
    new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: link.timeZone ?? 'UTC',
    }).format(ms)
  return {
    picture: bannerCard(),
    caption: [
      '⚙️ <b>Settings</b>',
      'What I send you here. The same switches are on the website.',
      pausedUntil ? `🔕 Alerts paused till ${clock(pausedUntil)}.` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    keyboard: new InlineKeyboard()
      .text(`${on(Boolean(link.consentAt))} Read my calls`, 'ps:consent')
      .row()
      .text(`${on(link.receipts)} Receipts`, 'ps:receipts')
      .text(`${on(link.alerts)} Alerts`, 'ps:alerts')
      .row()
      .text(
        `${on(link.dailySummary)} Daily picture · ${String(link.summaryHour).padStart(2, '0')}:00`,
        'ps:daily',
      )
      .text('🕗 Change hour', 'ps:hour')
      .row()
      .text(pausedUntil ? '🔔 Resume alerts' : '🔕 Pause alerts 15 min', 'ps:pause')
      .row()
      .url('More on Sōba ↗', `${WEBSITE()}/app/settings?tab=telegram`)
      .row()
      .text('← Home', 'p:home'),
  }
}

/** Build a panel for this person. */
export async function panelFor(userId: string, id: PanelId): Promise<Panel> {
  switch (id) {
    case 'open':
      return openNow(userId)
    case 'today':
      return today(userId, (await linkForUser(userId))?.timeZone ?? null)
    case 'calls':
      return calls(userId)
    case 'money':
      return money(userId)
    case 'settings': {
      const link = await linkForUser(userId)
      if (!link) return home(userId)
      return settings(link, await liveFor(userId).pausedUntil())
    }
    default:
      return home(userId)
  }
}

/** The settings panel again, after a switch changed (the picture stays). */
export async function settingsPanel(userId: string): Promise<Panel | null> {
  const link = await linkForUser(userId)
  return link ? settings(link, await liveFor(userId).pausedUntil()) : null
}

/** One app's ways to add money, as caption and buttons (under the Add money picture). */
export async function moneyFor(userId: string, connectionId: string): Promise<Panel | null> {
  const view = liveFor(userId).fundView(connectionId)
  if (!view) return null
  const keyboard = new InlineKeyboard()
  for (const route of view.routes) {
    if (route.kind === 'top-up') keyboard.text(`➕ ${route.title}`, `pt:${connectionId}`).row()
    else if (route.kind === 'move-funding') keyboard.text(`↔️ ${route.title}`, `pf:${connectionId}`).row()
    else if (route.kind === 'deposit' && route.source === 'exchange')
      keyboard.text('📥 Deposit address', `pd:${connectionId}`).row()
    else if (route.kind === 'deposit' && route.source === 'polymarket')
      keyboard.text('📥 Deposit address', `pa:${connectionId}:POLY`).row()
    else if (route.kind === 'deposit' && route.source === 'wallet')
      keyboard.text('📥 This wallet’s address', `pa:${connectionId}:WALLET`).row()
    else
      keyboard
        .url(`${route.title} ↗`, (route.kind === 'at-app' && route.url) || `${WEBSITE()}/app/${view.venue}`)
        .row()
  }
  return {
    picture: bannerCard(),
    caption: [
      `💰 <b>${html(view.app)}</b> · ${view.world}`,
      html(view.readiness.copy),
      view.readiness.fixCopy ? html(view.readiness.fixCopy) : '',
      view.routes.length ? '' : 'Nothing to add here from Sōba.',
    ]
      .filter(Boolean)
      .join('\n'),
    keyboard: keyboard.text('← Add money', 'p:money'),
  }
}

/** Send a panel as a new message (/start, /settings, linking, the daily picture). */
export async function sendPanel(chatId: string, userId: string, id: PanelId = 'home'): Promise<boolean> {
  const api = telegramClient()?.api
  if (!api) return false
  // Drawing takes a moment: Telegram shows "sending photo…" meanwhile.
  await api.sendChatAction(chatId, 'upload_photo').catch(() => {})
  const panel = await panelFor(userId, id)
  try {
    await api.sendPhoto(chatId, new InputFile(await png(panel.picture), 'soba.png'), {
      caption: panel.caption,
      parse_mode: 'HTML',
      reply_markup: panel.keyboard,
    })
    return true
  } catch (error) {
    console.warn(`[telegram] panel to ${chatId} failed: ${String(error).slice(0, 120)}`)
    return false
  }
}

/** The banner and the two ways in, for someone who hasn't linked (cached once uploaded). */
let bannerId: string | null = null
export async function sendBanner(chatId: string, caption: string, keyboard: InlineKeyboard): Promise<void> {
  const api = telegramClient()?.api
  if (!api) return
  const sent = await api.sendPhoto(chatId, bannerId ?? new InputFile(await png(bannerCard()), 'soba.png'), {
    caption,
    parse_mode: 'HTML',
    reply_markup: keyboard,
  })
  bannerId ??= sent.photo.at(-1)?.file_id ?? null
}

/** Send any picture with its caption and buttons (the welcome, the how-to). */
export async function sendPicture(
  chatId: string,
  picture: El,
  caption: string,
  keyboard?: InlineKeyboard,
): Promise<boolean> {
  const api = telegramClient()?.api
  if (!api) return false
  await api.sendChatAction(chatId, 'upload_photo').catch(() => {})
  try {
    await api.sendPhoto(chatId, new InputFile(await png(picture), 'soba.png'), {
      caption,
      parse_mode: 'HTML',
      reply_markup: keyboard,
    })
    return true
  } catch (error) {
    console.warn(`[telegram] picture to ${chatId} failed: ${String(error).slice(0, 120)}`)
    return false
  }
}

/** The exchange networks a deposit address can be asked for, as people say them. */
export const DEPOSIT_NETWORKS: Record<string, string> = {
  TRC20: 'Tron',
  ERC20: 'Ethereum',
  ARB: 'Arbitrum',
  SOL: 'Solana',
  BEP20: 'BNB Chain',
}

/**
 * One app's deposit address as a card (`36-` §6): an exchange's for the network
 * picked, Polymarket's bridge address, or a wallet's own. Read-only: nothing moves.
 */
export async function depositFor(
  userId: string,
  connectionId: string,
  net: string,
): Promise<{ data: DepositData; mode: 'live' | 'test' } | { error: string }> {
  const row = await getConnection(userId, connectionId)
  if (!row || row.status === 'revoked') return { error: 'That app isn’t connected.' }
  const name = VENUES[row.venue].name
  if (net === 'POLY') {
    if (row.mode !== 'live') return { error: 'Polymarket has no practice money.' }
    const found = await polymarketDeposit(row.accountRef).catch(() => null)
    const address = found?.addresses.evm
    if (!found || !address) return { error: 'Polymarket’s bridge isn’t answering. Try again shortly.' }
    const evm = found.assets.filter((a) => a.kind === 'evm')
    const chains = [...new Set(evm.map((a) => a.chain))].slice(0, 4)
    const min = Math.max(0, ...evm.map((a) => a.minUsd ?? 0))
    return {
      mode: 'live',
      data: {
        venue: row.venue,
        coin: 'USDC',
        network: chains.join(', ') || 'Ethereum',
        address,
        note: `${min ? `Less than $${min} is ignored. ` : ''}Polymarket turns it into dollars to bet with.`,
      },
    }
  }
  if (net === 'WALLET') {
    const address = (row.meta as { address?: string }).address ?? row.accountRef
    const ton = row.venue === 'gram'
    const chain = ton ? 'TON' : 'Base'
    return {
      mode: row.mode,
      data: {
        venue: row.venue,
        coin: ton ? 'TON' : 'ETH or USDC',
        network: row.mode === 'test' ? (ton ? 'TON testnet' : 'Base Sepolia') : chain,
        address,
        note: `This ${name} wallet’s own address. Only send on ${chain}.`,
      },
    }
  }
  const network = DEPOSIT_NETWORKS[net]
  if (!network) return { error: 'Pick a network.' }
  const found = await liveFor(userId).depositAddress(connectionId, 'USDT', net)
  if ('error' in found) return { error: found.error }
  return {
    mode: row.mode,
    data: {
      venue: row.venue,
      coin: 'USDT',
      network,
      address: found.address,
      ...(found.tag ? { tag: found.tag } : {}),
      note: `Only USDT on ${network}. Anything else sent here may be lost.`,
    },
  }
}
