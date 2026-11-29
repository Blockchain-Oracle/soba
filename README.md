<p align="center">
  <a href="https://usesoba.xyz">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset=".github/assets/banner-light.png" />
      <img src=".github/assets/banner-dark.png" width="960" alt="Sōba: 8 trading apps on G2 glasses. Hyperliquid, Polymarket, Binance, Bybit, OKX, Coinbase, Trust Wallet, Gram Wallet and Telegram. Voice and tap, with real Hyperliquid Testnet orders." />
    </picture>
  </a>
</p>

<h1 align="center">Sōba · 相場</h1>
<p align="center"><i>Trade with your eyes up.</i><br/>Your trading day on Even G2 glasses: eight trading apps and Telegram, riskiest first, in one glance.<br/>Act on it with a tap, the R1 ring or a sentence, always after a read-back.</p>

<p align="center">
  <a href="https://usesoba.xyz"><b>Open the app</b></a>
  &nbsp;·&nbsp;
  <a href="https://usesoba.xyz/try"><b>Try free, no sign-up</b></a>
  &nbsp;·&nbsp;
  <a href="https://youtu.be/T0QYfNxTAhw"><b>Demo video</b></a>
  &nbsp;·&nbsp;
  <a href="https://docs.usesoba.xyz"><b>Docs</b></a>
  &nbsp;·&nbsp;
  <a href="#proof"><b>Testnet proof</b></a>
  &nbsp;·&nbsp;
  <a href="https://t.me/soba1_bot"><b>Telegram @soba1_bot</b></a>
  &nbsp;·&nbsp;
  <a href="https://usesoba.xyz/get"><b>Get it on your G2</b></a>
</p>

