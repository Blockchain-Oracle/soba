import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { APP, type Card, CardSchema, type GlassView, MENU, STORAGE_KEYS } from '@soba/core'
import { cardView } from '@soba/glass-format'
import { z } from 'zod'
import { config } from './config'
import { InputFilter } from './glasses/input'
import { fitForGlasses, wrapForGlasses } from './glasses/layout'
import { Navigator } from './glasses/navigator'
import { Renderer } from './glasses/renderer'
import { VoiceControl } from './glasses/voice'
import { connectSocket } from './net/socket'
import { mountPhone, setApps, setDemo, setLinked, setPairing, setPhoneStatus, setPrefs } from './phone/status'

mountPhone({
  unlink: () => navigator.openConfirm('device', 'device.unlink'),
  mute: (on) => socket?.send({ t: 'mute', on }),
  mic: (source) => {
    voice.mic = source
    socket?.send({ t: 'mic', source })
  },
})

const bridge = await waitForEvenAppBridge()

let launchSource: 'appMenu' | 'glassesMenu' | 'unknown' = 'unknown'
bridge.onLaunchSource((source) => {
  launchSource = source
})

let connected = false
/** The socket has failed at least once before ever opening: no network or no server. */
let unreachable = false
let lastReported = ''
/** Created below, after the cached deck is painted; anything before that has no server to tell. */
let socket: ReturnType<typeof connectSocket> | null = null

const renderer = new Renderer(bridge, (view) => {
  input.notifyTextUpdate()
  reportView(view)
})

const navigator = new Navigator({
  act: (cardId, actionId, requestId) => socket?.send({ t: 'act', cardId, actionId, requestId }),
  exit: () => void bridge.shutDownPageContainer(1),
  changed: () => render(),
})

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
    if (itemId === MENU.backToSession) navigator.goToSession()
    else if (itemId === MENU.unlink) navigator.openConfirm('device', 'device.unlink')
    else if (itemId === MENU.voice) startTalking('tap')
    else socket?.send({ t: 'menu', itemId })
  },
  lifecycle: (event) => {
    if (event === 'exit') {
      cleanup()
      return
    }
    // Menu overlays and the exit dialog sit on top of our page; repaint fully afterwards.
    renderer.invalidate()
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
    hint: 'double-tap to go back',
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
          hint: 'double-tap to exit',
          actions: [],
        }
      : {
          id: 'starting',
          kind: 'notice',
          title: APP.name,
          body: [{ text: 'Connecting…', tone: 'normal' }],
          hint: 'double-tap to exit',
          actions: [],
        },
    { now: Date.now(), connected: true, fit: fitForGlasses },
  )

function render(): void {
  const view =
    navigator.view({ now: Date.now(), connected, fit: fitForGlasses, wrap: wrapForGlasses }) ?? startingView()
  renderer.show(view)
}

/** Tell the server what the lens shows, so the website mirror matches exactly. */
function reportView(view: GlassView): void {
  const key = JSON.stringify(view)
  if (key === lastReported) return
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
        navigator.actFinished(message.requestId, message.card)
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
      case 'prefs':
        if (message.mic) voice.mic = message.mic
        setPrefs({
          mutedUntil: message.mutedUntil,
          alerts: message.alerts,
          mic: message.mic ?? voice.mic,
          voice: message.voice ?? true,
        })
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
            hint: 'tap to go back',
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
  voice.settled()
  socket?.close()
  unsubscribe()
}

window.addEventListener('beforeunload', cleanup)
