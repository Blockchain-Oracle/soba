'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, X } from 'lucide-react'
import { type FormEvent, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { api, type ContactDto, friendlyError } from '@/lib/api'
import { keys, useContacts } from '@/lib/queries'
import { shortAddress } from '@/lib/venues'

const selectClasses =
  'h-11 w-full rounded-control border border-field bg-control px-3 text-sm text-ink outline-none focus-visible:border-accent focus-visible:ring-[3px] focus-visible:ring-accent/25'

function amountText(c: ContactDto): string {
  return `${Number(c.amount.toFixed(6))} ${c.asset}`
}

/**
 * Who the glasses can send to from this wallet, and how much: each contact
 * is one "Send … to …" on the wallet's card on the lens. The amount is fixed
 * here, so nothing is typed on the glasses and nothing else can be sent.
 */
export function Contacts({ family }: { family: 'ton' | 'evm' }) {
  const client = useQueryClient()
  const contacts = useContacts()
  const [adding, setAdding] = useState(false)
  const mine = (contacts.data?.contacts ?? []).filter((c) => c.family === family)
  const networks = contacts.data?.networks ?? []

  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/contacts/${id}`, { method: 'DELETE' }),
    onSuccess: () => void client.invalidateQueries({ queryKey: keys.contacts }),
  })

  return (
    <section
      aria-labelledby={`contacts-${family}`}
      className="mt-5 flex flex-col gap-3 border-t border-hairline pt-4"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 id={`contacts-${family}`} className="text-base font-semibold text-ink">
          Send from your glasses
        </h3>
        <p className="text-sm text-muted-ink">Each contact is one send on the lens</p>
      </div>
      {mine.length > 0 ? (
        <ul className="flex flex-col divide-y divide-hairline rounded-md bg-raised">
          {mine.map((c) => {
            const network = c.chain ? networks.find((n) => n.key === c.chain)?.name : null
            return (
              <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">
                    {c.name} <span className="font-normal text-muted-ink">· {amountText(c)}</span>
                    {network && <span className="font-normal text-muted-ink"> on {network}</span>}
                  </p>
                  <p className="num truncate font-mono text-xs text-muted-ink">{shortAddress(c.address)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => remove.mutate(c.id)}
                  disabled={remove.isPending}
                  aria-label={`Remove ${c.name}`}
                  className="touch-target grid size-9 shrink-0 place-items-center rounded-sm text-muted-ink hover:bg-control hover:text-down"
                >
                  <X aria-hidden className="size-4" />
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        !adding && (
          <p className="text-sm text-muted-ink">
            No contacts yet. Add one, and your glasses offer to send them the amount you set.
          </p>
        )
      )}
      {adding ? (
        <ContactForm family={family} onDone={() => setAdding(false)} />
      ) : (
        <Button size="sm" variant="secondary" className="self-start" onClick={() => setAdding(true)}>
          <Plus aria-hidden className="size-4" /> Add a contact
        </Button>
      )}
    </section>
  )
}

function ContactForm({ family, onDone }: { family: 'ton' | 'evm'; onDone: () => void }) {
  const client = useQueryClient()
  const networks = useContacts().data?.networks ?? []
  const id = useId()
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [amount, setAmount] = useState('')
  const [chain, setChain] = useState('base')
  const network = networks.find((n) => n.key === chain)
  const assets = family === 'ton' ? ['TON'] : network ? [network.native, ...network.tokens] : []
  const [asset, setAsset] = useState(family === 'ton' ? 'TON' : 'USDC')
  const [error, setError] = useState<string | null>(null)

  const add = useMutation({
    mutationFn: () =>
      api('/api/contacts', {
        method: 'POST',
        json:
          family === 'ton'
            ? { family, name, address, asset: 'TON', amount: Number(amount) }
            : { family, name, address, asset, chain, amount: Number(amount) },
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.contacts })
      onDone()
    },
    onError: (err) => setError(friendlyError(err, 'Couldn’t save the contact. Try again.')),
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    if (!(Number(amount) > 0)) return setError('Enter an amount above zero.')
    add.mutate()
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-md bg-raised p-4" noValidate>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-medium text-muted-ink" htmlFor={`${id}-name`}>
          Name
          <Input
            id={`${id}-name`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={24}
            autoFocus
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-muted-ink" htmlFor={`${id}-amount`}>
          Amount
          <Input
            id={`${id}-amount`}
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(',', '.'))}
            inputMode="decimal"
            placeholder={family === 'ton' ? '1' : '10'}
          />
        </label>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-medium text-muted-ink" htmlFor={`${id}-address`}>
        {family === 'ton' ? 'TON address' : 'Address (0x…)'}
        <Input
          id={`${id}-address`}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
        />
      </label>
      {family === 'evm' && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-muted-ink" htmlFor={`${id}-chain`}>
            Network
            <select
              id={`${id}-chain`}
              value={chain}
              onChange={(e) => {
                setChain(e.target.value)
                const next = networks.find((n) => n.key === e.target.value)
                if (next && asset !== next.native && !next.tokens.includes(asset)) setAsset(next.native)
              }}
              className={selectClasses}
            >
              {networks.map((n) => (
                <option key={n.key} value={n.key}>
                  {n.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-muted-ink" htmlFor={`${id}-asset`}>
            Send
            <select
              id={`${id}-asset`}
              value={asset}
              onChange={(e) => setAsset(e.target.value)}
              className={selectClasses}
            >
              {assets.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {family === 'evm' && (
        <p className="text-xs text-muted-ink">
          On Testnet, the same contact sends on that network’s testnet.
        </p>
      )}
      {error && <InlineAlert tone="error">{error}</InlineAlert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={add.isPending}>
          {add.isPending ? 'Saving…' : 'Save contact'}
        </Button>
        <Button size="sm" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
