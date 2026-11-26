import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { APP, type Card, CardSchema, type GlassView, LENS, MENU, STORAGE_KEYS, type Tips } from '@soba/core'
import { cardView } from '@soba/glass-format'
import { Navigator } from '@soba/glass-format/navigator'
import { connectSocket } from '@soba/glass-format/socket'
import { z } from 'zod'
import { config } from './config'
import { InputFilter } from './glasses/input'
import { fitForGlasses, wrapForGlasses } from './glasses/layout'
import { Renderer } from './glasses/renderer'
import { VoiceControl } from './glasses/voice'
import {
  mountPhone,
  setApps,
  setDemo,
  setLensView,
  setLinked,
  setPairing,
  setPhoneStatus,
  setPrefs,
  setShortcuts,
} from './phone/status'

/** The phone page's Unlink, as a review on the lens ("Tap: unlink · Double-tap: cancel"). */
const UNLINK_CARD: Card = {
  id: 'device',
  kind: 'notice',
  title: 'Glasses',
  target: 'glasses',
  body: [{ text: 'Unlink these glasses?', tone: 'bright' }],
  actions: [
    {
      id: 'device.unlink',
      label: 'Unlink these glasses',
      verb: 'unlink',
      confirm: [
        { text: 'Unlink these glasses?', tone: 'bright' },
        { text: 'A new code is needed to link again', tone: 'normal' },
      ],
    },
  ],
}

mountPhone({
  // Unlink lives on the phone page; its review shows on the lens before anything happens.
  unlink: () => navigator.showInterrupt(UNLINK_CARD, { open: 'device.unlink' }),
  mute: (on) => socket?.send({ t: 'mute', on }),
  // The same switch as the glasses menu's "Switch Mainnet / Testnet".
  network: () => socket?.send({ t: 'menu', itemId: MENU.switchMode }),
  shortcut: (id, on) => socket?.send({ t: 'shortcut', id, on }),
})

const bridge = await waitForEvenAppBridge()

let launchSource: 'appMenu' | 'glassesMenu' | 'unknown' = 'unknown'
bridge.onLaunchSource((source) => {
  launchSource = source
})

let connected = false
/** The OS menu or exit dialog is over the lens: no repaints, no frames until it's gone. */
let overlayOpen = false
/** The socket has failed at least once before ever opening: no network or no server. */
let unreachable = false
let lastReported = ''
/** Created below, after the cached deck is painted; anything before that has no server to tell. */
let socket: ReturnType<typeof connectSocket> | null = null
/** On the wearer's face. Hosts that don't report it count as worn; in the case never is. */
const wearing = (status?: { isWearing?: boolean; isInCase?: boolean } | null): boolean =>
  status?.isInCase !== true && status?.isWearing !== false
const device = await bridge.getDeviceInfo().catch(() => null)
let worn = wearing(device?.status)
console.log(
  `[soba] worn: ${worn} (wearing ${device?.status?.isWearing}, in case ${device?.status?.isInCase})`,
)

const renderer = new Renderer(
  bridge,
  (shown, asked) => {
    reportView(shown)
    // A frame's one-second guard starts once that exact screen is wholly on the lens.
    navigator.drawn(asked)
  },
  // Only a re-layout (new page, rebuilt page, rewritten input line) can fire a stray scroll.
  () => input.notifyTextUpdate(),
)

const navigator = new Navigator({
  act: (cardId, actionId, requestId, terms) =>
    socket?.send({ t: 'act', cardId, actionId, requestId, ...(terms ? { terms } : {}) }) ?? false,
  exit: () => void bridge.shutDownPageContainer(1),
  changed: () => render(),
  // Remember the newest event seen, so "While away" only shows what's new.
  seen: (at) => {
    seenAt = Math.max(seenAt, at)
    void bridge.setLocalStorage(STORAGE_KEYS.seenAt, String(seenAt))
  },
  // Skip on a shortcut's proposal: the server records it as skipped (nothing runs).
  skip: (actionId) => void socket?.send({ t: 'skip', actionId }),
  // The end of the Activity list: the page before.
  older: (cursor) => void socket?.send({ t: 'activityOlder', cursor }),
})

/** Activity newer than this is "While away". */
let seenAt = Number(await bridge.getLocalStorage(STORAGE_KEYS.seenAt)) || 0
/** Gesture hints: full for the first few sessions on these glasses, short after (or as set on the website). */
const sessions = (Number(await bridge.getLocalStorage(STORAGE_KEYS.sessions)) || 0) + 1
void bridge.setLocalStorage(STORAGE_KEYS.sessions, String(sessions))
let tipsSetting: Tips = 'auto'
const tips = (): 'full' | 'short' =>
  tipsSetting === 'auto' ? (sessions <= LENS.fullTipsSessions ? 'full' : 'short') : tipsSetting

const voice = new VoiceControl({ bridge, navigator, socket: () => socket })

/** Voice needs an account to talk to: the wearer's own, or the public demo. */
const canTalk = () => Boolean(sessionToken) || watchingDemo

