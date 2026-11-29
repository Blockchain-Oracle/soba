import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import {
  APP,
  type Card,
  CardSchema,
  type GlassView,
  LENS,
  type LensAccess,
  lensMenu,
  MENU,
  SETUP_TRY_ACTION,
  STORAGE_KEYS,
  type Tips,
  TRY_EXIT_ACTION,
} from '@soba/core'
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
  setGlasses,
  setLensView,
  setLinked,
  setPairing,
  setPhoneError,
  setPhoneStatus,
  setPrefs,
  setShortcuts,
  setTrying,
} from './phone/status'

// The phone has its own confirmation so a pair can be unlinked in its case.
let phoneRequest: string | null = null
function phoneAction(actionId: 'device.unlink' | typeof TRY_EXIT_ACTION | typeof SETUP_TRY_ACTION): boolean {
  const requestId = crypto.randomUUID()
  const cardId = actionId === SETUP_TRY_ACTION ? 'setup' : 'device'
  const sent = socket?.send({ t: 'act', cardId, actionId, requestId }) ?? false
  if (sent) phoneRequest = requestId
  return sent
}

mountPhone({
  unlink: () => phoneAction('device.unlink'),
  pair: () => phoneAction(TRY_EXIT_ACTION),
  tryIt: () => phoneAction(SETUP_TRY_ACTION),
  mute: (on) => socket?.send({ t: 'mute', on }) ?? false,
  network: () => socket?.send({ t: 'menu', itemId: MENU.switchMode }) ?? false,
  shortcut: (id, on) => socket?.send({ t: 'shortcut', id, on }) ?? false,
})

const bridge = await waitForEvenAppBridge()

let launchSource: 'appMenu' | 'glassesMenu' | 'unknown' = 'unknown'
bridge.onLaunchSource((source) => {
  launchSource = source
})

let connected = false
let showingPairing = false
let access: LensAccess = 'offline'
/** The OS menu or exit dialog is over the lens: no repaints, no frames until it's gone. */
let overlayOpen = false
/** The socket has failed at least once before ever opening: no network or no server. */
let unreachable = false
let lastReported = ''
/** Created below, after the Even bridge is ready; anything before that has no server to tell. */
let socket: ReturnType<typeof connectSocket> | null = null
/** On the wearer's face. Hosts that don't report it count as worn; in the case never is. */
const wearing = (status?: { isWearing?: boolean; isInCase?: boolean } | null): boolean =>
  status?.isInCase !== true && status?.isWearing !== false
const device = await bridge.getDeviceInfo().catch(() => null)
let worn = wearing(device?.status)
/** Where the glasses are, for the phone page: unknown when the host doesn't say. */
const whereGlasses = (status?: { isWearing?: boolean; isInCase?: boolean } | null) =>
  status?.isInCase === true
    ? 'case'
    : status?.isWearing === true
      ? 'on'
      : status?.isWearing === false
        ? 'off'
        : null
setGlasses(whereGlasses(device?.status))
console.log(
  `[soba] worn: ${worn} (wearing ${device?.status?.isWearing}, in case ${device?.status?.isInCase})`,
)

