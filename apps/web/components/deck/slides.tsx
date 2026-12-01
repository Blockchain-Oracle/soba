'use client'

import { MARK, qrSvg } from '@soba/brand'
import { VENUES, type VenueId } from '@soba/core'
import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from 'react'
import { shortHash, TESTNET_ACCOUNT, TESTNET_RUNS, testnetAddressUrl, testnetTxUrl } from '@/lib/demo'
import { cn } from '@/lib/utils'
import { VENUE_LOGOS } from '@/lib/venues'
import { DECK, type Rich } from './copy'
import { ALERT, READ_BACK, SAID, SENT } from './screens'
import { Film, WearerView } from './wearer-view'

export interface Slide {
  id: string
  /** The status pill, top right. */
  pill: string
  tone?: 'coral' | 'tg'
  /** After the close: kept for questions. */
  backup?: boolean
  Body: (props: { active: boolean }) => ReactNode
}

/** A step in the slide's entrance: later pieces arrive a beat after earlier ones. */
const step = (i: number) => ({ '--i': i }) as CSSProperties

function Text({ parts }: { parts: Rich }) {
  return <>{parts.map((part) => (typeof part === 'string' ? part : <b key={part[0]}>{part[0]}</b>))}</>
}

/** The headline: short lines, the last phrase on a plate. */
function Headline({
  lines,
  mid,
  plate,
  tone,
  wide,
}: {
  lines: readonly string[]
  /** Words on the plate's own line, before it. */
  mid?: string
  plate: string
  tone?: 'coral' | 'tg'
  /** One line across the slide instead of stacked. */
  wide?: boolean
}) {
  return (
    <h1 className={cn('dk-h1', wide && 'dk-h1-wide')}>
      {lines.map((line, i) => (
        <span key={line} className="dk-line" style={step(i)}>
          {line}
          {wide ? ' ' : null}
        </span>
      ))}
      <span className="dk-line" style={step(lines.length)}>
        {mid}
        <span className={cn('dk-plate', tone && `dk-${tone}`)}>{plate}</span>
      </span>
    </h1>
  )
}

