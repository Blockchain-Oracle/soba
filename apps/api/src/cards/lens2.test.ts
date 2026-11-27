import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { type Card, GLASSES_TIMING, LENS, type LensActivity } from '@soba/core'
import { lensSafe, reviewFits } from '@soba/glass-format'
import { Navigator } from '@soba/glass-format/navigator'

/**
 * The lens's behavior rules (context/qa/lens-ux-review/final-spec.md): the
 * return stack, lists that stop at their ends, a pointer that stays on its
 * holding, frames that wait their turn and never drain, fill batches, the
 * proposal deadline and a changed review.
 */

const ctx = () => ({ now: Date.now(), connected: true })

function row(id: string, text: string, rank: number, nearLiq = false, actions = 2): Card {
  return {
    id,
    kind: 'position',
    title: `${text} 40x`,
    subject: text,
    target: text.split(' ')[0],
    mode: 'test',
    body: [{ text: `${text} body`, tone: 'bright' }],
    actions: Array.from({ length: actions }, (_, i) => ({
      id: `${id}|a${i}`,
      label: i === 0 ? 'Close 25%' : 'Close position',
      verb: 'send',
      confirm: [{ text: `Close ${text}`, tone: 'bright' }],
      terms: `terms-${id}-${i}`,
    })),
    row: { text: `${text} · +2.5% on margin`, nearLiq, needs: nearLiq, rank },
  }
}

const session: Card = {
  id: 'session',
  kind: 'session',
  title: 'All accounts',
  mode: 'test',
  body: [{ text: '3 positions · P/L +$500', tone: 'bright' }],
  actions: [],
  stat: '+$500',
}

const proposal = (id: string, expiresAt: number): Card => ({
  id,
  kind: 'alert',
  title: 'Trim ETH',
  mode: 'test',
  body: [
    { text: 'ETH short · -58.6% on margin', tone: 'bright' },
    { text: 'Close 25% · 105 ETH', tone: 'normal' },
  ],
  actions: [
    {
      id: `act-${id}`,
      label: 'Close 25% · 105 ETH',
      verb: 'send',
      confirm: [{ text: 'Close 25% of ETH short', tone: 'bright' }],
    },
  ],
  skip: `skip-${id}`,
  expiresAt,
  target: 'ETH',
})

// An order filled outside Sōba, as the server sends it (round 3): what it did, then its money.
const fill = (n: number, at: number): Card => ({
  id: `fill:c1:${n}`,
  kind: 'alert',
  title: 'Order filled',
  mode: 'test',
  asOf: at,
  subject: 'ETH',
  body: [
    { text: 'ETH long opened outside Soba', tone: 'bright' },
    { text: `Bought 0.00${n} ETH at $1,688.1 · $${(n * 1.6881).toFixed(2)}`, tone: 'normal' },
  ],
  actions: [],
  fill: { coin: 'ETH', side: 'buy', size: n / 1000, valueUsd: n * 1.6881 },
})

/**
 * A deck as the server sends it since R6-6: the session, one app whose home
 * lists these holdings riskiest first, and the holdings themselves. With one
 * app, Home is that app's home: its rows are Home's.
 */
function deckOf(...holdings: Card[]): Card[] {
  const owned = holdings.map((c) => ({ ...c, app: 'c1' }))
  const app: Card = {
    id: 'app:c1',
    kind: 'app',
    title: 'Hyperliquid',
    app: 'c1',
    mode: 'test',
    stat: '$9,963',
    body: [{ text: '$9,963 total', tone: 'bright' }],
    entries: [...owned]
      .sort((a, b) => (a.row?.rank ?? 0) - (b.row?.rank ?? 0))
      .map((c) => ({
        id: c.id,
        text: c.row?.text ?? c.title,
        needs: c.row?.needs,
        go: { to: 'card' as const, id: c.id },
      })),
    actions: [],
  }
  return [session, app, ...owned]
}

