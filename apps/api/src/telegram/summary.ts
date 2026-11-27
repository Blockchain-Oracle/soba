import { VENUES } from '@soba/core'
import { formatUsd, signedUsd } from '../cards/numbers'
import { liveConnections } from '../connections/repo'
import { portfolioHistory } from '../history/history'
import { liveFor } from '../live/user-live'
import { html, send } from './api'
import { sendPanel } from './panels'
import { allLinks, type TelegramLinkRow, updateLink } from './repo'

/**
 * The optional daily summary in Telegram, at the hour each person picked in
 * their own time zone: what everything is worth, the day's change, and what is
 * open. Read from the same live engine as the website (a one-off read).
 */

const CHECK_EVERY_MS = 5 * 60_000

/** Today's date and hour where the person is ("2026-11-24", 20). */
function localNow(timeZone: string | null): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timeZone ?? 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) }
}

export async function summaryText(userId: string): Promise<string> {
  const live = liveFor(userId)
  const portfolio = await live.readPortfolio()
  const lines = [`📊 <b>Your day</b> (${portfolio.mode === 'test' ? 'Practice' : 'Real'})`]
  if (portfolio.connections.length === 0) return `${lines[0]}\nNo apps connected in this mode.`
  if (portfolio.totals.valueUsd !== null) lines.push(`Worth ${formatUsd(portfolio.totals.valueUsd)}`)
  const day = await portfolioHistory({
    connections: await liveConnections(userId),
    mode: portfolio.mode,
    range: '1d',
    live: live.liveValues(),
  }).catch(() => null)
  const first = day?.value.find((v) => v !== null)
  if (first && portfolio.totals.valueUsd !== null) {
    lines.push(`Today ${signedUsd(portfolio.totals.valueUsd - first)}`)
  }
  const open = portfolio.totals.positions + portfolio.totals.predictions
  lines.push(`${open} open · ${signedUsd(portfolio.totals.pnlUsd)} unrealised`)
  for (const c of portfolio.connections) {
    lines.push(`• ${VENUES[c.venue].name}: ${c.valueUsd === null ? '—' : formatUsd(c.valueUsd)}`)
  }
  return lines.map((line) => (line.startsWith('📊') ? line : html(line))).join('\n')
}

async function sendDue(link: TelegramLinkRow): Promise<void> {
  const { day, hour } = localNow(link.timeZone)
  if (hour < link.summaryHour || link.lastSummaryOn === day) return
  await updateLink(link.userId, { lastSummaryOn: day })
  // The day as a picture (R6-10); the text if the picture can't be sent.
  if (!(await sendPanel(link.chatId, link.userId, 'today')))
    await send(link.chatId, await summaryText(link.userId))
}

export function startTelegramSummaries(): void {
  const run = async () => {
    for (const link of await allLinks()) {
      if (!link.dailySummary) continue
      await sendDue(link).catch((error) =>
        console.warn(`[telegram] summary failed: ${String(error).slice(0, 120)}`),
      )
    }
  }
  setInterval(() => void run().catch(() => {}), CHECK_EVERY_MS).unref()
}
