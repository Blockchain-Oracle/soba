import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { APP, type Card, CardSchema, type GlassView, MENU, STORAGE_KEYS } from '@soba/core'
import { cardView } from '@soba/glass-format'
import { z } from 'zod'
import { config } from './config'
import { InputFilter } from './glasses/input'
import { fitForGlasses } from './glasses/layout'
import { Navigator } from './glasses/navigator'
import { Renderer } from './glasses/renderer'
import { connectSocket } from './net/socket'
import { mountPhone, setLinked, setPairing, setPhoneStatus } from './phone/status'

mountPhone()

const bridge = await waitForEvenAppBridge()

let launchSource: 'appMenu' | 'glassesMenu' | 'unknown' = 'unknown'
bridge.onLaunchSource((source) => {
  launchSource = source
})

let connected = false
let lastReported = ''

const renderer = new Renderer(bridge, (view) => {
  input.notifyTextUpdate()
  reportView(view)
})

const navigator = new Navigator({
  act: (cardId, actionId, requestId) => socket.send({ t: 'act', cardId, actionId, requestId }),
  exit: () => void bridge.shutDownPageContainer(1),
  changed: () => render(),
})

const input = new InputFilter({
  gesture: (gesture) => {
    if (gesture === 'long' || gesture === 'release') {
      // Push-to-talk goes to the server (voice arrives in S09).
      socket.send({ t: 'gesture', gesture })
      return
    }
    navigator.gesture(gesture)
  },
  menu: (itemId) => {
    if (itemId === MENU.backToSession) navigator.goToSession()
    else if (itemId === MENU.unlink) navigator.openConfirm('device', 'device.unlink')
    else socket.send({ t: 'menu', itemId })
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

const startingView = (): GlassView =>
  cardView(
    {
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
  const view = navigator.view({ now: Date.now(), connected, fit: fitForGlasses }) ?? startingView()
  renderer.show(view)
}

/** Tell the server what the lens shows, so the website mirror matches exactly. */
function reportView(view: GlassView): void {
  const key = JSON.stringify(view)
  if (key === lastReported) return
  lastReported = key
  socket.send({ t: 'view', view })
}

// Paint the last known deck instantly (marked OFFLINE until the socket is back).
const cached = await readCachedDeck()
if (cached.length) navigator.setDeck(cached)
else render()

let sessionToken = (await bridge.getLocalStorage(STORAGE_KEYS.sessionToken)) || undefined
let saveTimer: ReturnType<typeof setTimeout> | null = null

const socket = connectSocket({
  url: config.socketUrl,
  onOpen: () => {
    lastReported = ''
    socket.send({ t: 'hello', token: sessionToken, appVersion: config.appVersion, launchSource })
  },
  onState: (state) => {
    connected = state === 'open'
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
        navigator.showInterrupt(message.card)
        return
      case 'actStatus':
        navigator.actFinished(message.requestId, message.card)
        return
      case 'pair':
        if (sessionToken) forgetToken()
        setPairing({ userCode: message.userCode, verifyUrl: message.verifyUrl })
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

const unsubscribe = bridge.onEvenHubEvent((event) => input.handle(event))

let cleanedUp = false
function cleanup(): void {
  if (cleanedUp) return
  cleanedUp = true
  clearInterval(ticker)
  socket.close()
  unsubscribe()
}

window.addEventListener('beforeunload', cleanup)
