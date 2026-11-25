import { HyperliquidError } from '@nktkas/hyperliquid'
import { formatPrice, formatSize } from '@nktkas/hyperliquid/utils'
import { type Mode, PRESETS } from '@soba/core'
import { formatQty, formatUsdPrice } from '../../cards/numbers'
import type { OpenOrder, OpenResult } from '../types'
import { agentExchange, converter, info } from './clients'

/**
 * Open a position on Hyperliquid with the user's agent key (copying a call):
 * cross leverage capped at the coin's maximum, an IOC entry with a small price
 * buffer (the SDK's market-order pattern), then the call's stop and first
 * target as reduce-only triggers on the filled size.
 */
export async function openHyperliquid(input: {
  mode: Mode
  agentKey: `0x${string}`
  order: OpenOrder
}): Promise<OpenResult> {
  const { mode, order } = input
  const coin = order.symbol
  try {
    const conv = await converter(mode, coin)
    const asset = conv.getAssetId(coin)
    const szDecimals = conv.getSzDecimals(coin)
    if (asset === undefined || szDecimals === undefined) {
      return { ok: false, headline: `${coin} isn’t on Hyperliquid`, detail: mode === 'test' ? 'Testnet' : '' }
    }
    const [meta, mids] = await Promise.all([info[mode].meta(), info[mode].allMids()])
    const maxLeverage = meta.universe.find((u) => u.name === coin)?.maxLeverage ?? order.leverage
    const leverage = Math.max(1, Math.min(Math.floor(order.leverage), maxLeverage))
    const mark = Number(mids[coin])
    if (!(mark > 0)) return { ok: false, headline: `No price for ${coin} right now` }

    const exchange = agentExchange(mode, input.agentKey)
    await exchange.updateLeverage({ asset, isCross: true, leverage })
    const size = formatSize((order.marginUsd * leverage) / mark, szDecimals)
    if (!(Number(size) > 0))
      return { ok: false, headline: 'Too small to open', detail: `Raise the copy size for ${coin}` }
    const isBuy = order.side === 'long'
    const entry = await exchange.order({
      orders: [
        {
          a: asset,
          b: isBuy,
          p: formatPrice(
            mark * (isBuy ? 1 + PRESETS.marketSlippage : 1 - PRESETS.marketSlippage),
            szDecimals,
          ),
          s: size,
          r: false,
          t: { limit: { tif: 'Ioc' } },
        },
      ],
      grouping: 'na',
    })
    const status = entry.response.data.statuses[0]
    if (!(typeof status === 'object' && 'filled' in status)) {
      return { ok: false, headline: 'Not filled', detail: 'No liquidity at that price. Nothing opened.' }
    }
    const filled = Number(status.filled.totalSz)
    const avgPx = Number(status.filled.avgPx)

    // Protect the fill: the call's stop, then its first target, closing the filled size.
    const protect = [
      order.stop !== null ? { price: order.stop, tpsl: 'sl' as const } : null,
      order.takeProfit !== null ? { price: order.takeProfit, tpsl: 'tp' as const } : null,
    ].filter((p) => p !== null)
    let protectNote = ''
    if (protect.length) {
      try {
        await exchange.order({
          orders: protect.map((p) => ({
            a: asset,
            b: !isBuy,
            // A market trigger still needs a worst price: the buffer past the trigger.
            p: formatPrice(
              !isBuy ? p.price * (1 + PRESETS.marketSlippage) : p.price * (1 - PRESETS.marketSlippage),
              szDecimals,
            ),
            s: formatSize(filled, szDecimals),
            r: true,
            t: { trigger: { isMarket: true, triggerPx: formatPrice(p.price, szDecimals), tpsl: p.tpsl } },
          })),
          grouping: 'positionTpsl',
        })
      } catch (error) {
        protectNote = ' · stop not set, add it on the card'
        console.warn(`[hyperliquid] protect after open failed: ${String(error).slice(0, 120)}`)
      }
    }
    return {
      ok: true,
      headline: `Opened ${formatQty(filled)} ${coin} ${order.side}`,
      detail: `at ${formatUsdPrice(avgPx)} · ${leverage}x${protectNote}`,
      venueRef: String(status.filled.oid),
      fillPrice: avgPx,
      size: filled,
      leverage,
    }
  } catch (error) {
    const message = error instanceof HyperliquidError ? error.message : String(error)
    return { ok: false, headline: 'Hyperliquid said no', detail: message.slice(0, 80) }
  }
}