function nav() {
  const sent: { action: string; terms?: string }[] = []
  const skipped: string[] = []
  const seen: number[] = []
  // Like the plugin's renderer: every change is drawn at once, and says so.
  let drawn = () => {}
  const n = new Navigator({
    act: (_card, action, _req, terms) => {
      sent.push({ action, terms })
      return true
    },
    exit: () => sent.push({ action: 'exit' }),
    changed: () => drawn(),
    seen: (at) => seen.push(at),
    skip: (id) => skipped.push(id),
  })
  drawn = () => n.drawn()
  n.setDeck(deckOf(row('btc', 'BTC short', 30), row('eth', 'ETH short', 8, true)))
  return { n, sent, skipped, seen }
}

beforeEach(() => mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_000_000 }))
afterEach(() => mock.timers.reset())

describe('Home', () => {
  it('one app: its name, network and worth; its holdings riskiest first; then Watchlist, Activity, More', () => {
    const { n } = nav()
    const v = n.view(ctx())!
    assert.equal(v.headerLeft, 'Hyperliquid · Practice · $9,963')
    assert.deepEqual(
      v.body.map((l) => l.text),
      ['▶ ETH short · +2.5% on margin', '   BTC short · +2.5% on margin', '   Watchlist', '   Activity'],
    )
    assert.equal(v.hint, 'Tap: open · Double-tap: exit')
    n.gesture('up') // already first: stays
    assert.match(n.view(ctx())!.body[0]!.text, /^▶ ETH/)
    for (let i = 0; i < 5; i++) n.gesture('down') // already last: stays on More
    assert.equal(n.view(ctx())!.body[0]!.text, '▶ More')
    assert.equal(n.view(ctx())!.hint, 'Tap: open · Double-tap: exit')
  })

  it('keeps the pointer on the same holding when the ranking changes', () => {
    const { n } = nav()
    n.gesture('down') // BTC
    n.setDeck(deckOf(row('btc', 'BTC short', 1, true), row('eth', 'ETH short', 8, true)))
    assert.match(n.view(ctx())!.body[0]!.text, /^▶ BTC/)
  })
})

describe('Back goes to the real caller', () => {
  it('walks back through review, Actions and Detail to Home, on the holding last seen', () => {
    const { n, sent } = nav()
    n.gesture('tap') // Detail: ETH
    assert.equal(n.view(ctx())!.hint, 'Tap: actions · Double-tap: home')
    n.gesture('down') // Detail: BTC
    n.gesture('tap') // Actions
    assert.equal(n.view(ctx())!.headerLeft, 'BTC short · Practice')
    assert.equal(n.view(ctx())!.hint, 'Tap: review · Double-tap: back')
    n.gesture('tap') // review
    const review = n.view(ctx())!
    assert.equal(review.headerLeft, 'Review BTC · Practice')
    assert.equal(review.headerRight, 'Not sent')
    assert.equal(review.hint, 'Tap: send · Double-tap: cancel')
    n.gesture('double')
    assert.equal(n.view(ctx())!.headerLeft, 'BTC short · Practice')
    n.gesture('double')
    assert.equal(n.view(ctx())!.body[0]!.text, 'BTC short body')
    n.gesture('double')
    assert.match(n.view(ctx())!.body[1]!.text, /^▶ BTC/)
    assert.deepEqual(sent, [])
  })

  it('sends the reviewed terms with the tap, and a Result stays until left', () => {
    const { n, sent } = nav()
    n.gesture('tap')
    n.gesture('tap')
    n.gesture('tap') // review Close 25%
    n.gesture('tap') // send
    assert.deepEqual(sent, [{ action: 'eth|a0', terms: 'terms-eth-0' }])
    assert.equal(n.view(ctx())!.hint, 'Sending · wait for result')
    n.gesture('double') // can't cancel a dispatched order
    assert.equal(n.view(ctx())!.body[0]!.text, 'Sending order...')
  })
})