/** A link out of the deck. It opens in a new tab, so the deck stays where it is. */
function Out({
  href,
  className,
  style,
  children,
}: {
  href: string
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  return (
    <a href={href} className={className} style={style} target="_blank" rel="noreferrer">
      {children}
    </a>
  )
}

/** The mark of a link that opens somewhere else. */
function Arrow() {
  return (
    <svg className="dk-arrow" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M7 17 17 7M9 7h8v8"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** The proof stamp over a visual's edge; with a link, it opens the proof itself. */
function Stamp({
  tone = 'w',
  href,
  children,
}: {
  tone?: 'w' | 'm' | 'c' | 'tg'
  href?: string
  children: ReactNode
}) {
  const className = cn('dk-stamp', `dk-stamp-${tone}`)
  if (!href) return <div className={className}>{children}</div>
  return (
    <Out href={href} className={className}>
      {children}
      <Arrow />
    </Out>
  )
}

/** An app's own mark on a pale tile. */
function AppTile({ venue, className }: { venue: VenueId | 'telegram'; className?: string }) {
  const src = venue === 'telegram' ? '/logos/telegram.svg' : VENUE_LOGOS[venue]
  const full = venue === 'bybit' || venue === 'okx' || venue === 'polymarket'
  return (
    <span className={cn('dk-app', full && 'dk-app-full', className)}>
      {/* biome-ignore lint/performance/noImgElement: a small mark sized in the slide's own units */}
      <img src={src} alt="" />
    </span>
  )
}

const PLANE =
  'M3.4 11.3 19.6 4.9c.8-.3 1.5.2 1.2 1.4l-2.8 13c-.2.9-.8 1.2-1.6.7l-4.3-3.2-2.1 2c-.2.2-.4.4-.9.4l.3-4.4 8-7.2c.3-.3-.1-.5-.5-.2l-9.9 6.2-4.2-1.3c-.9-.3-.9-.9.2-1.3z'

function Plane() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={PLANE} fill="currentColor" />
    </svg>
  )
}

function Glasses() {
  return (
    <svg viewBox="0 0 34 16" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <rect x="1.5" y="2" width="12.5" height="12" rx="5.5" />
      <rect x="20" y="2" width="12.5" height="12" rx="5.5" />
      <path d="M14 7.5h6" />
    </svg>
  )
}

/** 1 · The cover: the pair with Home on its lens, and every app under it. */
function Cover() {
  const c = DECK.cover
  const row: (VenueId | 'telegram')[] = [
    'hyperliquid',
    'polymarket',
    'binance',
    'bybit',
    'okx',
    'coinbase',
    'trust',
    'gram',
    'telegram',
  ]
  return (
    <div className="dk-split">
      <div className="dk-copy">
        <Headline lines={c.lines} mid={c.mid} plate={c.plate} />
        <p className="dk-sub" style={step(3)}>
          <Text parts={c.sub} />
        </p>
        <p className="dk-by" style={step(4)}>
          <b>{c.by[0]}</b>
          <span>{c.by[1]}</span>
        </p>
      </div>
      <div className="dk-vis">
        <div className="dk-view dk-product">
          <div className="dk-frame">
            {/* biome-ignore lint/performance/noImgElement: the render fills the card in the slide's own units */}
            <img className="dk-product-pair" src="/deck/glasses-home.webp" alt="" />
            <div className="dk-logos">
              {row.map((venue, i) => (
                <span key={venue} className="dk-logo-slot" style={step(i)}>
                  <AppTile venue={venue} />
                </span>
              ))}
            </div>
          </div>
          <Stamp tone="w">{c.stamp}</Stamp>
        </div>
      </div>
    </div>
  )
}

/** 2 · What Sōba is: what needs you, on the lens, while crossing a street. */
function See({ active }: { active: boolean }) {
  const c = DECK.see
  return (
    <div className="dk-split">
      <div className="dk-copy">
        <Headline lines={c.lines} mid={c.mid} plate={c.plate} tone="coral" />
        <p className="dk-sub" style={step(3)}>
          <Text parts={c.sub} />
        </p>
      </div>
      <div className="dk-vis">
        <WearerView clip="street" focus="44% 50%" view={ALERT} moment={c.moment} playing={active}>
          <Stamp tone="c">{c.stamp}</Stamp>
        </WearerView>
      </div>
    </div>
  )
}

/** How long the first two steps of the read-and-write loop stay on the lens, in milliseconds. */
const BEATS = [2800, 3600]
const LOOP = [SAID, READ_BACK, SENT]

/**
 * 3 · The live demo: say it, read it back, send it. The three screens play through once and
 * rest on Sent; a step's own button shows it again.
 */
function Act({ active }: { active: boolean }) {
  const c = DECK.act
  const [beat, setBeat] = useState(0)
  useEffect(() => {
    if (!active) {
      setBeat(0)
      return
    }
    const wait = BEATS[beat]
    if (wait === undefined) return
    const timer = setTimeout(() => setBeat((n) => n + 1), wait)
    return () => clearTimeout(timer)
  }, [active, beat])
  return (
    <div className="dk-split">
      <div className="dk-copy">
        <Headline lines={c.lines} plate={c.plate} />
        <p className="dk-sub" style={step(4)}>
          <Text parts={c.sub} />
        </p>
        <div className="dk-demo" style={step(5)}>
          <span className="dk-live">
            <i />
            {c.live}
          </span>
          {c.doors.map((door, i) => (
            <Out key={door.url} href={door.url} className={i === 0 ? 'dk-go' : 'dk-chip'}>
              {door.label}
              <Arrow />
            </Out>
          ))}
        </div>
      </div>
      <div className="dk-vis">
        <WearerView
          clip="street-tap"
          focus="60% 50%"
          view={LOOP[beat] ?? SAID}
          moment={c.moment}
          playing={active}
        >
          <ol className="dk-steps">
            {c.steps.map((name, i) => (
              <li key={name}>
                <button type="button" data-on={i === beat} data-done={i < beat} onClick={() => setBeat(i)}>
                  <i>{i + 1}</i>
                  {name}
                </button>
              </li>
            ))}
          </ol>
          <Stamp tone="w" href={c.stampUrl}>
            {c.stamp}
          </Stamp>
        </WearerView>
      </div>
    </div>
  )
}

/** 4 · Every app in both tracks, with Telegram and voice across them. */
function Apps() {
  const c = DECK.apps
  return (
    <div className="dk-stack">
      <Headline lines={c.lines} plate={c.plate} wide />
      <div className="dk-tracks">
        {c.groups.map((group, g) => (
          <section key={group.label}>
            <h2 className="dk-label" style={step(2 + g * 4)}>
              {group.label}
            </h2>
            <ul>
              {group.apps.map((app, i) => (
                <li key={app.venue} className="dk-tile" style={step(2 + g * 4 + i)}>
                  <AppTile venue={app.venue} />
                  <div className="dk-tile-name">
                    <b>{VENUES[app.venue].name}</b>
                    <span>
                      {app.real}
                      {app.demo ? ` + ${app.demo}` : null}
                    </span>
                  </div>
                  <p>{app.does}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <div className="dk-across">
          <Out href={c.telegram.url} className="dk-bar dk-bar-tg" style={step(11)}>
            <AppTile venue="telegram" />
            <div>
              <span className="dk-label">
                {c.telegram.label}
                <Arrow />
              </span>
              <p>
                <b>{c.telegram.name}</b> {c.telegram.does}
              </p>
            </div>
          </Out>
          <div className="dk-bar" style={step(12)}>
            <span className="dk-mic" aria-hidden="true">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
              </svg>
            </span>
            <div>
              <span className="dk-label">{c.voice.label}</span>
              <p>
                <b>{c.voice.name}</b> {c.voice.does}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/** The small pictures on the cards: a tick for real accounts, two panes for demo, a shield for safety. */
function CardMark({ kind }: { kind: string }) {
  if (kind === 'site') return <Mark />
  if (kind === 'demo')
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      >
        <rect x="4" y="9" width="11" height="11" rx="2.5" />
        <path d="M9 9V6.5A2.5 2.5 0 0 1 11.5 4h6A2.5 2.5 0 0 1 20 6.5v6a2.5 2.5 0 0 1-2.5 2.5H15" />
      </svg>
    )
  if (kind === 'safe')
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      >
        <path d="M12 3 5 6v5.5c0 4.2 2.9 7.6 7 9.5 4.1-1.9 7-5.3 7-9.5V6z" />
        <path d="m9 12 2.2 2.2L15.2 10" strokeLinecap="round" />
      </svg>
    )
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="8.6" />
      <path d="m8.4 12.2 2.4 2.4 4.8-5" />
    </svg>
  )
}

/** 5 · It works: built in six days, on mainnet, and the numbers behind it. */
function Works() {
  const c = DECK.works
  return (
    <div className="dk-stack">
      <Headline lines={c.lines} plate={c.plate} wide />
      <ul className="dk-cards">
        {c.cards.map((card, i) => (
          <li key={card.kind}>
            <Out href={card.url} className={cn('dk-card', `dk-card-${card.kind}`)} style={step(2 + i)}>
              <Arrow />
              <span className="dk-card-mark" aria-hidden="true">
                <CardMark kind={card.kind} />
              </span>
              <b>{card.title}</b>
              <span className="dk-card-where">{card.where}</span>
              <p>{card.text}</p>
            </Out>
          </li>
        ))}
      </ul>
      <ul className="dk-numbers">
        {c.numbers.map(([big, small, url], i) => (
          <li key={small} style={step(6 + i)}>
            <Out href={url}>
              <b>{big}</b>
              <span>
                {small}
                <Arrow />
              </span>
            </Out>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** 6 · Telegram: the bot's own messages, as they arrive when the glasses are off. */
function Telegram({ active }: { active: boolean }) {
  const c = DECK.telegram
  return (
    <div className="dk-split">
      <div className="dk-copy">
        <Headline lines={c.lines} plate={c.plate} tone="tg" />
        <p className="dk-sub" style={step(4)}>
          <Text parts={c.sub} />
        </p>
        <div className="dk-demo" style={step(5)}>
          <Out href={DECK.botUrl} className="dk-go dk-go-tg">
            <i>
              <Plane />
            </i>
            {c.open}
            <Arrow />
          </Out>
        </div>
      </div>
      <div className="dk-vis">
        <div className="dk-view dk-scene dk-tgview">
          <div className="dk-frame">
            <Film clip="desk" focus="50% 50%" playing={active} className="dk-scene-film" />
            <span className="dk-scene-shade" />
            <div className="dk-chat">
              <div className="dk-chat-head">
                <span className="dk-chat-face" aria-hidden="true">
                  <Mark />
                </span>
                <div>
                  <b>{c.chat.name}</b>
                  <span>{c.chat.kind}</span>
                </div>
              </div>
              <ul className="dk-chat-msgs">
                {c.chat.messages.map((m, i) => (
                  <li key={m.id} style={step(i)}>
                    <div className="dk-bub">
                      <p>
                        <i className="dk-emoji">{m.mark}</i>
                        <b>{m.title}</b>
                      </p>
                      {m.lines.map((line) => (
                        <p key={line}>{line}</p>
                      ))}
                      {m.strong ? (
                        <p>
                          <b>{m.strong}</b>
                        </p>
                      ) : null}
                      {m.small ? <p className="dk-bub-small">{m.small}</p> : null}
                      <time>{m.at}</time>
                    </div>
                    <div className="dk-chat-keys">
                      {m.keys.map((key) => (
                        <span key={key.label}>
                          {key.mark ? <i className="dk-emoji">{key.mark}</i> : null}
                          {key.label}
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/** 相 in ink on the mint tile. */
function Mark() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round">
        {MARK.strokes.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  )
}

/** 7 · The close: what happens next, and every way in. */
function Close() {
  const c = DECK.close
  const site = useMemo(() => qrSvg(`https://${DECK.site}/try`), [])
  const doors = useMemo(() => DECK.close.doors.map((door) => ({ ...door, qr: qrSvg(door.url) })), [])
  return (
    <div className="dk-stack dk-end">
      <div className="dk-end-top">
        <div className="dk-end-lead">
          <Headline lines={c.lines} plate={c.plate} />
          <p className="dk-thanks" style={step(4)}>
            {c.thanks}
          </p>
        </div>
        <Out href={c.hub.url} className="dk-hub" style={step(3)}>
          <div className="dk-hub-head">
            <span className="dk-card-mark" aria-hidden="true">
              <Glasses />
            </span>
            <div>
              <b>{c.hub.title}</b>
              <span>{c.hub.id}</span>
            </div>
            <em>
              <i />
              {c.hub.badge}
            </em>
          </div>
          <ul>
            {c.hub.rows.map((row) => (
              <li key={row.state} data-on={row.on}>
                <i />
                <b>{row.state}</b>
                <span>{row.text}</span>
              </li>
            ))}
          </ul>
        </Out>
      </div>
      <div className="dk-cta" style={step(5)}>
        <Qr svg={site} label={`QR code for ${DECK.site}/try`} />
        <div className="dk-cta-text">
          <Out className="dk-url" href={`https://${DECK.site}`}>
            usesoba<em>.xyz</em>
          </Out>
          <div className="dk-chips">
            <Out className="dk-go" href={`https://${DECK.site}/try`}>
              {c.action}
              <Arrow />
            </Out>
            <Out className="dk-chip" href={`https://${c.docs}`}>
              {c.docs}
              <Arrow />
            </Out>
            <Out className="dk-chip" href={`https://${DECK.site}/demo`}>
              {c.film}
              <Arrow />
            </Out>
          </div>
        </div>
        <ul className="dk-doors">
          {doors.map((door) => (
            <li key={door.kind} className={`dk-door-${door.kind}`}>
              <Out href={door.url}>
                <Qr svg={door.qr} label={`QR code for ${door.name}`} />
                <b>
                  <i>{door.kind === 'telegram' ? <Plane /> : <Glasses />}</i>
                  {door.name}
                </b>
                <span>
                  {door.does}
                  <Arrow />
                </span>
              </Out>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** Sōba's branded QR code on its white plate (scanners need dark on light). */
function Qr({ svg, label }: { svg: string; label: string }) {
  return (
    <div
      className="dk-qr"
      role="img"
      aria-label={label}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: our own SVG, generated from the link it encodes
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}

/** A question slide: a short headline over rows of claim and how it is kept. */
function Rows({
  lines,
  plate,
  rows,
}: {
  lines: readonly string[]
  plate: string
  rows: readonly (readonly [string, string])[]
}) {
  return (
    <div className="dk-stack">
      <Headline lines={lines} plate={plate} wide />
      <ul className="dk-rows">
        {rows.map(([title, text], i) => (
          <li key={title} style={step(2 + i)}>
            <b>{title}</b>
            <p>{text}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The Testnet fills, each with its transaction on Hyperliquid's explorer. */
function Proof() {
  const c = DECK.proof
  const fills = TESTNET_RUNS.flatMap((run) => run.fills)
  return (
    <div className="dk-stack">
      <Headline lines={c.lines} plate={c.plate} wide />
      <p className="dk-proof-sub" style={step(2)}>
        {c.sub}
        <Out href={testnetAddressUrl(TESTNET_ACCOUNT)}>
          {c.account} {shortHash(TESTNET_ACCOUNT)}
          <Arrow />
        </Out>
      </p>
      <ul className="dk-fills">
        {fills.map((fill, i) => (
          <li key={fill.hash} style={step(3 + i)}>
            <Out href={testnetTxUrl(fill.hash)} className="dk-fill">
              <span className="dk-fill-at">{fill.at}</span>
              <span className="dk-fill-side" data-side={fill.side}>
                {fill.action} {fill.side}
              </span>
              <b>
                {fill.size} {fill.coin}
              </b>
              <span>at {fill.price}</span>
              <span className="dk-fill-tx">
                {shortHash(fill.hash)}
                <Arrow />
              </span>
            </Out>
          </li>
        ))}
      </ul>
    </div>
  )
}

export const SLIDES: Slide[] = [
  { id: 'cover', pill: DECK.cover.pill, Body: Cover },
  { id: 'see', pill: DECK.see.pill, Body: See },
  { id: 'act', pill: DECK.act.pill, Body: Act },
  { id: 'apps', pill: DECK.apps.pill, Body: Apps },
  { id: 'works', pill: DECK.works.pill, Body: Works },
  { id: 'telegram', pill: DECK.telegram.pill, tone: 'tg', Body: Telegram },
  { id: 'close', pill: DECK.close.pill, Body: Close },
  {
    id: 'safety',
    pill: DECK.safety.pill,
    backup: true,
    Body: () => <Rows lines={DECK.safety.lines} plate={DECK.safety.plate} rows={DECK.safety.rows} />,
  },
  { id: 'proof', pill: DECK.proof.pill, backup: true, Body: Proof },
  {
    id: 'tracks',
    pill: DECK.tracks.pill,
    backup: true,
    Body: () => <Rows lines={DECK.tracks.lines} plate={DECK.tracks.plate} rows={DECK.tracks.rows} />,
  },
]
