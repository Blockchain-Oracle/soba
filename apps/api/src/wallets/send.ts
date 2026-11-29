import { VENUES } from '@soba/core'
import { erc20Abi } from 'viem'
import type { ConnectionRow } from '../connections/repo'
import { isServerWallet, serverEvmSend, serverTonSend, walletName } from '../demo/wallet'
import type { ContactRow } from './contacts'
import { publicClientFor } from './evm/balances'
import { caip, chainForMode, explorerTxUrl, type WalletChain } from './evm/chains'
import { wcSend, wcSessionAlive } from './evm/walletconnect'
import { waitForTonTx } from './ton/chain'
import { commentPayload, restoreTon, tonSend } from './ton/connect'

/**
 * A send from the glasses: always to a saved contact, always the contact's
 * preset amount, always approved by the person in their own wallet. Sōba
 * builds the request; the wallet signs it (or not).
 */

/** The note TON sends carry, so the recipient sees where it came from. */
const TON_COMMENT = 'Sōba'
/** How long Sōba watches for an EVM transaction to be mined after approval. */
const EVM_RECEIPT_MS = 120_000

export function sendActionId(connectionId: string, contactId: string): string {
  return `send:${connectionId}:${contactId}`
}

export function decodeSendAction(id: string): { connectionId: string; contactId: string } | null {
  const [kind, connectionId, contactId] = id.split(':')
  return kind === 'send' && connectionId && contactId ? { connectionId, contactId } : null
}

/** "1 TON", "0.05 ETH", "12.5 USDC": no trailing zeros, at most 6 decimals. */
export function amountText(amount: number, asset: string): string {
  return `${Number(amount.toFixed(6))} ${asset}`
}

export function shortAddress(address: string): string {
  return address.length > 14 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address
}

/**
 * Where a contact's preset goes from this wallet in this mode, or null when it
 * can't (other family, a network the wallet didn't approve, USDT on a testnet).
 */
export function sendRoute(conn: ConnectionRow, contact: ContactRow): { chain: WalletChain | null } | null {
  if (conn.venue === 'gram') return contact.family === 'ton' ? { chain: null } : null
  if (conn.venue !== 'trust' || contact.family !== 'evm' || !contact.chain) return null
  const chain = chainForMode(contact.chain, conn.mode)
  if (!chain) return null
  const approved = Array.isArray(conn.meta.chains) ? (conn.meta.chains as string[]) : []
  if (!approved.includes(caip(chain))) return null
  if (contact.asset !== chain.native && !chain.tokens.some((t) => t.symbol === contact.asset)) return null
  return { chain }
}

/** What the glasses say for a send: the button, then the read-back. */
export function sendWords(
  conn: ConnectionRow,
  contact: ContactRow,
  chain: WalletChain | null,
): { label: string; readBack: string[] } {
  const amount = amountText(contact.amount, contact.asset)
  const label = `Send ${amount} to ${contact.name}`
  return {
    label: label.length > 40 ? `${label.slice(0, 39)}…` : label,
    readBack: [
      `Send ${amount}${chain ? ` on ${chain.name}` : ''}?`,
      `To ${contact.name} ${shortAddress(contact.address)}`,
      // The demo wallet has no app to approve in: Sōba signs it once you tap.
      isServerWallet(conn) ? 'Sōba signs it from the demo wallet' : `Approve in ${VENUES[conn.venue].name}`,
    ],
  }
}

/** Whether the wallet session is still there to ask (the person may have ended it in the app). */
export async function walletSessionReady(conn: ConnectionRow): Promise<boolean> {
  if (isServerWallet(conn)) return true
  if (conn.venue === 'gram') return restoreTon(conn.id)
  if (conn.venue === 'trust' && typeof conn.meta.topic === 'string') {
    return wcSessionAlive(conn.meta.topic).catch(() => false)
  }
  return false
}

export interface SendOutcome {
  ok: boolean
  headline: string
  detail?: string
  /** Explorer link to the transaction. */
  url?: string
  /** The transaction hash, for the receipt. */
  ref?: string
}