describe('Frames', () => {
  it('puts Skip first, ignores a tap in its first second, and Back from its review returns with Skip selected', () => {
    const { n, sent } = nav()
    n.showInterrupt(proposal('sc-1', Date.now() + 30_000))
    const v = n.view(ctx())!
    assert.equal(v.headerLeft, 'Trim ETH · Practice')
    assert.equal(v.headerRight, 'expires in 30s')
    assert.equal(v.body[2]!.text, '▶ Skip this trade')
    // Choices carry a marker, so they never read as words (round 3).
    assert.equal(v.body[3]!.text, '▷ Review this trade')
    n.gesture('down')
    n.gesture('tap') // too soon
    assert.match(n.view(ctx())!.hint, /^Tap: review/)
    mock.timers.tick(LENS.alertGuardMs)
    n.gesture('tap') // review
    assert.equal(n.view(ctx())!.headerRight, 'Not sent · 29s')
    n.gesture('double') // back to the frame, Skip selected, nothing skipped
    assert.equal(n.view(ctx())!.body[2]!.text, '▶ Skip this trade')
    assert.deepEqual(sent, [])
  })

  it('waits during a review, and closing a frame drains nothing: the next one stays in Activity', () => {
    const { n, skipped } = nav()
    n.gesture('tap')
    n.gesture('tap')
    n.gesture('tap') // a review
    n.showInterrupt(proposal('sc-1', Date.now() + 30_000))
    assert.match(n.view(ctx())!.headerLeft, /^Review/)
    n.gesture('double')
    n.gesture('double') // Detail: passive
    assert.equal(n.view(ctx())!.headerLeft, 'Trim ETH · Practice')
    // Another arrives while this frame shows; Skip closes this one only.
    n.showInterrupt(proposal('sc-2', Date.now() + 30_000))
    mock.timers.tick(LENS.alertGuardMs)
    n.gesture('tap') // Skip
    assert.deepEqual(skipped, ['skip-sc-1'])
    mock.timers.tick(LENS.callerHoldMs + 100)
    assert.equal(n.view(ctx())!.body[0]!.text, 'ETH short body')
    // It is pending in Activity, with its deadline, and opens its live frame.
    const pending: LensActivity = {
      id: 'a2',
      at: Date.now(),
      kind: 'shortcut',
      status: 'proposed',
      row: 'close 25% ETH',
      head: 'ETH close',
      lines: ['Waiting · close 25%'],
      proposal: { cardId: 'sc-2', expiresAt: Date.now() + 25_000 },
    }
    n.setActivity([pending], Date.now())
    n.showActivity()
    assert.equal(n.view(ctx())!.body[0]!.text, '▶ Waiting: close 25% ETH · 25s')
    assert.equal(n.view(ctx())!.hint, 'Tap: open · Double-tap: back')
    n.gesture('tap')
    assert.equal(n.view(ctx())!.body[2]!.text, '▶ Skip this trade')
  })

  it('turns into "Request expired" at its deadline', () => {
    const { n } = nav()
    n.showInterrupt(proposal('sc-1', Date.now() + 30_000))
    mock.timers.tick(30_000)
    const v = n.view(ctx())!
    assert.equal(v.body[0]!.text, 'Request expired · nothing sent')
    assert.equal(v.body[2]!.text, '▶ Done')
    assert.equal(v.body[3]!.text, '▷ View in Activity')
  })

  it('batches fills into one frame, after two idle seconds, at most once a minute', () => {
    const { n } = nav()
    const t0 = Date.now()
    n.gesture('down') // the wearer is moving around
    n.showInterrupt(fill(1, t0))
    n.showInterrupt(fill(2, t0))
    n.showInterrupt(fill(3, t0))
    assert.match(n.view(ctx())!.headerLeft, /^Hyperliquid · Practice/) // not yet: the wearer was just here
    mock.timers.tick(LENS.fillIdleMs + 100)
    const v = n.view(ctx())!
    assert.equal(v.headerLeft, 'Orders filled · Practice')
    assert.equal(v.body[0]!.text, '3 ETH orders filled outside Soba')
    assert.equal(v.body[1]!.text, 'Bought 0.006 ETH · $10.13 in all')
    mock.timers.tick(LENS.alertGuardMs)
    n.gesture('tap') // Done
    n.showInterrupt(fill(4, Date.now()))
    mock.timers.tick(LENS.fillIdleMs + 100)
    assert.match(n.view(ctx())!.headerLeft, /^Hyperliquid · Practice/) // cooling down
    mock.timers.tick(LENS.fillCooldownMs)
    assert.equal(n.view(ctx())!.headerLeft, 'Order filled · Practice')
  })
})

