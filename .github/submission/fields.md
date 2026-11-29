# Heads Up submission: fields to paste

DoraHacks' authenticated form fields and their limits weren't published; these follow the event's own list ("a public repository with a README that explains setup; a demo video of up to 3 minutes; a short description: the problem, who it is for, how it works, and the track; optional feature requests; optional `.ehpk`"). Limits are unverified, so the tagline stays under 200 characters.

## Name

Sōba

## Tagline (148 characters)

Your trading day on Even G2: eight trading apps and Telegram, riskiest first, in one glance. Act with a tap or a sentence, always after a read-back.

## Tracks

- Main: **Track 02 · Crypto & DeFi** (Hyperliquid, Polymarket, Gram Wallet, Trust Wallet)
- Second: **Track 03 · Exchanges & Stocks** (Binance, OKX, Bybit, Coinbase)
- Special prize: **Best Telegram integration**

## Short description

**The problem.** Active traders spread their money across several apps: perps on Hyperliquid and Bybit, bets on Polymarket, coins in a wallet, trade ideas in Telegram channels. The moment that matters comes when they're away from the desk. Today a notification says a price moved, not which position it hurts; they unlock the phone, open each exchange, find the position, and type a stop or a close by hand, one app at a time. Copying a Telegram call means leaving Telegram and typing the trade again.

**Who it's for.** People who trade crypto perps, prediction markets and wallets across more than one app, and want to stay on top of them without living on a screen.

**How it works.** Sōba connects the apps people already use (Hyperliquid, Binance, Bybit, OKX, Coinbase, Polymarket, Gram Wallet, Trust Wallet) and Telegram, and shows on the G2 lens the one thing that needs you, ranked across all of them: a position near liquidation, a call to copy, a shortcut asking. Tap, the R1 ring, or a sentence ("close half my ETH") opens a read-back with exact numbers; Tap sends it. Sōba checks it can run (allowed, within your limit, money where it needs to be), sends it, and reports the result on the lens, the website and Telegram. It never holds or withdraws funds. Try it with no sign-up on practice accounts Sōba lends you.

**Track.** Crypto & DeFi, with Exchanges & Stocks, and Telegram for alerts, receipts and trade calls (Best Telegram).

## Links

- Repository: https://github.com/Blockchain-Oracle/soba
- Live app: https://usesoba.xyz (Try, no sign-up: https://usesoba.xyz/try)
- Demo page: https://usesoba.xyz/demo
- Demo video (YouTube): https://youtu.be/T0QYfNxTAhw
- Docs and judges' guide: https://docs.usesoba.xyz/docs/build/judges
- The whole docs as one text file, for AI-assisted review: https://docs.usesoba.xyz/llms-full.txt
- Telegram bot: https://t.me/soba1_bot
- Hyperliquid Testnet proof: https://app.hyperliquid-testnet.xyz/explorer/address/0x18fb4f6679dcb927ef70b3b9be8b0440e7836b78

## Feature requests (optional, up to 5)

1. **Even Hub SDK:** a way for a plugin's alerts to reach the lens when another app is in front, so a liquidation warning isn't missed while the wearer is elsewhere.
2. **Even Hub SDK:** an event when the system menu closes after an item is picked; today the plugin only learns it on the next gesture, so the screen behind it can't redraw at once.
3. **Polymarket:** a public practice network for ordinary accounts; the only sandbox (NEX on Polygon Amoy) is by application, so bets can't be demonstrated without real money.
4. **Hyperliquid:** Testnet USDC for a new address without a mainnet deposit first, so practice accounts can be set up for people trying an app.
5. **Bybit:** demo-only API keys and more than one demo account per real account, so a product can lend practice seats without anyone's real key.

## Packaged build (optional)

Attached to the GitHub release: https://github.com/Blockchain-Oracle/soba/releases/tag/v0.1.4 (`soba.ehpk`, SHA-256 `a7bcfc134fc9316e19680b36a37ed04cd0fd7b7a4fe491b04519b4382e76012b`). On Even Hub as `trade.soba.glasses`: 0.1.4 is the Beta G2 owners can install, and 0.1.3 is in Even's store review. Rebuild it with `pnpm --filter @soba/glasses run pack` (Even Hub CLI 0.2, SDK 0.0.16, network allowed to api.usesoba.xyz only, G2 or phone microphone).

## Deliverables

| Item | Status |
|---|---|
| Public GitHub repository with a README that explains setup | Public: https://github.com/Blockchain-Oracle/soba |
| Demo video, 3 minutes or less | https://youtu.be/T0QYfNxTAhw (2:57): the Even Hub simulator, the website lens and Telegram on the demo account, with real Hyperliquid Testnet orders; also at https://usesoba.xyz/demo with chapters |
| Short description (problem, who, how, track) | Above |
| Feature requests (optional) | Above |
| `.ehpk` (optional) | On the v0.1.4 release and on Even Hub (0.1.4 Beta, 0.1.3 in store review) |