function startTalking(how: 'hold' | 'tap'): void {
  if (!canTalk()) {
    navigator.showInterrupt(
      notice([
        { text: 'Link your glasses first', tone: 'bright' },
        { text: 'Then hold the temple to talk', tone: 'dim' },
      ]),
    )
    return
  }
  voice.begin(how)
}

const input = new InputFilter({
  gesture: (gesture) => {
    // A gesture reaching us means the OS overlay is gone, even if its event never came.
    if (overlayOpen) {
      overlayOpen = false
      navigator.overlay(false)
      renderer.invalidate()
      renderer.resume()
    }
    // While talking: release (or a tap, for tap-to-talk) sends; double-tap drops it.
    if (voice.mode || navigator.inVoice) {
      if (gesture === 'double') voice.cancel()
      else if (gesture === 'release' && voice.mode === 'hold') voice.end()
      else if (gesture === 'tap' && voice.mode === 'tap') voice.end()
      return
    }
    if (gesture === 'long') {
      startTalking('hold')
      return
    }
    if (gesture === 'release') return
    navigator.gesture(gesture)
  },
  menu: (itemId) => {
    if (itemId === MENU.home) navigator.goHome()
    else if (itemId === MENU.activity) navigator.showActivity()
    else if (itemId === MENU.voice) startTalking('tap')
    else if (itemId === MENU.help) navigator.showHelp()
    // Refresh and the money items (Add missing stops, Add entry stops, Close all
    // perps) are the server's: it answers with a read-back to review first.
    else socket?.send({ t: 'menu', itemId })
  },
  lifecycle: (event) => {
    if (event === 'exit') {
      cleanup()
      return
    }
    // Menu overlays and the exit dialog sit on top of our page: nothing new takes over or
    // repaints while they're open; afterwards, the current screen repaints fully.
    overlayOpen = event === 'foreground-exit'
    navigator.overlay(overlayOpen)
    if (overlayOpen) {
      // A draw under way stops at its next line: no writes land under the OS menu.
      renderer.pause()
      return
    }
    renderer.invalidate()
    renderer.resume()
    render()
  },
})

/** A plain card over the lens, made on the plugin (no network needed). */
function notice(body: Card['body']): Card {
  return {
    id: `notice-${Date.now()}`,
    kind: 'notice',
    title: APP.name,
    body,
    hint: 'Double-tap: back',
    actions: [],
  }
}

/** Before the first deck: connecting, or a plain "can't reach" card (never a black screen). */
const startingView = (): GlassView =>
  cardView(
    unreachable
      ? {
          id: 'offline',
          kind: 'notice',
          title: APP.name,
          body: [
            { text: 'Can’t reach Sōba', tone: 'bright' },
            { text: 'Check your phone’s internet', tone: 'normal' },
            { text: 'Trying again on its own', tone: 'dim' },
          ],
          hint: 'Double-tap: exit',
          actions: [],
        }
      : {
          id: 'starting',
          kind: 'notice',
          title: APP.name,
          body: [{ text: 'Connecting...', tone: 'normal' }],
          hint: 'Double-tap: exit',
          actions: [],
        },
    { now: Date.now(), connected: true, fit: fitForGlasses, tips: tips() },
  )

function render(): void {
  // Off the face (or in the case) nothing is drawn: no one is looking, and every draw costs Bluetooth.
  if (overlayOpen || !worn) return
  const view =
    navigator.view({
      now: Date.now(),
      connected,
      fit: fitForGlasses,
      wrap: wrapForGlasses,
      tips: tips(),
      pictures: true,
    }) ?? startingView()
  renderer.show(view)
}

/** Tell the server what the lens shows, so the website mirror matches exactly. */
function reportView(view: GlassView): void {
  const key = JSON.stringify(view)
  if (key === lastReported) return
  // The phone page mirrors the lens, socket or not.
  setLensView(view)
  if (!socket) return
  lastReported = key
  socket.send({ t: 'view', view })
}

// Paint the last known deck instantly (marked OFFLINE until the socket is back).
const cached = await readCachedDeck()
if (cached.length) navigator.setDeck(cached)
else render()

let sessionToken = (await bridge.getLocalStorage(STORAGE_KEYS.sessionToken)) || undefined
/** Watching the public demo (not linked): asked for again on every (re)connect. */
let watchingDemo = (await bridge.getLocalStorage(STORAGE_KEYS.demo)) === '1'
if (watchingDemo && !sessionToken) setDemo(true)
let saveTimer: ReturnType<typeof setTimeout> | null = null