describe('A changed review', () => {
  it('shows the new terms, can not be approved for a second, then sends them', () => {
    const { n, sent } = nav()
    n.gesture('tap')
    n.gesture('tap')
    n.gesture('tap')
    n.gesture('tap') // sent
    const fresh = row('eth', 'ETH short', 8, true)
    fresh.actions[0] = { ...fresh.actions[0]!, terms: 'terms-new' }
    n.actFinished('another-request', fresh, 'changed', 'eth|a0') // not this tap's: ignored
    assert.equal(n.view(ctx())!.body[0]!.text, 'Sending order...')
    // The real request id is whatever the navigator made; answer through the effects' record.
    const requestId = (n as unknown as { stack: { requestId?: string }[] }).stack.at(-1)!.requestId!
    n.actFinished(requestId, fresh, 'changed', 'eth|a0')
    const v = n.view(ctx())!
    assert.equal(v.headerRight, 'Changed')
    assert.equal(v.body[0]!.text, 'Order changed · review again')
    assert.equal(v.hint, 'Read changes · Double-tap: cancel')
    n.gesture('tap') // too soon
    assert.equal(sent.length, 1)
    mock.timers.tick(LENS.alertGuardMs)
    n.gesture('tap')
    assert.deepEqual(sent.at(-1), { action: 'eth|a0', terms: 'terms-new' })
  })
})

describe('While away and Activity', () => {
  it('summarises what is new, opens Activity, and a record offers its holding', () => {
    const { n, seen } = nav()
    const items: LensActivity[] = [
      {
        id: '2',
        at: Date.now() - 120_000,
        kind: 'trade',
        status: 'done',
        row: 'ETH · close 25% · done',
        head: 'ETH close',
        lines: ['Done · closed 105 ETH', 'Remaining: 315 ETH', 'Hyperliquid'],
        cardId: 'eth',
      },
      {
        id: '1',
        at: 100,
        kind: 'alert',
        row: 'BTC rose above 60,000',
        head: 'Alert',
        lines: ['BTC rose above 60,000'],
      },
    ]
    n.setActivity(items, 200)
    assert.equal(n.view(ctx())!.headerLeft, 'While away · Practice')
    assert.equal(n.view(ctx())!.headerRight, '1 new')
    n.gesture('tap')
    assert.equal(n.view(ctx())!.headerLeft, 'Activity · Practice')
    assert.equal(n.view(ctx())!.body[0]!.text, '▶ 2m ETH · close 25% · done')
    assert.deepEqual(seen, [items[0]!.at])
    n.gesture('tap')
    const record = n.view(ctx())!
    assert.equal(record.headerLeft, 'ETH close · Practice')
    assert.equal(record.headerRight, '2m ago')
    assert.equal(record.body[3]!.text, '▶ View position')
    n.gesture('tap')
    assert.equal(n.view(ctx())!.hint, 'Tap: actions · Double-tap: back')
    n.gesture('double')
    assert.equal(n.view(ctx())!.headerLeft, 'ETH close · Practice')
  })

  it('summarises again once the glasses go back on, only what came meanwhile', () => {
    const { n } = nav()
    const before: LensActivity = {
      id: '1',
      at: 1_000,
      kind: 'alert',
      row: 'BTC rose above 60,000',
      head: 'Alert',
      lines: ['BTC rose above 60,000'],
    }
    n.setActivity([before], 2_000)
    assert.notEqual(n.view(ctx())!.headerLeft, 'While away · Practice')
    // A later page while worn doesn't summarise: the wearer was looking.
    n.setActivity([{ ...before, id: '2', at: 3_000, row: 'ETH fell below 3,000' }, before], 2_000)
    assert.notEqual(n.view(ctx())!.headerLeft, 'While away · Practice')
    // Off, then on again: the server's fresh page is summarised from what was seen last.
    n.wornAgain()
    const meanwhile: LensActivity = {
      id: '3',
      at: 5_000,
      kind: 'alert',
      row: 'Near liquidation: BTC long',
      head: 'Alert',
      lines: ['BTC long · liq 9.4% away'],
    }
    n.setActivity([meanwhile, before], 4_000)
    assert.equal(n.view(ctx())!.headerLeft, 'While away · Practice')
    assert.equal(n.view(ctx())!.headerRight, '1 new')
    assert.equal(n.view(ctx())!.body[0]!.text, 'Near liquidation: BTC long')
  })
})