Sōba takes the trading apps people already use every day (Hyperliquid, Binance, Bybit, OKX, Coinbase, Polymarket, Gram Wallet and Trust Wallet) and Telegram, and makes them work on **Even Realities G2**. The lens shows the one thing that matters now, ranked across every app: the position closest to liquidation, the Telegram call worth copying, the shortcut asking for a yes. You act on it in seconds with a tap, a swipe or a spoken sentence. Every move of money comes back as a read-back with exact numbers first, and is sent only when you say so. Sōba lives in four places that share one engine: the **G2 lens** (an Even Hub plugin), its **phone page** in the Even app, the website **[usesoba.xyz](https://usesoba.xyz)** with Ask, and the Telegram bot **[@soba1_bot](https://t.me/soba1_bot)**.

Built for **Heads Up** by Even Realities on DoraHacks · **Track 02 Crypto & DeFi** and **Track 03 Exchanges & Stocks**, and for the **Best Telegram integration** prize. Jump to [how Sōba meets the hackathon](#how-sōba-meets-the-hackathon).

*Sōba* (相場) is the Japanese word for the market price, and for the market itself.

## At a glance

| | |
|---|---|
| **What it is** | A G2 plugin, a website, a phone page and a Telegram bot, all on one engine, that puts your riskiest position, a call to copy or a waiting shortcut on the lens, and sends a trade only after a read-back you confirm |
| **Who it's for** | People who trade perps, prediction markets and wallets across more than one app, and want to stay on top of them away from a screen |
| **Apps** | Hyperliquid, Polymarket, Gram Wallet, Trust Wallet (Track 02) · Binance, Bybit, OKX, Coinbase (Track 03) · Telegram for alerts, receipts, trade calls and Ask |
| **Real and Demo** | Every app in its real account, and six in a demo world: Hyperliquid Testnet, Binance, Bybit and OKX Demo Trading, TON testnet and EVM testnets |
| **How you act** | Tap, double-tap, swipe and hold on the temple pad or the R1 ring; a spoken sentence; a button in Telegram; a ticket on the website |
| **Safety** | No custody and no withdrawals: keys that can withdraw are refused, Hyperliquid trades through an agent that can't withdraw, wallets sign every send themselves; every send carries terms sealed by the server; a per-order cap; Unknown instead of a guess |
| **Proof** | [7 Hyperliquid Testnet fills](#proof) sent through Sōba's own trade path, a Bybit Demo walk on the lens, 389 automated tests, CI on every push |
| **Size** | About 94,000 lines of TypeScript, tests included, in one pnpm monorepo; the first commit is from 24 November 2026 |
| **Try it** | [usesoba.xyz/try](https://usesoba.xyz/try) sets up a demo account with nothing to sign up for: your own funded Hyperliquid Testnet, Bybit and Binance Demo, a Sōba demo wallet with test ETH, demo glasses on Home, Telegram and the simulator in one click; signing up keeps it |

**Reviewing with an AI assistant?** Give it this README and **[docs.usesoba.xyz/llms-full.txt](https://docs.usesoba.xyz/llms-full.txt)**, the whole documentation site as one text file ([llms.txt](https://docs.usesoba.xyz/llms.txt) is the index). Every claim below links to the code that does it; [Everything Sōba does](#everything-sōba-does) and [Under the hood](#under-the-hood) are the full reference, and the [code map](#code-map) says where each piece lives.

## The problem

People who trade actively rarely live in one app. A normal day is a perp on Hyperliquid, another on Bybit, a few bets on Polymarket, coins in a wallet, and trade ideas arriving in Telegram channels. The moment that matters usually comes when they are away from the desk: on a walk, cooking, in a meeting.

What they do today:

1. A notification says ETH moved 3%. It does not say which position that hurts, or by how much.
2. They unlock the phone, open the exchange it might concern, sign in, and find the position.
3. They work out how close it is to liquidation, decide, and type a stop or a close by hand.
4. They repeat it in the next app, because each app only knows its own account.
5. A channel posts "ETH long, entry 1,640–1,650, stop 1,600". To act on it they leave Telegram, open the exchange, and type the entry, the stop and a size, again by hand.

Where today's tools stop: every exchange app shows only itself, alerts report a price instead of a risk, nothing answers *which of my positions needs me right now* across apps, and every action needs a phone screen and two hands at exactly the moment you have neither.

## The idea

Sōba reads every app you connect, works out what needs you across all of them, and puts that one thing on the lens. Each screen ends with what Tap does. Your job shrinks to a glance and a decision:

- **See:** Home lists your apps with today's P/L in big digits; **Needs you** sits on top only when something does: a position near liquidation with no stop, a won bet to claim, a call or a shortcut waiting.
- **Act:** any position opens into its actions: close a part, set or move a stop or target, change leverage, add margin. A coin opens **New trade**: long or short at market, or a limit a step below the market. Hold the temple and say "close half my ETH" instead.
- **Confirm:** every money action is a read-back: what changes (size before → after), the price it fills near, the stop and target, and which app. The terms are sealed, so what you read is exactly what is sent. Tap sends; double-tap cancels.
- **Hear back:** the result lands on the lens, in Activity on the website, and in Telegram when the glasses are off.

### One journey, on Bybit Demo

These are frames from the Even Hub simulator, driven on a Bybit Demo account (demo money) on 27 November 2026.

| 1. New trade, BTC | 2. The read-back | 3. Sent |
|---|---|---|
| <img src=".github/assets/journey/1-new-trade.png" width="280" alt="New trade · Bybit: BTC $59,872, ETH $1,670, HYPE $64.13, ZEC $742.1. Tap: long or short." /> | <img src=".github/assets/journey/2-read-back.png" width="280" alt="Review BTC · Try · Demo: $10 ▶$25 $50 $100. Long BTC 5x · $25 of $139,864 free. ~0.00209 BTC · $125 at ~59,872. stop 58,674 (−2%) · target 62,266 (+4%). Bybit · cross. Swipe: size · Tap: send." /> | <img src=".github/assets/journey/3-filled.png" width="280" alt="Result BTC · Demo · Done: Opened 0.002 BTC long at ~59,861 · 5x cross. Saved in Activity." /> |
| 4. A limit, read back | 5. Resting on the book | 6. Its receipt opens the order |
| <img src=".github/assets/journey/4-limit-read-back.png" width="280" alt="Review BTC: −1% ▶−2% −3% −5%. Limit long BTC 5x at 58,402. 0.00214 BTC · $125. stop 57,234 (−2%) · target 60,738 (+4%). Bybit · cross." /> | <img src=".github/assets/journey/5-limit-waiting.png" width="280" alt="Result BTC · Demo · Waiting: Limit buy 0.002 BTC at 58,402 · 5x cross · waiting. Saved in Activity." /> | <img src=".github/assets/journey/6-view-order.png" width="280" alt="Trade · Demo, 2 m ago: Limit buy 0.002 BTC at 58,402 · 5x cross, waiting, Bybit. ▶ View order. Tap: order." /> |
| 7. Cancel, read back | 8. Cancelled | 9. Leverage, one swipe |
| <img src=".github/assets/journey/7-cancel-read-back.png" width="280" alt="Review BTC · Try · Demo: Cancel limit buy BTC at $58,402. 0.002 BTC · ~$117. Bybit. Tap: cancel order." /> | <img src=".github/assets/journey/8-cancelled.png" width="280" alt="Result Bybit · Demo · Done: Order cancelled. Limit buy 0.002 BTC at 58,402. Saved in Activity." /> | <img src=".github/assets/journey/9-leverage.png" width="280" alt="Review BTC: 2x ▶3x 10x 20x. BTC long: 5x to 3x. More margin held; liq moves away. Bybit. Tap: apply." /> |

The same lens templates filled with the plugin's preview data for a busier account: Home across every app, a liquidation warning, and closing half a position with its size before and after.

<p align="center">
  <img src="docs/public/lens/overview.png" width="300" alt="Home: Real · $5.28M; Hyperliquid $2.67M, Polymarket $2.62M, Bybit $41.2K, Binance no stop; +12.4K today across all apps." />
  <img src="docs/public/lens/liquidation.png" width="300" alt="LIQUIDATION · ~4 min: ETH SHORT 25X, 4.8% from liquidation on Hyperliquid. Close half or add margin now. ▶ Done ▷ View position." />
  <img src="docs/public/lens/review-close.png" width="300" alt="Review · close ETH short: 10% 25% ▶50% 100%. Size 6,984 → 3,492 ETH. Est. P/L +$1,015,237 before fees. Tap: send." />
</p>

### Safe by construction

| | What Sōba does |
|---|---|
| **Your keys can't move money out** | Exchange keys that can withdraw are refused at connect. Hyperliquid trades through an approved agent wallet, which cannot withdraw by design. Wallet sends and swaps are approved in your own wallet, every time. |
| **What you read is what is sent** | Every action's terms are sealed into its read-back; a changed price or position means a new read-back, never a silent resend. |
| **Checked before it goes** | One gate for every surface: is it allowed on this app, within your per-order limit, and is the money where this trade spends from? If not, it says why and where the fix is. |
| **Real and Demo never mix** | One switch moves the lens, the website and Telegram together, and every Demo frame says so. |
| **Nothing unknown is called failed** | No answer in 10 seconds is shown as Unknown and checked against the app until it settles. |

How each of these is built is in [Under the hood](#under-the-hood).

## Demo video

<p align="center">
  <a href="https://youtu.be/T0QYfNxTAhw">
    <img src=".github/assets/demo-cover.png" width="960" alt="Watch the Sōba demo on YouTube: Abu makes glasses with his hands and the real lens shows in one of them, $15.1K, 4 apps, 1 needs you. 8 trading apps on G2 glasses: voice and tap, real Hyperliquid Testnet orders." />
  </a>
</p>

**[Watch the demo on YouTube](https://youtu.be/T0QYfNxTAhw)** (2:57). It plays with chapters at **[usesoba.xyz/demo](https://usesoba.xyz/demo)**, with every Hyperliquid Testnet transaction under it. The film is cut from one real recording on the demo account: a trade said out loud and read back, sent to Hyperliquid Testnet and found on its explorer, the same day run from Telegram, and Sōba in the Even Hub simulator. You can also follow the proof yourself:

1. Open **[usesoba.xyz/try](https://usesoba.xyz/try)**. Sōba sets up a **demo account** for you with nothing to sign up for: your own Hyperliquid Testnet account funded by Sōba, a Bybit Demo seat, the shared Binance Demo, a Sōba demo wallet with test ETH on Arbitrum Sepolia, and demo glasses.
2. Home **is the glasses**: the real lens, live on the page. Hold **Talk** (or Space) and say "long BTC with 20 dollars", or type it to your glasses; the read-back appears on the lens and **Tap** sends it. It lands in **Just happened**, and Activity links the Hyperliquid transaction to its explorer.
3. Under the glasses, **Use these glasses in the Even Hub simulator** gives one `npx` command that opens the simulator already signed in to your demo account. A G2 links with the code its lens shows, at [usesoba.xyz/link](https://usesoba.xyz/link).
4. In the demo guide on Home, **Open Telegram** links **[@soba1_bot](https://t.me/soba1_bot)** to the demo account. Forward it a trade call and copy it after the same read-back.
5. Sign up any time (Google, email or a wallet): the demo account, its glasses and its chat come with you. The **[judges' guide](https://docs.usesoba.xyz/docs/build/judges)** has every step, and the [Hyperliquid Testnet account](https://app.hyperliquid-testnet.xyz/explorer/address/0x18fb4f6679dcb927ef70b3b9be8b0440e7836b78) behind the [proof](#proof) lists every earlier fill.

## How it works

1. **Connect** an app on the website the way that app expects: approve a Hyperliquid agent from your wallet, paste an exchange's trade-only key, sign in to Polymarket, or connect Gram or Trust through TON Connect or WalletConnect.
2. **Link the glasses** with a code shown on the lens, or tap **Try** and use the lent demo accounts.
3. **One live engine per person** reads every connected app (balances, positions, orders, prices), ranks what needs you, and pushes the deck to the lens over a WebSocket.
4. **The availability graph** answers, for every action on every surface, whether it can run now and, if not, why and where the fix is. The lens, website, voice and Telegram all render from it, so they say the same words.
5. **One money flow** runs every send: write the Activity row first with Sōba's own order id, send, give the app 10 seconds, and report Done, Waiting, Rejected or Unknown.

<p align="center">
  <a href="https://docs.usesoba.xyz/docs/build">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/system-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset=".github/assets/system-light.png" />
      <img src=".github/assets/system-dark.png" width="760" alt="System: the G2 glasses, the phone page, usesoba.xyz and Telegram talk to the Sōba API, whose live engine reads every app, the availability graph decides what can run, and the money flow sends only what you confirmed, with keys in an encrypted vault that holds no withdrawal rights." />
    </picture>
  </a>
</p>
<p align="center"><a href="https://docs.usesoba.xyz/docs/build">Open the detailed map</a> · <a href=".github/diagrams/readme-system.mmd">Edit the Mermaid source</a></p>

The read-and-write loop judges score first, end to end:

<p align="center">
  <a href="https://docs.usesoba.xyz/docs/glasses">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/read-write-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset=".github/assets/read-write-light.png" />
      <img src=".github/assets/read-write-dark.png" width="860" alt="Sequence: an app reports ETH short 25x is 4.8% from liquidation; the lens shows the frame; the wearer taps through to Close 50%; the read-back shows size 6,984 to 3,492 ETH; Tap sends with sealed terms; Sōba checks the limit and the money, sends a reduce-only order, and reports the fill on the lens, in Activity and in Telegram." />
    </picture>
  </a>
</p>
<p align="center"><a href="https://docs.usesoba.xyz/docs/glasses">Open the lens guide</a> · <a href=".github/diagrams/readme-read-write.mmd">Edit the Mermaid source</a></p>

### Built on

| Piece | What it does in Sōba | Where |
|---|---|---|
| **Even Hub SDK 0.0.16** (`@evenrealities/even_hub_sdk`) | Draws every lens page (text boxes and 4-bit greyscale picture tiles), reads taps, swipes and holds from the temple pad and the R1 ring, streams the G2 microphone, reads the wearing sensor, fills the Even menu | [`apps/glasses/src`](apps/glasses/src) |
| **Even Hub simulator and CLI** | Every lens frame in this README, the walks behind them, and the `.ehpk` package | `pnpm --filter @soba/glasses simulate` · `run pack` |
| **Hyperliquid** (`@nktkas/hyperliquid`) | Perps and spot on Mainnet and Testnet through an approved agent: market, limit, stop and TWAP orders, stops and targets, leverage, margin, spot ⇄ perps moves, HLP, HYPE staking | [`apps/api/src/venues/hyperliquid`](apps/api/src/venues/hyperliquid) |
| **Binance · Bybit · OKX** (`ccxt`) | Futures and spot, Real and Demo Trading: positions, orders, stops and targets, transfers, deposit addresses, demo top-ups, flexible Earn | [`apps/api/src/venues/cex`](apps/api/src/venues/cex) |
| **Coinbase Advanced Trade** (`ccxt`) | Spot buy and sell with a trade-only key | [`apps/api/src/venues/coinbase`](apps/api/src/venues/coinbase) |
| **Polymarket** (`@polymarket/client`, Relayer session keys, Bridge) | Bets at market or limit, sell, buy more, cancel, live odds, deposits through Polymarket's bridge | [`apps/api/src/venues/polymarket`](apps/api/src/venues/polymarket) |
| **Gram Wallet** (TON Connect, STON.fi Omniston, Tonstakers) | Balances, sends to saved contacts, TON ⇄ USD₮ swaps and staking, each approved in the wallet | [`apps/api/src/wallets`](apps/api/src/wallets) |
| **Trust Wallet** (WalletConnect, viem, Uniswap API, Aave, Lido) | EVM balances on five networks, sends, swaps and Earn, each approved in the wallet | [`apps/api/src/wallets`](apps/api/src/wallets) |
| **Telegram Bot API** (grammY, Bot API 10 guest messages) | Linking, alerts and receipts, a picture home panel, trade calls read from forwards, groups and channels and copied after a read-back, caller scores, Ask by text or voice note | [`apps/api/src/telegram`](apps/api/src/telegram) |
| **Voice** (ElevenLabs realtime Scribe, an OpenAI model with structured output) | "Close half my ETH" becomes a read-back; questions get two short lines; the model never sends anything | [`apps/api/src/voice`](apps/api/src/voice) |
| **Nansen** | Market context for held coins, wallet P/L and history, wallet-move alerts | [`apps/api/src/nansen`](apps/api/src/nansen) |

## Everything Sōba does

The complete reference, by surface. Each section opens on click; the docs site has a page per item ([docs.usesoba.xyz](https://docs.usesoba.xyz)).

<details>
<summary><b>On the lens</b>: 25 screen kinds, 18 picture layouts, every gesture</summary>

The plugin ([`apps/glasses`](apps/glasses)) is a thin client: it holds one WebSocket to the server, draws what it is sent and reports taps. All navigation runs in [`packages/glass-format/src/navigator.ts`](packages/glass-format/src/navigator.ts), the same class the website's lens mirror and the landing page's playable lens run, so the browser never shows a mock-up. Only the final tap on a read-back goes to the server, with its sealed terms.

**Gestures** ([`apps/glasses/src/glasses/input.ts`](apps/glasses/src/glasses/input.ts)). The temple pad and the R1 ring send the same gesture family through the SDK, so both drive every screen.

| Gesture | Does |
|---|---|
| Tap | Open what the pointer is on; on a read-back, send |
| Double-tap | Back; on a read-back, cancel; on Home, leave the plugin |
| Swipe up / down | Move the pointer; on a read-back, step the size, distance or leverage through its presets |
| Hold the temple | Talk: the microphone streams while you hold, and a live caption shows what was heard |
| Even menu | Home, New trade, Activity, Ask Sōba, Pause alerts, Switch to Demo or Real, How to use |

Scroll noise from the pad is filtered: a swipe within 110 ms of a tap, within 80 ms of a redraw, or repeating the same direction within 350 ms is dropped ([`packages/core/src/constants.ts`](packages/core/src/constants.ts)).

**Screens** ([`navigator.ts`](packages/glass-format/src/navigator.ts), [`screens.ts`](packages/glass-format/src/screens.ts)):

| Screen | What it shows |
|---|---|
| **Home** | `Real · $4.73M · today +$212K`, then Needs you, each app with its value, Watchlist, Activity and More |
| **Needs you** | Only what needs you, in order: positions near liquidation with no stop, shortcut proposals, logins to fix, Protect, won bets to claim, calls ([`cards/needs.ts`](apps/api/src/cards/needs.ts)) |
| **App home** | One app: Claim or money row, New trade / New bet / Send or swap / Buy or sell, Get demo money, Protect N without a stop, holdings, Swap or move, Orders, History |
| **Holding detail** | A position, bet or coin: risk in words, a price band or a liquidation ring, then its actions |
| **New trade** | Up to six coins, then long or short at market, or a limit 1–5% from the market |
| **Read-back** | The exact terms, `Not sent`, and a hint naming the verb; swipe changes the preset, tap sends, double-tap cancels |
| **Sending → Result** | `Sending order...`, then Done, Waiting, Partial, Rejected or Unknown with up to three lines and `Saved in Activity` |
| **Frames** | Alerts, shortcut proposals with a draining countdown, Telegram calls and fill batches: two lines and two choices, the safe one first |
| **Activity and records** | Pending requests first, then events newest first; a record opens its order (to cancel) or its position |
| **More** | Apps, Today, Accounts (Total / Ready / Open / Risk per app), Trade calls, Earn, Shortcuts, Glasses, How to use (Watchlist is its own row on Home) |
| **While away** | When the glasses go back on: what happened while they were off |
| **Voice** | `Listening...` with the live caption, then `Working it out...` |
| **Setup** | `Link · usesoba.xyz/link · ABCD 1234` and `Try · tap · demo, no sign-up`, a new code every 10 minutes |

**Pictures** ([`templates.ts`](packages/glass-format/src/templates.ts)). 18 Lens 3.0 layouts: home (a dot-matrix day P/L beside app rows with logos), bars (a 16-cell bar per position), odds (a YES meter per bet), strip (app marks), frame (danger, countdown, call), ring (under 20% from liquidation), detail (a chart band over four facts), review (size chips, before → after), ladder (stop and target between LIQ, ENTRY and mark), swap, voice, away, arc (today's P/L), checklist (shortcuts), code (the link code), panels (accounts), legend (gestures) and pulse (the watchlist ticker). Each fits the SDK's limits (8 text boxes, 4 images of at most 288 × 144) and has a **text twin**: if the glasses refuse a picture, the same screen is drawn as text for 60 seconds ([`renderer.ts`](apps/glasses/src/glasses/renderer.ts)).

**Rules that keep the lens calm and correct**

- Every screen ends with a hint line naming what Tap does and the way back; four body lines a page.
- Text is fitted with the firmware font's own measured widths ([`metrics.ts`](packages/glass-format/src/metrics.ts)); a read-back whose terms can't be shown whole says "Review this trade on the website" and cannot be sent.
- An alert never interrupts a read-back, a send or a result: a blinking `▲N` waits in the corner instead. Taps in the first second of a new frame are ignored; the pointer returns to the safe choice after 8 seconds.
- Fills are batched (2 seconds idle, 60 seconds between batches); a fill of Sōba's own order doesn't alert twice.
- Switching Real ⇄ Demo mid-review drops the review: "Switched to Demo / Nothing was sent".
- A send with no answer in 15 seconds reads "Status unknown"; the late answer arrives as a notice. Offline, a send says "Not sent / You are offline".
- Same-screen updates change only the boxes that changed (`textContainerUpgrade`); pictures are throttled to one every 2 seconds except on a read-back ([`renderer.ts`](apps/glasses/src/glasses/renderer.ts)).
- Taken off or in the case, the lens draws nothing, the server stops reading apps for it, and alerts go to Telegram.

**Linking, Try and offline** ([`gateway/glasses.ts`](apps/api/src/gateway/glasses.ts), [`gateway/pairing.ts`](apps/api/src/gateway/pairing.ts)): the setup card shows an 8-character code (no look-alike letters) for the RFC 8628 device flow; type it at usesoba.xyz/link and the glasses get their own session token. **Try** on the setup card makes a guest and lends demo accounts on the spot. The plugin keeps only its session token and the last deck in the Even app's storage; it never holds a key. The package allows network access to `api.usesoba.xyz` only, plus the G2 microphone ([`app.json`](apps/glasses/app.json)).

</details>

<details>
<summary><b>Every action, per app</b>: what you can do on each of the eight apps, Real and Demo</summary>

One table decides it: `PROVIDER` in [`packages/core/src/graph.ts`](packages/core/src/graph.ts) lists each app's actions, which are off in Demo, and which order types it takes.

| App | Connect | Demo | Trade | Manage a position | Money and Earn |
|---|---|---|---|---|---|
| **Hyperliquid** | Approve a Sōba agent from your wallet (180 days, can't withdraw), or paste an API wallet; or watch an address read-only | Testnet | Market, limit, stop, **TWAP**; cross or isolated; stop and target ride with the entry; up to the coin's max leverage | Close a part or all, set / move / remove stop and target, leverage, add or remove margin, cancel orders and TWAPs | Spot swaps against USDC, spot ⇄ perps moves, HLP deposit and withdraw, HYPE staking (signed by your wallet on the website), deposit steps and the Testnet faucet |
| **Binance** | Trade-only USDT-M futures key, IP-locked to Sōba | Demo Trading | Market, limit, stop; isolated allowed; stop and target with market entries | Close, stop, target, leverage, isolated margin, cancel | Spot swaps, spot ⇄ futures moves (Real), Simple Earn (Real), USDT deposit address on five networks (Real) |
| **Bybit** | Trade-only key (no Withdraw, P2P, Pay or Card) | Demo Trading, with a 10,000 USDT top-up | Market, limit, stop; cross; stop and target with any entry | Close, stop, target, leverage, cancel | Spot swaps, Funding → trading moves (Real), Flexible Saving (Real), deposit address (Real) |
| **OKX** | Trade-only key and passphrase (global, EEA or US) | Demo, with a 5,000 USDT top-up | Market, limit, stop; isolated allowed; stop and target with any entry | Close, stop, target, leverage, isolated margin, cancel | Spot swaps, Funding → trading moves (Real), deposit address (Real) |
| **Coinbase** | Trade-only Developer Platform key (no transfer) | none | Spot buy and sell with USD or USDC | | Deposit |
| **Polymarket** | Your profile, then a session key your wallet authorises through Polymarket's Relayer | none | Bets at market or limit, $1 to $10,000, re-reviewed if the price moves | Sell part or all, buy more, cancel; claim winnings (signed by your wallet on the website) | Deposits through Polymarket's bridge |
| **Gram Wallet** | TON Connect (Telegram Wallet, Tonkeeper, MyTonWallet and others) | TON testnet | TON ⇄ USD₮ swaps through STON.fi Omniston (Real) | | Sends (saved contacts on the lens, any address on the website), receive address, Tonstakers staking (Real), each approved in the wallet |
| **Trust Wallet** | WalletConnect | Sepolia, Base Sepolia, Arbitrum Sepolia, Polygon Amoy, BNB testnet | Swaps through the Uniswap API | | Sends, receive address, Aave USDC on Base and Lido ETH (Real), each approved in the wallet |

**Copy a Telegram call** works on Hyperliquid, Binance, Bybit and OKX. **Withdraw** exists nowhere: it is not an action in the graph, and the voice reader has no verb for it.

The lens reaches every row above except connecting (on the website) and claiming (it sends the claim link to Telegram, because the claim is signed by your wallet). Telegram confirms shortcut proposals and copies calls; trades from Ask in Telegram come back as a read-back with a confirm button.

</details>

<details>
<summary><b>Voice and Ask</b>: one reader for the glasses, the website and Telegram</summary>

**On the glasses** ([`apps/glasses/src/glasses/voice.ts`](apps/glasses/src/glasses/voice.ts), [`apps/api/src/voice/session.ts`](apps/api/src/voice/session.ts)): holding the temple opens the G2 microphone; 16 kHz PCM streams to the server as it is spoken, ElevenLabs' realtime Scribe transcribes it with your own coins and apps as key terms, and a caption updates on the lens every 250 ms. Up to 20 seconds; release ends it.

**From sentence to read-back:**

1. A short "yes", "send it" or "go ahead" answers the read-back in front of you: the lens shows a 5-second bar and sends only if you don't cancel ([`voice/yes.ts`](apps/api/src/voice/yes.ts)).
2. A phrase that matches one of your shortcuts runs it without the model.
3. Anything else goes to an OpenAI model with structured output and a snapshot of your accounts ([`voice/intent.ts`](apps/api/src/voice/intent.ts)).
4. The server re-checks every field against your real accounts ([`voice/world.ts`](apps/api/src/voice/world.ts)): the coin, the size, the app, the limits. Today, money and pause answers are computed from live state, never from the model.
5. A trade becomes the same read-back a tap would open. Voice only fills the ticket; a tap or the spoken-yes bar sends it, through the same checks.

| Kind | You say | You get |
|---|---|---|
| answer | "how's my PnL", "which position is losing the most" | Two short lines |
| price | "what's Solana at" | The price |
| action | "close half my ETH", "long BTC 10x with 50 dollars", "move my stop to entry", "cancel my BTC limit", "bet $10 on yes for the Fed cut", "swap half my ETH to USDC", "move $50 to spot", "top up demo" | A read-back (17 verbs: close, margin in and out, stop and target set and clear, leverage, open, cancel, sell, buy more, bet, swap, move, add money, run a shortcut) |
| alert | "alert me if BTC hits 70k" | A price alert |
| rule | "when ETH liq is under 5%, close half", "when I say lock it in, lock profits" | A shortcut, made or switched on or off |
| today | "how am I doing" | Today's P/L across apps |
| money | "how much can I trade on Bybit" | Where the money is and what is free |
| pause | "mute alerts" | Alerts paused for 15 minutes |
| help | "how do I connect Bybit" | Fixed help for 8 topics |
| unclear | anything else | A reason, never a guess at a trade |

Limits: 6 spoken commands a minute per pair of glasses; spoken amounts up to $1,000; leverage up to 50x.

**On the website**, Ask opens with ⌘J: type or hold the mic (20 seconds, `scribe_v2`), with a summary tile and suggestions; answers carry a next-step button and trades come back as a ticket ([`ask-panel.tsx`](apps/web/components/shell/ask-panel.tsx)). **In Telegram**, any message that isn't a call, and any voice note, goes through the same reader ([`telegram/ask.ts`](apps/api/src/telegram/ask.ts)).

</details>

<details>
<summary><b>Telegram</b>: @soba1_bot, for the Best Telegram integration prize</summary>

Telegram is Sōba's delivery layer when the glasses are off, and where trade ideas arrive ([`apps/api/src/telegram`](apps/api/src/telegram)).

- **Link and sign in:** a one-time `/start` code from Settings links your chat; "Log In With Telegram" is also a website sign-in method.
- **A picture home panel:** one photo message edited in place, drawn on the server at 1200 × 630 with satori and resvg ([`render/cards.ts`](apps/api/src/telegram/render/cards.ts)), with buttons Calls · Open now · Today · Add money · Settings · Open Sōba. Every number in a picture is also in its caption.
- **Commands:** `/start`, `/calls`, `/open`, `/today`, `/money`, `/settings`, `/help`, `/privacy`.
- **Alerts and receipts:** 🔔 alerts with Pause 15 min, 🧾 receipts with a link to Activity, a daily summary picture at the hour you choose, and a result card when a copied trade closes (with a Share link that shows percent and prices, never amounts).
- **Shortcut proposals with the glasses off:** ⚡ with Do it / Skip and an "Answer by" time; the message is edited to say how it ended.
- **Add money:** pick an app, then a demo top-up, a move from Funding, or a deposit card with a QR code, the network and the minimum; arrival is watched for 30 minutes and edited in.
- **Trade calls, three ways in:** forward one to the bot, tag the bot under a call in any group (Bot API 10 guest messages), or make the bot an admin of a channel so every post is read. Calls are read only after you allow it.
- **Reading a call** ([`calls/parse.ts`](apps/api/src/calls/parse.ts)): text, captions and photos go to a model with structured output, then plain checks: a real symbol, the entry range in order, the stop and targets on the right side for the direction, leverage at most 200. Only the parsed ticket is stored, never the message.
- **Copying a call:** Copy $N on an app → a read-back → ✅ Copy it, on the lens or right in Telegram. Margin comes from your preset, leverage is the lower of the call's and your own cap, and the call's stop and first target ride with the entry. A call past its stop or first target, or older than 24 hours, can't be copied, and a call leaves the glasses 4 hours after it arrives.
- **Caller scores** ([`calls/tracker.ts`](apps/api/src/calls/tracker.ts)): every scorable call is tracked for 7 days until it hits its first target or its stop. Each caller gets a hit rate and an average result; follow or mute callers on the website.
- **Ask:** typed questions and voice notes (up to 20 seconds) get the same answers as the lens; "how am I doing" answers with the Today picture; a trade comes back with ✅ and Cancel.

</details>

<details>
<summary><b>The website</b>: usesoba.xyz, the companion for setup, detail and Ask</summary>

Next.js 16 ([`apps/web`](apps/web)). Every signed-in place lives under `/app`; a live socket (`/ws/mirror`) keeps it in step with the glasses.

| Place | What you do there |
|---|---|
| **Home** | Total over 1D / 1W / 1M / All or split by app, Needs you, your apps, a setup checklist, the live lens mirror (or the QR to link), Ask, the watchlist |
| **App pages** (8) | One per app, tabs by kind: Positions, Orders, Wallet, Earn, History, Settings (perps); Bets, Orders, Claim, History (Polymarket); Coins, Earn, History (wallets). Every row opens a sheet with its numbers, its actions through a read-back, a Share P/L card and 24 h market context from Nansen |
| **Markets** | Coins (Hyperliquid perps with price, 24 h, volume, funding, open interest, and which of your apps can trade each), Bets (trending, ending soon, new, nine categories), Watchlist |
| **Trade page** | Candles (1m–1d), order book with grouping, trades tape, and a ticket: market, limit, stop or TWAP, cross or isolated, leverage, size with Max, reduce-only, take profit and stop, which login to use; Prepare → read-back with a 2-minute countdown → Confirm → Review · Sending · Placed · Done |
| **Bet page** | Chance over time, outcomes, a ticket at market or limit, your bets with Sell and Claim |
| **Activity** | Everything Sōba did, filtered by kind, app and date, plus on-chain wallet history; each row opens its receipt |
| **Automate** | Shortcuts (a When → Do editor with a lens preview and Test on your glasses), price alerts, callers with hit rate, Follow and Mute |
| **Settings** | Sign-in methods and browsers, linked glasses with a 3D live lens, Telegram switches, the per-order cap and what one tap does |
| **Add money** | One dialog for every app: move, demo top-up, deposit address with a QR, or the app's own steps; the balance is watched while it is open |
| **Connect** | One dialog for all eight apps, each in its own way (see the table above); exchanges show Sōba's server IPs to lock the key to |
| **Shell** | ⌘K command menu (pages, apps, coins and bets, actions), ⌘J Ask, a bell with Pause 15 min, hide balances, the Real / Demo switch |

Public pages: the landing page with a scroll film of the G2 and a **playable lens** (start it and it runs the real lens on lent demo accounts, driven with the keyboard), [/try](https://usesoba.xyz/try), [/demo](https://usesoba.xyz/demo), /link, shared P/L cards (`/share/pnl`, with their own image). Sign-in: wallet (SIWE), Google, Telegram or an email code.

</details>

<details>
<summary><b>The phone page</b>: Sōba inside the Even app</summary>

[`apps/glasses/src/phone/status.ts`](apps/glasses/src/phone/status.ts). Before linking: the link code with a countdown, Open link page, Copy link, and Try on the glasses. Linked: whether Sōba and the glasses are online, worn or in the case; a mirror of the lens text; the Real / Demo switch; each app's state with a copyable fix link; an Alerts and requests switch; a switch per shortcut; Unlink. Links are copied rather than opened, so the page that drives the glasses stays open.

</details>

<details>
<summary><b>Shortcuts, price alerts and proposals</b>: When → Do, asked on the lens or in Telegram</summary>

A shortcut is one rule, **When** → **Do** ([`packages/core/src/shortcuts.ts`](packages/core/src/shortcuts.ts), [`apps/api/src/shortcuts`](apps/api/src/shortcuts)), up to 30 per person.

| When | Do it can take |
|---|---|
| Liquidation closer than N% | Tell me, close a part, add margin, move money in, cancel orders |
| Return on margin or open P/L crosses a line | Tell me, close, stop to entry, set a stop, set a target |
| Funding pays more than N% a year | Tell me, close |
| An order filled | Tell me, set a stop, set a target |
| A coin's price crosses a line | Tell me, close, stop to entry, stop, target, cancel, swap |
| A coin moves N% within up to 4 hours | Tell me, close, stop, cancel |
| A bet's odds cross or move | Tell me, sell the bet, buy more |
| An app's value or free money crosses a line | Tell me, move money |
| You say a phrase ("lock it in") | Protect all, lock profits, close all, close, stop to entry, stop, target, cancel |

Each rule repeats or runs once, has a cooldown (5 minutes to a day), and asks where you choose: the glasses, else Telegram; the glasses and Telegram; Telegram only; or the glasses only. 16 templates in 7 groups start new rules, and three notify-only starters come with every account. Rules are watched on the server even with nothing open ([`shortcuts/watcher.ts`](apps/api/src/shortcuts/watcher.ts)).

When a rule fires with a trade, it becomes a **proposal**: the exact orders and their read-back, with a countdown (30 seconds for market actions, 60 for stops, targets, margin and moves). On the lens it is a frame with Skip and Review; with the glasses off it is a Telegram message with Do it and Skip. Yes re-plans and re-checks everything before sending ([`shortcuts/propose.ts`](apps/api/src/shortcuts/propose.ts)); a step already sent is never replayed.

**Price alerts:** a watchlist of up to 12 coins or Polymarket outcomes, with up to three one-time lines each, re-armed by hand. Also: fills made outside Sōba, a call arriving, and money moving in a wallet (from a Nansen webhook).

</details>

<details>
<summary><b>Money readiness and Add money</b>: knowing the money is where the trade spends from</summary>

Before anything is sent, [`packages/core/src/readiness.ts`](packages/core/src/readiness.ts) answers one of nine states for the wallet a trade spends from: checking, ready, over, elsewhere ("$10,000 is on Binance spot, not futures"), in use, below the minimum, empty, no fees, unreadable. Each state has one line and one fix: a move inside Sōba, the app's own steps, Add money, or "use the most that fits". The same answer appears on the lens app home, in the read-back ("Uses $10 of $48 free"), on the website ticket, in a copied call (sized to what is free) and in a shortcut proposal.

**Add money** offers only the routes that exist for that app in that world: a move (Bybit and OKX Funding → trading, Binance spot ⇄ futures, Hyperliquid spot ⇄ perps), a demo top-up (Bybit and OKX Demo), a deposit address with a QR (exchanges, Polymarket's bridge, wallets), or the app's own steps (Hyperliquid's deposit page and Testnet faucet, Binance Demo) ([`apps/api/src/money/fund.ts`](apps/api/src/money/fund.ts)).

</details>

<details>
<summary><b>Try</b>: the whole product on demo accounts Sōba lends you</summary>

[`apps/api/src/try`](apps/api/src/try). A visitor becomes a guest and is lent demo logins held by "house" accounts that can never sign in: a shared Binance Demo login, and a seat (up to six) with its own Bybit Demo login today (a seat can also hold OKX Demo and Hyperliquid Testnet logins). A seat is leased under a Postgres advisory lock, kept alive every 5 minutes while the visitor's tab or lens is open, and returned after 12 idle minutes: its orders cancelled, its positions closed, topped up where the app allows, ready for the next visitor ([`try/flatten.ts`](apps/api/src/try/flatten.ts)). When every seat is taken, that app says it's busy and the rest still work; the next seat that comes back is lent to a waiting visitor within 5 minutes. Try starts from the website, from the landing page's playable lens, or from the lens's setup screen.

</details>

## Under the hood

How the promises above are kept, each with the file that keeps it.

<details>
<summary><b>One live engine per person</b></summary>

[`apps/api/src/live/user-live.ts`](apps/api/src/live/user-live.ts). One `UserLive` per person runs while someone is looking (worn glasses, an open website) or while a shortcut is armed, and sleeps 60 seconds after the last viewer leaves. Glasses get priority for Hyperliquid's ten WebSocket stream slots per IP; others are read over REST (positions every 5 s, orders and fills every 60 s). Exchanges stream positions and reconcile over REST every 20 s.

The deck is ranked: positions without a full stop before liquidation first, then the smallest distance to liquidation, then the largest P/L ([`cards/positions.ts`](apps/api/src/cards/positions.ts)); bets that can be claimed, then those ending within 24 hours. Structural changes push at once, price-only changes at most every 2 seconds. Fills are matched to resting stops and targets, so a fill reads "Stop hit", "Target hit" or "Liquidated", not just "Order filled". Alerts go to every worn pair of glasses, the website bell and Telegram, by the person's switches.

</details>

<details>
<summary><b>The availability graph: one answer to "can this run here, now?"</b></summary>

[`packages/core/src/graph.ts`](packages/core/src/graph.ts). `availability()` takes an app, Real or Demo, one of 18 actions, the login's state and the surface (lens, voice, website, Telegram, phone page), and returns either allowed or a condition with its words, its fix and the line the lens shows. The first failing check wins, in a fixed order: Demo offered, the app has the action, the action exists in Demo, region, login state (9 states, such as approval expired or trading paused), a one-balance account, a missing permission, and gaps a surface doesn't have (connecting is website-only, claiming needs a wallet). Every surface renders from it, so a paused Bybit reads the same reason and fix on all five ([`graph.test.ts`](packages/core/src/graph.test.ts)).

</details>

<details>
<summary><b>Sealed read-backs: what you read is what is sent</b></summary>

[`apps/api/src/trade/terms.ts`](apps/api/src/trade/terms.ts). When the server builds an action, it seals its terms: the action id, the time and the exact body, signed with HMAC-SHA256. The lens carries the sealed string and sends it back with the tap; nothing is stored on the server. The server runs it only if the seal is its own, for that action, under 15 minutes old, and the world still matches: a close or stop needs the same held size to the unit, the same stop being replaced, and the trigger still on the safe side of the mark; a bulk protect needs the same set of positions. Anything different comes back as a new read-back ("Order changed"), never a silent resend. Website and voice tickets are single-use and live 2 minutes ([`trade/tickets.ts`](apps/api/src/trade/tickets.ts)); a repeated tap with the same request id returns the first answer and never runs twice.

</details>

<details>
<summary><b>One money flow, and Unknown instead of a guess</b></summary>

[`apps/api/src/money/pipeline.ts`](apps/api/src/money/pipeline.ts) runs every send from every surface: lens, website, voice, copied call, shortcut, Telegram. It writes the Activity row first, as `sending`, with Sōba's own order id, so the order is on record before the app sees it. It waits 10 seconds for an answer. A network error, a 5xx or a timeout is **Unknown**, never failed, and new sends on that coin wait while it is open ([`money/desk.ts`](apps/api/src/money/desk.ts)).

[`money/reconcile.ts`](apps/api/src/money/reconcile.ts) then checks every 4 seconds for 2 minutes, trusting evidence in order: the app's late answer, the order found by Sōba's id, fills since the send, then a position change that matches. "Never arrived" needs 30 seconds and a missing order. After a restart, sends still open from the last 24 hours get a fresh check. The 13 states (draft, refused, review, sending, placed, unknown, done, partial, resting, approved, failed, expired, cancelled) live in [`packages/core/src/money.ts`](packages/core/src/money.ts).

**The per-order cap** ($100 to $5,000, default $1,000) counts only what adds risk: a new position's margin, added margin, a bet, a buy, an Earn deposit, a wallet send. Closing, stops, targets, cancels and selling are never blocked, because a cap must never stop you getting out ([`trade/orders.ts`](apps/api/src/trade/orders.ts)).

</details>

<details>
<summary><b>Keys, the vault and Real / Demo isolation</b></summary>

- **Vault** ([`apps/api/src/vault.ts`](apps/api/src/vault.ts)): every secret has its own random 256-bit data key and is encrypted with AES-256-GCM; the data key is wrapped by a master key that lives only in the server's environment. Both layers bind the row to its owner (`userId:secretId` as additional data), so a row copied to another user doesn't decrypt. Disconnecting deletes the secret in the same transaction. Wallet protocol sessions are sealed the same way; wallet keys are never held.
- **Key checks** ([`venues/cex/keys.ts`](apps/api/src/venues/cex/keys.ts)): Sōba asks each exchange what a key can do before storing it. Binance refuses keys with withdrawals enabled, Bybit with Withdraw, P2P, Pay or Card, OKX with withdraw, Coinbase with transfer. A refused key is never stored. Hyperliquid's agent is re-checked daily ([`live/agent-check.ts`](apps/api/src/live/agent-check.ts)).
- **Real and Demo**: one connection slot per app per world (a unique database index), separate clients per network, one world in view at a time, the world on every ticket, Activity row and receipt, and a review dropped if the world changes under it.
- **Production refuses to start** with the development vault key or auth secret ([`env.ts`](apps/api/src/env.ts)); the glasses package carries no keys.

</details>

<details>
<summary><b>Drawing for a 576 × 288 green display</b></summary>

[`packages/glass-format`](packages/glass-format) turns a card into a frame plan: a header, four body lines, a hint, and up to four picture tiles. Pictures are drawn as 4-bit greyscale ([`art.ts`](packages/glass-format/src/art.ts), [`pictures.ts`](packages/glass-format/src/pictures.ts)); text is measured with the firmware's own glyph widths so nothing is clipped mid-word. The plugin's renderer updates only the boxes that changed on the same screen, rebuilds the page otherwise, and times out a bridge call after 4 seconds ([`renderer.ts`](apps/glasses/src/glasses/renderer.ts)). The same navigator and templates draw the website's lens mirror, the playable landing lens and the developer sheet of every layout.

</details>

<details>
<summary><b>The glasses link: protocol, pairing and the socket</b></summary>

[`packages/core/src/protocol.ts`](packages/core/src/protocol.ts) defines the wire, validated with zod on both ends. The glasses send 15 message types (hello, act, menu, mute, view, voice, worn, skip, activityOlder, shortcut, ping and more, plus binary audio frames); the server sends 16 (pair, session, deck, interrupt, voice, voiceYes, actStatus, activity, prefs, withdraw, shortcuts, apps and more). A ping every 15 seconds; reconnects back off from 500 ms to 10 seconds. Pairing is the RFC 8628 device flow through Better Auth: a 10-minute code, polled every 3 seconds, ending in a token for that pair alone ([`gateway/pairing.ts`](apps/api/src/gateway/pairing.ts)). The website mirror has its own channel with 12 types ([`gateway/hub.ts`](apps/api/src/gateway/hub.ts)).

</details>

<details>
<summary><b>Data model and HTTP API</b></summary>

**22 tables** (Drizzle, [`apps/api/src/db/schema`](apps/api/src/db/schema), 12 migrations): users, sessions, accounts, verification, device codes and sign-in wallets (Better Auth); `vault_secret`; `connection` (one login per app and world, public facts only); `activity`; `user_settings`; `value_snapshot` (value over time, sampled hourly for apps nobody is watching); `glasses_link`; `wallet_kv`; `contact`; `watch_item` and `price_alert`; `shortcut`; `telegram_link` and its codes; `call_source`, `call_follow` and `trade_call` (the parsed ticket only).

**94 HTTP handlers and 3 WebSockets** ([`apps/api/src/routes`](apps/api/src/routes), [`app.ts`](apps/api/src/app.ts)): auth, connections (23 handlers: each app's connect, deposits, fund routes, pause, refresh), wallets pairing, contacts, activity, me, portfolio and history, trade (prepare, confirm, spot price and chart), ask (typed and voice), earn, watchlist, shortcuts, telegram, calls, glasses, a public market API, demo, try and the Telegram and Nansen webhooks; `/ws/glasses`, `/ws/mirror`, `/ws/demo`. Rate limits sit on every costly route (trade prepare and confirm 30 a minute, Ask 12 a minute, voice 6 commands a minute per pair, and more) ([`net/client-ip.ts`](apps/api/src/net/client-ip.ts)).

</details>

## How Sōba meets the hackathon

The organisers ask: *"Take the services people already use every day, starting with Telegram, and make them work on G2. It shows one thing that matters, then lets you act on it in seconds: reply by voice, confirm with a tap on the glasses or the R1 ring."*

| Criterion or requirement | How Sōba meets it | Where to check |
|---|---|---|
| **Usefulness on G2 · 30%** | The everyday moment is a trader away from the desk. Home ranks every app at a glance; Needs you surfaces only what's urgent; alerts arrive as frames with the safe choice first; While away sums up what happened when the glasses go back on. | [Home and Needs you](https://docs.usesoba.xyz/docs/glasses), [`cards/needs.ts`](apps/api/src/cards/needs.ts), frames above |
| **Read and write · 25%** | Every position, coin, bet, call and shortcut is actionable from the lens in two or three taps, with smart defaults (preset sizes you swipe through), or one sentence by voice; a spoken "yes" sends the read-back in front of you after a 5-second bar. | [Journey](#one-journey-on-bybit-demo), [`navigator.ts`](packages/glass-format/src/navigator.ts), [`voice/`](apps/api/src/voice) |
| **Technical execution · 20%** | Eight real integrations on Real and Demo, one availability graph, one money flow with sealed terms and Unknown reconciliation, a measured draw engine for the lens; 389 automated tests and CI on every push. | [Proof](#proof), [Under the hood](#under-the-hood), [`graph.ts`](packages/core/src/graph.ts), [`money/`](apps/api/src/money) |
| **UX for display and voice · 15%** | Every frame designed for 576 × 288 green on black: one thing per screen, a hint line naming what Tap does, 18 picture layouts each with a text twin, read-backs that fit or refuse to send, a live caption while you speak. | [Lens templates](packages/glass-format/src/templates.ts), [On the lens](#everything-sōba-does), [docs](https://docs.usesoba.xyz/docs/glasses) |
| **Business potential and safety · 10%** | No custody, no withdrawals, sealed read-backs, a per-order cap, Demo clearly marked; Try gives anyone the full product on lent demo accounts. | [Safe by construction](#safe-by-construction), [vault and keys](#under-the-hood), [usesoba.xyz/try](https://usesoba.xyz/try) |
| *"Use only the apps listed in the tracks you enter"* | Track 02 (Hyperliquid, Polymarket, Gram Wallet, Trust Wallet) and Track 03 (Binance, OKX, Bybit, Coinbase), with Telegram as the delivery and calls layer. | [`packages/core/src/venues.ts`](packages/core/src/venues.ts) |
| *"Demos use testnet, paper trading or read-only data. Do not hold user funds."* | Demos run on Hyperliquid Testnet and exchange Demo accounts; Sōba never holds or withdraws funds. | [Proof](#proof) |
| *"Never commit API keys or secrets."* | Keys live in an encrypted vault on the server; the repository has only `.env.example` files, and a secrets scan of all history is clean. | [`apps/api/.env.example`](apps/api/.env.example), [`.gitleaksignore`](.gitleaksignore) |
| *"Say in your README what existed before Nov 23"* | Nothing: the repository starts on 24 November 2026. | [Built during Heads Up](#built-during-heads-up) |
| *A public repository with a README that explains setup* | This README, and [Run it locally](#run-it-locally). | Below |

The tracks' own examples, and where each one is in Sōba:

| Track example (verbatim) | In Sōba |
|---|---|
| *"Check a wallet balance, live odds or an open position"* (02) | Home and each app home on the lens; Polymarket odds as a YES meter; a position's detail with its distance to liquidation |
| *"Place a testnet bet or order by voice and confirm with one tap"* (02) | "Long BTC 10x with 50 dollars" on Hyperliquid Testnet becomes a read-back; Tap sends it. Bets are Real only, because Polymarket has no testnet for users |
| *"Follow PnL, positions and price alerts during a trading session"* (03) | Home's day P/L, Needs you, fills read as "Stop hit" or "Target hit", price alerts and shortcuts |
| *"Confirm quick actions like 'Move $500 from spot to margin? Yes / No'"* (03) | Move between spot and futures (Binance) or Funding and trading (Bybit, OKX) as a read-back; Add money offers it when the money is in the wrong wallet |
| *Best Telegram integration* | Alerts, receipts and proposals when the glasses are off; calls read from forwards, groups and channels, copied after a read-back and scored per caller; Ask by voice note; a picture home panel ([Telegram](#everything-sōba-does)) |

## Proof

**Hyperliquid Testnet, through Sōba's own trade path.** On 27 November 2026 Sōba sent real Testnet orders on [`0x18fb…6b78`](https://app.hyperliquid-testnet.xyz/explorer/address/0x18fb4f6679dcb927ef70b3b9be8b0440e7836b78): a BTC long opened with a stop and a target, the stop and the target each moved, an ETH short with its own stop, two limits left resting and cancelled by their order ids, leverage changed from 5x to 3x, half a position closed, then everything closed. Each fill:

| Time (UTC) | Fill | Transaction |
|---|---|---|
| 19:01 | Open BTC long 0.00195 at 61,284 | [`0xd9931b…35f9`](https://app.hyperliquid-testnet.xyz/explorer/tx/0xd9931b3263e35c0edb0c042f24340e0000ce3317fee67ae07d5bc68522e735f9) |
| 19:01 | Open ETH short 0.0357 at 1,676.6 | [`0x0da657…0ad2`](https://app.hyperliquid-testnet.xyz/explorer/tx/0x0da65799268630e80f20042f2434660102006f7ec1894fbab16f02ebe58a0ad2) |
| 19:02 | Close half the BTC long, 0.00097 at 61,242 | [`0x6f55a4…2c87`](https://app.hyperliquid-testnet.xyz/explorer/tx/0x6f55a4ba03f8529c70cf042f24353b010800bc9f9efb716e131e500cc2fc2c87) |
| 19:02 | Close the ETH short, 0.0357 at 1,680 | [`0xff21f6…8aab`](https://app.hyperliquid-testnet.xyz/explorer/tx/0xff21f6c151ffb0c0009b042f2435b50106000ea6ecf2cf93a2eaa21410f38aab) |
| 19:02 | Close the rest of BTC, 0.00098 at 61,278 | [`0x3ab8b1…4af9`](https://app.hyperliquid-testnet.xyz/explorer/tx/0x3ab8b198807c710f3c32042f2435e4010300c97e1b7f8fe1de815ceb3f704af9) |
| 19:05 | Open BTC long 0.00195 at 61,322, then stop and target moved | [`0xeeec4f…6593`](https://app.hyperliquid-testnet.xyz/explorer/tx/0xeeec4ff937328ba8f066042f243ccd01020067ded235aa7a92b4fb4bf6366593) |
| 19:05 | Close all BTC, 0.00195 at 61,271 | [`0x90ca89…333f`](https://app.hyperliquid-testnet.xyz/explorer/tx/0x90ca89101d6159549244042f243e79010100a0f5b864782634933462dc65333f) |

The orders that did not fill (the resting limits, the stop and target placements and their cancels) are on the same account page.

**Bybit Demo, on the lens.** The [journey above](#one-journey-on-bybit-demo): a market long, a limit read back, resting, opened from its receipt and cancelled, and leverage changed, all through the simulator.

**Tests and CI.** 389 automated tests (`node:test`): 339 for the server (venues, money flow, reconciliation, sealed terms, cards, voice, shortcuts, calls, Try), 24 for the lens navigator and layouts, 26 for the core graph, readiness and money states. Every push to `main` runs Biome, TypeScript, the tests, a design-token check and the website and plugin builds ([workflow](.github/workflows/ci.yml)).

## Code map

```
apps/
  api/          Hono server (Node 24)
    src/live/       the live engine per person (user-live.ts), login state, Hyperliquid agent check
    src/venues/     hyperliquid/ · cex/ (Binance, Bybit, OKX) · coinbase/ · polymarket/ · paper/ (sandbox)
    src/wallets/    Gram (TON Connect, STON.fi, Tonstakers) and Trust (WalletConnect, Uniswap, Aave, Lido)
    src/money/      the one money flow, Unknown reconciliation, delivery, Add money routes
    src/trade/      sealed terms, order rules and the per-order cap, tickets
    src/cards/      what the lens shows: positions, bets, apps, Needs you, calls, proposals
    src/gateway/    /ws/glasses, pairing, the website mirror
    src/voice/      live speech-to-text, the intent reader, checks against your accounts, spoken yes
    src/telegram/   the bot, its pictures (render/), Ask, alerts, summaries
    src/calls/      reading, tracking and scoring trade calls
    src/shortcuts/  proposals and the watcher
    src/try/        lending demo seats and returning them clean
    src/vault.ts    envelope encryption for every key
    src/routes/     the HTTP API
    src/db/schema/  22 tables (Drizzle)
  web/          Next.js 16 website: landing, /try, /demo, /link, and the app under /app
  glasses/      Even Hub plugin: input, renderer, voice, the phone page (src/phone)
packages/
  core/         the availability graph, money readiness, money states, shortcuts, the wire protocol, constants
  glass-format/ the navigator, 18 Lens 3.0 templates, pictures, font metrics, the socket client
  brand/        the mark, the colours, the QR drawer
docs/         docs.usesoba.xyz (Fumadocs, its own project), with llms.txt and llms-full.txt
.github/      CI, README pictures, Mermaid sources, submission fields
```

The files to read first: [`graph.ts`](packages/core/src/graph.ts), [`user-live.ts`](apps/api/src/live/user-live.ts), [`pipeline.ts`](apps/api/src/money/pipeline.ts), [`terms.ts`](apps/api/src/trade/terms.ts), [`navigator.ts`](packages/glass-format/src/navigator.ts), [`main.ts`](apps/glasses/src/main.ts) and [`bot.ts`](apps/api/src/telegram/bot.ts).

## Run it locally

You need Node 24, pnpm 11 and Docker.

```bash
git clone https://github.com/Blockchain-Oracle/soba.git
cd soba
pnpm install
pnpm db:up
```

Copy the example settings and fill in what you need (each line says what it's for; everything optional can stay empty):

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
cp apps/glasses/.env.example apps/glasses/.env
```

Start the API (port 8787, it migrates the database on start), the website (3210) and the glasses plugin (5173) together:

```bash
pnpm dev
```

Then open the glasses in the Even Hub simulator, from a second terminal:

```bash
pnpm --filter @soba/glasses simulate
```

The lens shows a link code: sign in at http://localhost:3210, open **Link glasses**, and type it. Or tap **Try** on the lens for demo accounts, if you set the `TRY_*` settings.

What the optional settings turn on (names only; values go in `apps/api/.env`):

| Setting | Turns on |
|---|---|
| `ELEVENLABS_API_KEY` | Voice on the glasses, the website mic and Telegram voice notes |
| `OPENAI_API_KEY` | Ask, spoken commands and reading trade calls |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` | The Telegram bot (long polling in development) |
| `REOWN_PROJECT_ID` (and `NEXT_PUBLIC_REOWN_PROJECT_ID` for the website) | Wallet sign-in, Trust Wallet, and wallet approvals for Hyperliquid and Polymarket |
| `UNISWAP_API_KEY` | Trust Wallet swaps |
| `POLYMARKET_BUILDER_*` | Polymarket trading |
| `NANSEN_API_KEY`, `NANSEN_WEBHOOK_SECRET` | Market context, wallet P/L and wallet-move alerts |
| `GOOGLE_CLIENT_*`, `TELEGRAM_OIDC_*`, `RESEND_API_KEY` | Google and Telegram sign-in, emailed sign-in codes (codes show on the page in development) |
| `TRY_BINANCE_DEMO`, `TRY_BYBIT_DEMO`, `TRY_OKX_DEMO`, `TRY_HL_WALLETS` | Try's lent demo accounts |

### Getting Sōba onto a G2

Sōba runs inside the **Even Realities** app ([App Store](https://apps.apple.com/app/even-realities/id6747017725) · [Google Play](https://play.google.com/store/apps/details?id=com.even.sg); "Even G1" is the older glasses' app). An `.ehpk` is not installed by opening it: it goes through the [Even Hub developer portal](https://hub.evenrealities.com). Sōba is uploaded there as `trade.soba.glasses`: 0.1.4 is the **Beta**, and 0.1.3 is in Even's review for the public Even Hub store. Until it is listed, a G2 owner asks for the Beta at **[usesoba.xyz/get](https://usesoba.xyz/get)** with their Even account's email, accepts Even's invite, and installs Sōba from their **Even Hub profile** in the Even app. The same package is attached to the [latest release](https://github.com/Blockchain-Oracle/soba/releases/latest).

To build it yourself (it lands in `apps/glasses/soba.ehpk`, pointed at usesoba.xyz), then upload it to your own Even Hub project (`evenhub upload soba.ehpk -m "…"`; change `package_id` first, since `trade.soba.glasses` is taken):

```bash
pnpm --filter @soba/glasses run pack
```

Checks: `pnpm lint`, `pnpm typecheck`, and `pnpm -r --if-present test`.

## Built during Heads Up

Everything in this repository was written during the build week: the first commit is from 24 November 2026. It uses open-source libraries and the public APIs of the apps above, and it was written with AI-assisted coding.

## Scope notes

- **Built and tested in the Even Hub simulator, the way Heads Up sets it** ("No glasses needed: build and test in the free Even Hub simulator"). Every lens frame and walk in this README comes from it, driven through the Even Hub SDK exactly as the G2 drives it. Sōba is also packaged and on Even Hub: a Beta that G2 owners can install today, and in Even's review for the public store. The temple pad and the R1 ring send the same gesture family through the SDK, so both drive every screen.
- Demo money is the apps' own: Hyperliquid Testnet, and Binance, Bybit and OKX Demo. Coinbase and Polymarket offer no demo mode to ordinary users (Polymarket's only sandbox, NEX on Polygon Amoy, is by application), so their demos use public accounts, read-only.
- Try lends Binance Demo (shared) and Bybit Demo seats today; Hyperliquid Testnet seats are added once they are funded.
- Testnet order books are thin: a Hyperliquid Testnet spot swap of HYPE found no sellers during the run above.
- Claiming a won bet is signed by your wallet on the website; the lens sends the claim link to Telegram. Calls are copied on the lens or in Telegram; the website shows and scores them. OKX has no Earn in Sōba.
- Exchange keys are checked when connected; a later permission change shows up as an error from the exchange. Hyperliquid's agent is re-checked daily.
- Voice and call reading need an ElevenLabs and an OpenAI key. Market context cards and wallet P/L use Nansen's data as a supporting source.

## License

Made by **Abubakr Jimoh**. [MIT licensed](LICENSE).
