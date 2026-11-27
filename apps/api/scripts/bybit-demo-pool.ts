/**
 * Try's Bybit seats (`37-try-and-first-run.md` §7): one Bybit Demo account per
 * visitor. Bybit gives one demo account per real account, so the seats are your
 * main account's demo plus one demo per subaccount (5 subaccounts allowed,
 * 20 for VIP): up to 6 seats.
 *
 * RUN THIS ON YOUR OWN LAPTOP, never on the server. It uses your REAL Bybit main
 * key (in a file, so it isn't in your shell history) only to create the
 * subaccounts and the demo keys; that key is never saved anywhere by this
 * script. What it writes is the DEMO keys only (practice money), as the JSON
 * Sōba's TRY_BYBIT_DEMO secret takes.
 *
 *   pnpm --filter @soba/api exec tsx scripts/bybit-demo-pool.ts \
 *     --key-file ~/bybit-main.json --out ~/soba-try-bybit.json [--seats 6] [--go]
 *
 * ~/bybit-main.json: {"apiKey": "...", "secret": "..."} for your real main
 * account, with "Account Transfer" and "Subaccount" permissions. Without --go it
 * only says what it would do. Each Bybit answer is printed (never a key).
 */
import { chmodSync, readFileSync, writeFileSync } from 'node:fs'
import ccxt from 'ccxt'

type Raw = Record<
  string,
  (
    params?: Record<string, unknown>,
  ) => Promise<{ retCode?: number; retMsg?: string; result?: Record<string, unknown> }>
>

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}
const go = process.argv.includes('--go')
const keyFile = arg('key-file')
const out = arg('out')
const seats = Math.min(21, Math.max(1, Number(arg('seats') ?? 6)))
if (!keyFile || !out) {
  console.error('Usage: --key-file ~/bybit-main.json --out ~/soba-try-bybit.json [--seats 6] [--go]')
  process.exit(1)
}
const main = JSON.parse(readFileSync(keyFile, 'utf8')) as { apiKey: string; secret: string }
const mainClient = new ccxt.bybit({ apiKey: main.apiKey, secret: main.secret })
const raw = (client: unknown) => client as Raw

async function call(client: unknown, method: string, params: Record<string, unknown> = {}) {
  const answer = await raw(client)[method]!(params)
  console.log(`  ${method}: ${answer.retCode ?? '?'} ${answer.retMsg ?? ''}`)
  if (answer.retCode !== 0) throw new Error(`${method} refused: ${answer.retMsg}`)
  return answer.result ?? {}
}

/** The trading permissions a Try seat's demo key gets: futures and spot, moving within the account. */
const SEAT_PERMISSIONS = {
  ContractTrade: ['Order', 'Position'],
  Spot: ['SpotTrade'],
  Wallet: ['AccountTransfer'],
}

async function demoKey(demoUid: string): Promise<{ apiKey: string; secret: string }> {
  const made = await call(mainClient, 'privatePostV5UserCreateSubApi', {
    subuid: Number(demoUid),
    readOnly: 0,
    note: 'soba-try',
    permissions: SEAT_PERMISSIONS,
  })
  const key = { apiKey: String(made.apiKey), secret: String(made.secret) }
  // Proof it trades on Bybit's demo host before Sōba lends it.
  const demo = new ccxt.bybit({ apiKey: key.apiKey, secret: key.secret })
  demo.enableDemoTrading(true)
  const balance = await demo.fetchBalance()
  const usdt = Number((balance.total as unknown as Record<string, number | undefined>)?.USDT ?? 0)
  console.log(`  demo ${demoUid}: key works, ${usdt.toLocaleString('en-US')} USDT`)
  return key
}

console.log(`${go ? 'Making' : 'Would make'} ${seats} Bybit Demo seat(s).`)
if (!go) {
  console.log('1. Your main account’s own demo account, and a demo key for it.')
  console.log(
    `2. Up to ${seats - 1} subaccounts named sobatry… (reused if they exist), each with its demo account and key.`,
  )
  console.log(`3. The demo keys written to ${out}, and nothing else.`)
  console.log('Run again with --go to do it.')
  process.exit(0)
}

const keys: { apiKey: string; secret: string }[] = []
console.log('Main account:')
const mainDemo = await call(mainClient, 'privatePostV5UserCreateDemoMember')
keys.push(await demoKey(String(mainDemo.subMemberId)))

console.log('Subaccounts:')
const listed = await call(mainClient, 'privateGetV5UserQuerySubMembers')
const subs = ((listed.subMembers as { uid: string; username: string }[] | undefined) ?? []).filter((s) =>
  s.username.startsWith('sobatry'),
)
while (subs.length < seats - 1) {
  const username = `sobatry${subs.length + 1}${Math.random().toString(36).slice(2, 6)}`
  const made = await call(mainClient, 'privatePostV5UserCreateSubMember', {
    username,
    memberType: 1,
    switch: 0,
  })
  subs.push({ uid: String(made.uid), username })
}
for (const sub of subs.slice(0, seats - 1)) {
  console.log(`${sub.username}:`)
  // A short-lived key of the subaccount's own asks Bybit for its demo account, then goes.
  const temp = await call(mainClient, 'privatePostV5UserCreateSubApi', {
    subuid: Number(sub.uid),
    readOnly: 0,
    note: 'soba-try-setup',
    permissions: { Wallet: ['AccountTransfer'] },
  })
  const subClient = new ccxt.bybit({ apiKey: String(temp.apiKey), secret: String(temp.secret) })
  const subDemo = await call(subClient, 'privatePostV5UserCreateDemoMember')
  await call(subClient, 'privatePostV5UserDeleteSubApi').catch((error) =>
    console.warn(`  couldn’t delete the setup key (delete it in Bybit): ${String(error).slice(0, 80)}`),
  )
  keys.push(await demoKey(String(subDemo.subMemberId)))
  writeFileSync(out, JSON.stringify(keys))
  chmodSync(out, 0o600)
}
writeFileSync(out, JSON.stringify(keys))
chmodSync(out, 0o600)
console.log(`${keys.length} demo key(s) in ${out}. Give that file to Sōba as TRY_BYBIT_DEMO.`)