describe('Protection (what interrupts when)', () => {
  /** Home → ETH → Actions → review Close 25% → sent → its Result. */
  function toResult(n: Navigator) {
    n.gesture('tap')
    n.gesture('tap')
    n.gesture('tap')
    n.gesture('tap')
    const requestId = (n as unknown as { stack: { requestId?: string }[] }).stack.at(-1)!.requestId!
    const result: Card = {
      id: 'r1',
      kind: 'receipt',
      title: 'Result ETH',
      mode: 'test',
      status: 'Done',
      body: [{ text: 'Closed 25% of ETH short', tone: 'bright' }],
      actions: [],
      record: 'a1',
    }
    n.actFinished(requestId, result, 'done')
  }

  it('keeps a Result through a burst of fills until the wearer leaves it', () => {
    const { n } = nav()
    toResult(n)
    for (let i = 1; i <= 5; i++) n.showInterrupt(fill(i, Date.now()))
    mock.timers.tick(LENS.fillIdleMs + LENS.fillCooldownMs)
    assert.equal(n.view(ctx())!.headerLeft, 'Result ETH · Practice')
    assert.equal(n.view(ctx())!.headerRight, 'Done')
    n.gesture('double') // back to the browsing caller (Actions, still protected)…
    assert.equal(n.view(ctx())!.headerLeft, 'ETH short · Practice')
    mock.timers.tick(LENS.fillIdleMs + 100)
    assert.equal(n.view(ctx())!.headerLeft, 'ETH short · Practice')
    n.gesture('double') // …Detail is passive: once idle, the batch may show
    mock.timers.tick(LENS.fillIdleMs + 100)
    assert.equal(n.view(ctx())!.headerLeft, 'Orders filled · Practice')
  })

  it('holds a receipt from elsewhere while a review is open', () => {
    const { n } = nav()
    n.gesture('tap')
    n.gesture('tap')
    n.gesture('tap') // review
    const receipt: Card = {
      id: 'w',
      kind: 'receipt',
      title: 'Result wallet',
      body: [{ text: 'Sent', tone: 'bright' }],
      actions: [],
    }
    n.showInterrupt(receipt)
    assert.match(n.view(ctx())!.headerLeft, /^Review ETH/)
    n.gesture('double')
    n.gesture('double') // Detail: passive
    assert.equal(n.view(ctx())!.headerLeft, 'Result wallet')
  })

  it('holds frames while the OS menu is open', () => {
    const { n } = nav()
    n.overlay(true)
    n.showInterrupt(proposal('sc-1', Date.now() + 30_000))
    assert.match(n.view(ctx())!.headerLeft, /^Hyperliquid · Practice/)
    n.overlay(false)
    assert.equal(n.view(ctx())!.headerLeft, 'Trim ETH · Practice')
  })

  it('lets a proposal expire under voice without taking voice away', () => {
    const { n } = nav()
    n.showInterrupt(proposal('sc-1', Date.now() + 30_000))
    n.voiceStart('hold')
    mock.timers.tick(30_000)
    assert.equal(n.view(ctx())!.body[0]!.text, 'Listening...')
    n.voiceEnd()
    assert.equal(n.view(ctx())!.body[0]!.text, 'Request expired · nothing sent')
  })

  it('returns the pointer to Skip after eight seconds alone', () => {
    const { n } = nav()
    n.showInterrupt(proposal('sc-1', Date.now() + 30_000))
    n.gesture('down')
    assert.match(n.view(ctx())!.body[3]!.text, /^▶ Review/)
    mock.timers.tick(LENS.alertResetMs)
    assert.equal(n.view(ctx())!.body[2]!.text, '▶ Skip this trade')
  })

  it('never shows the same fill again once its frame is done', () => {
    const { n } = nav()
    n.showInterrupt(fill(1, Date.now()))
    mock.timers.tick(LENS.fillIdleMs + 100)
    assert.equal(n.view(ctx())!.headerLeft, 'Order filled · Practice')
    mock.timers.tick(LENS.alertGuardMs)
    n.gesture('tap') // Done
    n.showInterrupt(fill(1, Date.now())) // the same fill again (a reconnect)
    mock.timers.tick(LENS.fillCooldownMs + LENS.fillIdleMs + 100)
    assert.match(n.view(ctx())!.headerLeft, /^Hyperliquid · Practice/)
  })
})