socket = connectSocket({
  url: config.socketUrl,
  onOpen: () => {
    lastReported = ''
    socket?.send({
      t: 'hello',
      token: sessionToken,
      demo: !sessionToken && watchingDemo,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      worn,
      appVersion: config.appVersion,
      launchSource,
    })
  },
  onState: (state) => {
    connected = state === 'open'
    // The server's half of a spoken command is gone with the connection.
    if (state !== 'open' && (voice.mode || navigator.inVoice)) {
      voice.settled()
      navigator.voiceEnd()
    }
    if (state === 'open') unreachable = false
    else if (state === 'closed' && !navigator.hasDeck()) unreachable = true
    setPhoneStatus(state)
    render()
  },
  onMessage: (message) => {
    switch (message.t) {
      case 'deck':
        navigator.setDeck(message.cards)
        if (message.cards[0]?.kind === 'setup') setLinked(null)
        saveDeck(message.cards)
        return
      case 'interrupt':
        if (message.voice) voice.settled()
        navigator.showInterrupt(message.card, { open: message.open, voice: message.voice })
        return
      case 'voice':
        if (message.state === 'off') {
          voice.settled()
          navigator.voiceEnd()
        } else {
          navigator.voiceHeard(message.state, message.text)
        }
        return
      case 'actStatus':
        navigator.actFinished(message.requestId, message.card, message.status, message.actionId)
        return
      case 'voiceYes':
        // "Yes" sends the read-back in front after its 5 s bar; with none in front, say so.
        if (!navigator.voiceYes())
          navigator.showInterrupt(
            notice([
              { text: 'Nothing to say yes to', tone: 'bright' },
              { text: 'Say yes while a review is on the lens', tone: 'dim' },
            ]),
          )
        return
      case 'pair':
        if (sessionToken) forgetToken()
        setPairing({ userCode: message.userCode, verifyUrl: message.verifyUrl, expiresAt: message.expiresAt })
        return
      case 'demo':
        watchingDemo = message.on
        setDemo(message.on)
        void bridge.setLocalStorage(STORAGE_KEYS.demo, message.on ? '1' : '')
        return
      case 'apps':
        setApps(message.mode, message.apps)
        return
      case 'activity':
        navigator.setActivity(message.items, seenAt, {
          more: message.more,
          older: message.older,
          cursor: message.cursor,
        })
        return
      case 'withdraw':
        navigator.withdraw(message.cardId, message.reason)
        return
      case 'shortcuts':
        setShortcuts(message.items)
        return
      case 'prefs':
        // Voice always listens with the glasses' own microphones (no phone-mic choice).
        setPrefs({
          mutedUntil: message.mutedUntil,
          alerts: message.alerts,
          mic: message.mic ?? voice.mic,
          voice: message.voice ?? true,
        })
        if (message.tips && message.tips !== tipsSetting) {
          tipsSetting = message.tips
          render()
        }
        return
      case 'session':
        sessionToken = message.token
        void bridge.setLocalStorage(STORAGE_KEYS.sessionToken, message.token)
        setLinked(message.name ?? 'you')
        return
      case 'unlinked':
        forgetToken()
        setLinked(null)
        return
      case 'error':
        console.warn('[soba] server error', message.code, message.message)
        // Say so on the lens: something went wrong on our side, and it's being retried.
        if (message.code === 'server_error') {
          navigator.showInterrupt({
            id: `error-${Date.now()}`,
            kind: 'notice',
            title: APP.name,
            body: [
              { text: 'Something went wrong', tone: 'bright' },
              { text: message.message.slice(0, 48), tone: 'dim' },
            ],
            hint: 'Double-tap: back',
            actions: [],
          })
        }
        return
      default:
        return
    }
  },
})

function forgetToken(): void {
  sessionToken = undefined
  void bridge.setLocalStorage(STORAGE_KEYS.sessionToken, '')
  void bridge.setLocalStorage(STORAGE_KEYS.lastDeck, '')
}

/** Storage writes go over the bridge too, so they're debounced. */
function saveDeck(cards: Card[]): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    void bridge.setLocalStorage(STORAGE_KEYS.lastDeck, JSON.stringify(cards))
  }, 1_000)
}

async function readCachedDeck(): Promise<Card[]> {
  try {
    const raw = await bridge.getLocalStorage(STORAGE_KEYS.lastDeck)
    if (!raw) return []
    const parsed = z.array(CardSchema).safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}

// Ages ("now", "5s", "1m") move on their own; the renderer skips unchanged text.
const ticker = setInterval(render, 1_000)

// The Even app's wearing sensor: off the face, the server stops reading the apps for these glasses
// and sends alerts to Telegram; back on, a fresh Home and "While away" with what happened meanwhile.
const unwatchDevice = bridge.onDeviceStatusChanged((status) => {
  const now = wearing(status)
  if (now === worn) return
  worn = now
  socket?.send({ t: 'worn', on: now })
  if (now) {
    navigator.wornAgain()
    renderer.invalidate()
    renderer.resume()
    render()
  } else {
    if (voice.mode || navigator.inVoice) voice.cancel()
    renderer.pause()
  }
})

const unsubscribe = bridge.onEvenHubEvent((event) => {
  // Mic frames arrive in their own envelope; they never become gestures.
  const pcm = event.audioEvent?.audioPcm
  if (pcm) {
    voice.audio(pcm)
    return
  }
  input.handle(event)
})

let cleanedUp = false
function cleanup(): void {
  if (cleanedUp) return
  cleanedUp = true
  clearInterval(ticker)
  unwatchDevice()
  voice.settled()
  socket?.close()
  unsubscribe()
}

window.addEventListener('beforeunload', cleanup)