/** A wallet's refusal or failure, in a line: declined, expired, short of money, or just didn't. */
export function explain(error: unknown, wallet: string): SendOutcome {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error)
  if (/reject|declin|cancel|denied/i.test(message)) return { ok: false, headline: `Declined in ${wallet}` }
  if (/expire|timeout|timed out|abort/i.test(message)) {
    return { ok: false, headline: 'No answer in 5 minutes', detail: 'Nothing was sent' }
  }
  if (/insufficient|balance/i.test(message))
    return { ok: false, headline: 'Not enough to send', detail: 'Nothing was sent' }
  return {
    ok: false,
    headline: `${wallet} didn’t send it`,
    detail: 'Check the app; nothing was sent from Sōba',
  }
}

/**
 * Ask the wallet and wait for the answer, then for the chain: resolves when
 * the person approved and the transaction landed (or didn't land in time,
 * which is still a success to report), declined, or let it expire.
 */
export async function runSend(
  conn: ConnectionRow,
  contact: Pick<ContactRow, 'name' | 'address' | 'amount' | 'asset'>,
  chain: WalletChain | null,
): Promise<SendOutcome> {
  const wallet = walletName(conn)
  const amount = amountText(contact.amount, contact.asset)
  const headline = `Sent ${amount} to ${contact.name}`
  const server = isServerWallet(conn)
  try {
    if (conn.venue === 'gram') {
      const boc = server
        ? await serverTonSend(conn, [
            {
              address: contact.address,
              amount: String(BigInt(Math.round(contact.amount * 1e9))),
              payload: commentPayload(TON_COMMENT),
            },
          ])
        : await tonSend({
            connectionId: conn.id,
            mode: conn.mode,
            to: contact.address,
            amount: contact.amount,
            comment: TON_COMMENT,
          })
      const landed = await waitForTonTx(boc, conn.mode)
      return landed
        ? { ok: true, headline, detail: 'Confirmed on TON', url: landed.url, ref: landed.hash }
        : {
            ok: true,
            headline,
            detail: server ? 'Sent; landing on TON shortly' : 'Approved; landing on TON shortly',
          }
    }
    if (!chain) throw new Error('Unknown network')
    const topic = String(conn.meta.topic ?? '')
    const decimals =
      contact.asset === chain.native
        ? undefined
        : Number(
            await publicClientFor(chain).readContract({
              address: chain.tokens.find((t) => t.symbol === contact.asset)!.address,
              abi: erc20Abi,
              functionName: 'decimals',
            }),
          )
    const hash = server
      ? await serverEvmSend(conn, {
          chainKey: chain.key,
          to: contact.address as `0x${string}`,
          asset: contact.asset,
          amount: contact.amount,
          decimals,
        })
      : await wcSend({
          topic,
          from: conn.accountRef as `0x${string}`,
          to: contact.address as `0x${string}`,
          chainKey: chain.key,
          asset: contact.asset,
          amount: contact.amount,
          decimals,
        })
    const url = explorerTxUrl(chain, hash) ?? undefined
    const receipt = await publicClientFor(chain)
      .waitForTransactionReceipt({ hash, timeout: EVM_RECEIPT_MS })
      .catch(() => null)
    if (receipt?.status === 'reverted') {
      return {
        ok: false,
        headline: 'The transaction failed',
        detail: `${chain.name} reverted it`,
        url,
        ref: hash,
      }
    }
    return {
      ok: true,
      headline,
      detail: receipt
        ? `Confirmed on ${chain.name}`
        : `${server ? 'Sent' : 'Approved'}; landing on ${chain.name} shortly`,
      url,
      ref: hash,
    }
  } catch (error) {
    return server ? explainServer(error) : explain(error, wallet)
  }
}

/** The demo wallet's failures: no app, no one to decline; short of test coins, or the network said no. */
function explainServer(error: unknown): SendOutcome {
  const message = error instanceof Error ? error.message : String(error)
  if (/insufficient|balance|funds|not enough/i.test(message))
    return { ok: false, headline: 'Not enough test coins', detail: 'Nothing was sent' }
  return { ok: false, headline: 'The demo wallet couldn’t send it', detail: 'Nothing was sent' }
}