describe('Reviews that must not send', () => {
  it('sends nothing offline and says so', () => {
    const sent: string[] = []
    let drawn = () => {}
    const n = new Navigator({ act: () => false, exit: () => {}, changed: () => drawn() })
    drawn = () => n.drawn()
    n.setDeck(deckOf(row('eth', 'ETH short', 8, true)))
    n.gesture('tap')
    n.gesture('tap')
    n.gesture('tap')
    assert.equal(n.view({ ...ctx(), connected: false })!.hint, 'Offline · Double-tap: cancel')
    n.gesture('tap')
    const v = n.view(ctx())!
    assert.equal(v.headerRight, 'Not sent')
    assert.deepEqual(
      v.body.map((l) => l.text),
      ['Not sent', 'You are offline', 'Nothing went out'],
    )
    assert.deepEqual(sent, [])
  })

  it('offers no Send when the terms can’t show whole, and points to the website', () => {
    const { n, sent } = nav()
    const long = row('eth', 'ETH short', 8, true)
    long.actions[0] = {
      ...long.actions[0]!,
      confirm: [{ text: 'Close 25% of a position whose name is far too long for the lens', tone: 'bright' }],
    }
    n.setDeck(deckOf(long))
    n.gesture('tap')
    n.gesture('tap')
    n.gesture('tap')
    const v = n.view(ctx())!
    assert.equal(v.body[0]!.text, 'Review this trade on the website')
    assert.equal(v.hint, 'Double-tap: back')
    n.gesture('tap')
    assert.deepEqual(sent, [])
  })

  it('keeps a changed review guarded when a value is swiped', () => {
    const { n, sent } = nav()
    n.gesture('tap')
    n.gesture('tap')
    n.gesture('tap')
    n.gesture('tap') // sent
    const fresh = row('eth', 'ETH short', 8, true)
    fresh.actions[0] = {
      ...fresh.actions[0]!,
      terms: 'terms-new',
      variants: [
        { id: 'eth|a0b', label: 'Close 50%', confirm: [{ text: 'Close 50%', tone: 'bright' }], terms: 't2' },
      ],
      unit: 'amount',
    }
    const requestId = (n as unknown as { stack: { requestId?: string }[] }).stack.at(-1)!.requestId!
    n.actFinished(requestId, fresh, 'changed', 'eth|a0')
    mock.timers.tick(LENS.alertGuardMs)
    n.gesture('down') // another value: the guard starts again
    n.gesture('tap')
    assert.equal(sent.length, 1)
    mock.timers.tick(LENS.alertGuardMs)
    n.gesture('tap')
    assert.deepEqual(sent.at(-1), { action: 'eth|a0b', terms: 't2' })
  })
})

