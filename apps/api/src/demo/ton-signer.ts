import {
  Address,
  beginCell,
  Cell,
  external,
  internal,
  loadStateInit,
  SendMode,
  storeMessage,
} from '@ton/core'
import { mnemonicNew, mnemonicToPrivateKey } from '@ton/crypto'
import { TonClient, WalletContractV4 } from '@ton/ton'
import { env } from '../env'
import type { TonMessage } from '../wallets/ton/connect'

/**
 * The Sōba demo wallet's TON side: a v4 wallet on TON testnet whose mnemonic
 * Sōba holds, so its sends are signed here. It returns the signed external
 * message (BOC), exactly what a TON Connect wallet hands back, so the same
 * `waitForTonTx` finds the transaction. Testnet only.
 */

/** toncenter's testnet JSON-RPC, with Sōba's key when set (keyless allows about one call a second). */
const TESTNET_RPC = 'https://testnet.toncenter.com/api/v2/jsonRPC'
const client = new TonClient({
  endpoint: TESTNET_RPC,
  timeout: 20_000,
  ...(env.TONCENTER_API_KEY ? { apiKey: env.TONCENTER_API_KEY } : {}),
})
const SPACING_MS = env.TONCENTER_API_KEY ? 150 : 1_100

/** Space our calls to toncenter's pace and retry a 429 a few times. */
let last = 0
async function paced<T>(call: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const wait = last + SPACING_MS * (attempt + 1) - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    last = Date.now()
    try {
      return await call()
    } catch (error) {
      if (attempt >= 4 || !/429|rate/i.test(String(error))) throw error
    }
  }
}

async function walletOf(mnemonic: string) {
  const key = await mnemonicToPrivateKey(mnemonic.split(' '))
  return { key, wallet: WalletContractV4.create({ workchain: 0, publicKey: key.publicKey }) }
}

/** A friendly address carries its bounce flag; a raw one is a contract's, bounceable (TON Connect's rule). */
function bounceOf(address: string): boolean {
  return Address.isFriendly(address) ? Address.parseFriendly(address).isBounceable : true
}

/** A testnet address, the way wallets show it before first use (non-bounceable). */
const friendly = (address: Address) => address.toString({ testOnly: true, bounceable: false })

export async function newTonWallet(): Promise<{ mnemonic: string; address: string }> {
  const words = await mnemonicNew(24)
  const { wallet } = await walletOf(words.join(' '))
  return { mnemonic: words.join(' '), address: friendly(wallet.address) }
}

export async function tonAddressOf(mnemonic: string): Promise<string> {
  return friendly((await walletOf(mnemonic)).wallet.address)
}

/** Balance in nanotons. */
export async function tonBalance(address: string): Promise<bigint> {
  return paced(() => client.getBalance(Address.parse(address)))
}

/**
 * Sign one transaction of up to four messages and hand it to the network.
 * The first send also deploys the wallet (its state init rides along).
 * `carryAll` sends everything left, closing out the wallet's balance.
 */
export async function tonServerSend(input: {
  mnemonic: string
  messages: TonMessage[]
  carryAll?: boolean
}): Promise<string> {
  if (input.messages.length === 0) throw new Error('Nothing to send')
  if (input.messages.length > 4) throw new Error('A v4 wallet signs at most four messages at once')
  const { key, wallet } = await walletOf(input.mnemonic)
  const opened = client.open(wallet)
  const deployed = await paced(() => client.isContractDeployed(wallet.address))
  const seqno = deployed ? await paced(() => opened.getSeqno()) : 0
  const body = wallet.createTransfer({
    seqno,
    secretKey: key.secretKey,
    sendMode: input.carryAll ? SendMode.CARRY_ALL_REMAINING_BALANCE : SendMode.PAY_GAS_SEPARATELY,
    messages: input.messages.map((m) =>
      internal({
        to: m.address,
        // @ton/core bounces by default whatever the address says: take the flag from a friendly
        // address (a fresh, undeployed wallet is written non-bounceable, so its coins stay).
        bounce: bounceOf(m.address),
        value: BigInt(m.amount),
        body: m.payload ? Cell.fromBase64(m.payload) : undefined,
        init: m.stateInit ? loadStateInit(Cell.fromBase64(m.stateInit).beginParse()) : undefined,
      }),
    ),
  })
  const message = external({ to: wallet.address, init: deployed ? undefined : wallet.init, body })
  const boc = beginCell().store(storeMessage(message)).endCell().toBoc()
  await paced(() => client.sendFile(boc))
  return boc.toString('base64')
}