const renderer = new Renderer(
  bridge,
  () => ({ access, state: navigator.menuState() }),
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
    connected &&
    (socket?.send({ t: 'act', cardId, actionId, requestId, ...(terms ? { terms } : {}) }) ?? false),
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

/** Voice needs an account to talk to: the wearer's own, or the one Try lends. */
const canTalk = () => Boolean(sessionToken)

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

/** The OS overlay is gone (its own event may never come): the lens is ours again, drawn whole. */
function overlayGone(): void {
  if (!overlayOpen) return
  overlayOpen = false
  navigator.overlay(false)
  renderer.invalidate()
  renderer.resume()
}

const input = new InputFilter({
  gesture: (gesture) => {
    // A gesture reaching us means the OS overlay is gone, even if its event never came.
    overlayGone()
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
    // Picking an item closes the OS menu. The glasses say so later; the simulator never does,
    // so without this the pick only showed on the next gesture.
    overlayGone()
    render()
    if (!lensMenu(access).some((item) => item.id === itemId)) return
    // Try from the code screen; Link my glasses from Try (the server answers both).
    if (itemId === MENU.openTry || itemId === MENU.linkGlasses) {
      const open = itemId === MENU.openTry
      socket?.send({
        t: 'act',
        cardId: open ? 'setup' : 'device',
        actionId: open ? SETUP_TRY_ACTION : TRY_EXIT_ACTION,
        requestId: crypto.randomUUID(),
      })
      return
    }
    if (itemId === MENU.home) navigator.goHome()
    else if (itemId === MENU.newTrade) navigator.newTrade()
    else if (itemId === MENU.activity) navigator.showActivity()
    else if (itemId === MENU.voice) startTalking('tap')
    else if (itemId === MENU.help) navigator.showHelp()
    else if (itemId === MENU.pause) socket?.send({ t: 'mute', on: !navigator.menuState().paused })
    // Real ⇄ Practice is the server's: the lens and the website switch together.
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

// Wait for the API to validate the stored session before displaying cached balances.
let sessionToken = (await bridge.getLocalStorage(STORAGE_KEYS.sessionToken)) || undefined
/** A one-click join from the website (`?join=CODE`, the Even Hub simulator): sign in as that account. */
const joinCode = new URLSearchParams(globalThis.location?.search ?? '').get('join')?.slice(0, 32) || undefined
let cached = sessionToken ? await readCachedDeck() : []
render()

let saveTimer: ReturnType<typeof setTimeout> | null = null

socket = connectSocket({
  url: config.socketUrl,
  onOpen: () => {
    lastReported = ''
    socket?.send({
      t: 'hello',
      token: sessionToken,
      ...(joinCode ? { join: joinCode } : {}),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      worn,
      appVersion: config.appVersion,
      launchSource,
    })
  },
  onState: (state) => {
    connected = false
    access = 'offline'
    phoneRequest = null
    // The server's half of a spoken command is gone with the connection.
    if (state !== 'open' && (voice.mode || navigator.inVoice)) {
      voice.settled()
      navigator.voiceEnd()
    }
    if (state !== 'open' && showingPairing) {
      showingPairing = false
      navigator.setDeck([])
    }
    if (state === 'open') unreachable = false
    else if (state === 'closed' && !navigator.hasDeck()) unreachable = true
    setPhoneStatus(state)
    render()
  },
  onMessage: (message) => {
    switch (message.t) {
      case 'deck':
        connected = true
        showingPairing = message.cards[0]?.kind === 'setup'
        if (showingPairing) access = 'pairing'
        navigator.setDeck(message.cards)
        if (showingPairing) setLinked(null)
        if (sessionToken && message.cards[0]?.kind === 'session') saveDeck(message.cards)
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
        if (message.requestId === phoneRequest) {
          phoneRequest = null
          if (message.status !== 'done') setPhoneError(message.card.body.map((line) => line.text).join(' · '))
          return
        }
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
      // Trying Sōba on its lent practice accounts: the server says so after every (re)connect.
      case 'try':
        access = message.on ? 'try' : sessionToken ? 'member' : 'pairing'
        setTrying(message.on)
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
        // The lens lists them too (More → Shortcuts).
        navigator.setShortcuts(message.items)
        return
      case 'prefs':
        // Voice always listens with the glasses' own microphones (no phone-mic choice).
        setPrefs({
          mutedUntil: message.mutedUntil,
          alerts: message.alerts,
          mic: message.mic ?? voice.mic,
          voice: message.voice ?? true,
          telegram: message.telegram ?? null,
        })
        if (message.tips && message.tips !== tipsSetting) {
          tipsSetting = message.tips
          render()
        }
        return
      case 'session':
        access = 'member'
        if (sessionToken === message.token && cached.length) navigator.setDeck(cached)
        cached = []
        sessionToken = message.token
        void bridge.setLocalStorage(STORAGE_KEYS.sessionToken, message.token)
        setLinked(message.name ?? 'you')
        return
      case 'unlinked':
        access = 'pairing'
        forgetToken()
        setLinked(null)
        return
      case 'error':
        setPhoneError(message.message)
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
  if (saveTimer) clearTimeout(saveTimer)
  cached = []
  seenAt = 0
  voice.settled()
  navigator.forgetAccount()
  void bridge.setLocalStorage(STORAGE_KEYS.seenAt, '')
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
  setGlasses(whereGlasses(status))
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