describe('Stable selection', () => {
  it('keeps the first holding selected when the very first re-rank moves it', () => {
    const { n } = nav() // ETH first, selected
    n.setDeck(deckOf(row('btc', 'BTC short', 1, true), row('eth', 'ETH short', 8, true)))
    assert.match(n.view(ctx())!.body[1]!.text, /^▶ ETH/)
  })
})

describe('Drawn means wholly on the lens', () => {
  it('starts a frame’s guard only once that exact screen finished drawing', () => {
    const skipped: string[] = []
    const n = new Navigator({
      act: () => true,
      exit: () => {},
      changed: () => {},
      skip: (id) => skipped.push(id),
    })
    n.setDeck(deckOf(row('btc', 'BTC short', 30)))
    n.showInterrupt(proposal('sc-9', Date.now() + 30_000))
    const first = n.view(ctx())!
    n.drawn({ ...first }) // a draw cut short, or of another view: not this screen
    mock.timers.tick(LENS.alertGuardMs + 100)
    n.gesture('tap')
    assert.deepEqual(skipped, [])
    n.drawn(n.view(ctx())!)
    mock.timers.tick(LENS.alertGuardMs)
    n.gesture('tap') // Skip
    assert.equal(skipped.length, 1)
  })
})

describe('Answers that come late', () => {
  it('still shows the real answer after the wearer left "Status unknown"', () => {
    const requests: string[] = []
    const n = new Navigator({
      act: (_card, _action, request) => {
        requests.push(request)
        return true
      },
      exit: () => {},
      changed: () => {},
    })
    n.setDeck(deckOf(row('btc', 'BTC short', 30), row('eth', 'ETH short', 8, true)))
    for (let i = 0; i < 4; i++) n.gesture('tap') // Detail, Actions, review, send
    mock.timers.tick(GLASSES_TIMING.sendTimeoutMs + 100)
    assert.ok(n.view(ctx())!.body.some((l) => l.text === 'Status unknown'))
    n.gesture('double') // leaves the Result
    const receipt: Card = {
      id: 'receipt-1',
      kind: 'receipt',
      title: 'Result ETH',
      mode: 'test',
      body: [{ text: 'Closed 105 ETH', tone: 'bright' }],
      actions: [],
    }
    n.actFinished(requests[0]!, receipt)
    // Back from a Result is the Actions list: the answer waits for a screen it can't interrupt.
    assert.equal(n.view(ctx())!.body[0]!.text, '▶ Close 25%')
    n.gesture('double') // Detail
    assert.equal(n.view(ctx())!.body[0]!.text, 'Closed 105 ETH')
  })

  it('never counts a fill again when a reconnect replays it while its batch is on the lens', () => {
    const { n } = nav()
    n.gesture('down') // the wearer is moving around: the fills batch
    n.showInterrupt(fill(1, Date.now()))
    n.showInterrupt(fill(2, Date.now()))
    mock.timers.tick(LENS.fillIdleMs + 100)
    assert.equal(n.view(ctx())!.body[0]!.text, '2 ETH orders filled outside Soba')
    n.showInterrupt(fill(1, Date.now())) // replayed while the batch shows
    mock.timers.tick(LENS.alertGuardMs)
    n.gesture('tap') // Done
    mock.timers.tick(LENS.fillCooldownMs + LENS.fillIdleMs + 100)
    assert.match(n.view(ctx())!.headerLeft, /^Hyperliquid · Practice/)
  })
})

describe('Batch frame length', () => {
  it('keeps a batch of huge fills within the lens, sizes exact, dollars kept', () => {
    const { n } = nav()
    n.gesture('down')
    const big = (i: number): Card => ({
      ...fill(i, Date.now()),
      subject: 'FARTCOIN',
      fill: { coin: 'FARTCOIN', side: 'sell', size: 123456.789, valueUsd: 98765.43 },
    })
    n.showInterrupt(big(1))
    n.showInterrupt(big(2))
    mock.timers.tick(LENS.fillIdleMs + 100)
    const body = n.view(ctx())!.body.map((l) => l.text)
    for (const line of body) assert.ok(lensSafe(line).length <= 40, line)
    assert.match(body[1]!, /\$197,531/)
  })
})

describe('Review length on the lens', () => {
  it('counts a line as the lens spells it, so "…" can’t push a term off the edge', () => {
    const card = row('eth', 'ETH short', 8)
    const fits = (text: string) =>
      reviewFits(card, { label: 'Close', confirm: [{ text, tone: 'normal' }] }, {})
    assert.equal(fits('x'.repeat(40)), true)
    assert.equal(fits(`${'x'.repeat(38)}…`), false) // 39 here, 41 on the lens
  })
})

describe('A spoken yes', () => {
  /** Home → ETH → Actions → the read-back of Close 25%, drawn and past its guard. */
  function toReview(n: Navigator) {
    n.gesture('tap')
    n.gesture('tap')
    n.gesture('tap')
    mock.timers.tick(LENS.alertGuardMs)
  }

  it('sends the read-back after its bar, as a tap would; double-tap stops it first', () => {
    const { n, sent } = nav()
    toReview(n)
    assert.ok(n.view(ctx())!.headerLeft.startsWith('Review'))
    assert.equal(n.voiceYes(), true)
    assert.match(n.view(ctx())!.hint, /Sends in 5s · Double-tap: stop$/)
    mock.timers.tick(2_000)
    assert.match(n.view(ctx())!.hint, /Sends in 3s/)
    // Double-tap stops the countdown and leaves the read-back as it was: nothing sent.
    n.gesture('double')
    assert.ok(n.view(ctx())!.headerLeft.startsWith('Review'))
    assert.match(n.view(ctx())!.hint, /^Tap: /)
    mock.timers.tick(LENS.voiceYesMs)
    assert.equal(sent.length, 0)
    // Said again: it sends when the bar runs out, with the reviewed terms.
    assert.equal(n.voiceYes(), true)
    mock.timers.tick(LENS.voiceYesMs)
    assert.equal(sent.length, 1)
    assert.ok(n.view(ctx())!.headerLeft.startsWith('Sending'))
  })

  it('sends at once on a tap, and does nothing without a read-back in front', () => {
    const { n, sent } = nav()
    assert.equal(n.voiceYes(), false)
    toReview(n)
    n.voiceYes()
    n.gesture('tap')
    assert.equal(sent.length, 1)
    mock.timers.tick(LENS.voiceYesMs)
    assert.equal(sent.length, 1)
  })
})

describe('An alert waiting behind a read-back', () => {
  it('blinks its count at the top-right edge, then shows once the wearer goes back', () => {
    const { n } = nav()
    n.gesture('tap')
    n.gesture('tap')
    n.gesture('tap')
    mock.timers.tick(LENS.alertGuardMs)
    const review = n.view(ctx())!
    assert.ok(review.headerLeft.startsWith('Review'))
    // A proposal arrives: it never takes over a read-back. The edge says one is waiting.
    n.showInterrupt(proposal('sc-9', Date.now() + 60_000))
    const shown = [n.view(ctx())!.headerRight]
    mock.timers.tick(LENS.waitingBlinkMs)
    shown.push(n.view(ctx())!.headerRight)
    assert.ok(n.view(ctx())!.headerLeft.startsWith('Review'))
    assert.deepEqual(shown.map((s) => s.replace(review.headerRight, '').trim()).sort(), ['1', '▲1'])
    // Back to the actions list: still not a screen a frame may take; the mark stays.
    n.gesture('double')
    assert.ok(n.view(ctx())!.headerRight.includes('1'))
    // Back to the holding (a passive screen): the proposal takes its turn and the mark is gone.
    n.gesture('double')
    mock.timers.tick(LENS.callerHoldMs)
    n.drawn()
    const now = n.view(ctx())!
    assert.ok(!now.headerRight.includes('▲'), now.headerRight)
    assert.notEqual(now.headerLeft, review.headerLeft)
  })
})
