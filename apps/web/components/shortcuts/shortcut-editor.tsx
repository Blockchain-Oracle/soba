'use client'

import {
  type DoKind,
  describeShortcut,
  SHORTCUTS,
  type ShortcutDo,
  type ShortcutRule,
  ShortcutRuleSchema,
  type ShortcutTemplate,
  type ShortcutWhen,
  TEMPLATE_GROUP_NAMES,
  TEMPLATE_GROUPS,
  type WhenKind,
} from '@soba/core'
import { Zap } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { type Choice, ChoiceMenu } from '@/components/ui/choice-menu'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { ResponsiveSheet } from '@/components/ui/responsive-sheet'
import { cn } from '@/lib/utils'
import { DO_ICON, DO_LABEL, doDefault, WHEN_ICON, WHEN_LABEL, whenDefault } from './words'

/** What the user holds now, so the pickers offer real coins, bets and apps first. */
export interface Held {
  coins: string[]
  bets: { tokenId: string; title: string; outcome: string }[]
  apps: { connectionId: string; name: string }[]
  price: (coin: string) => number | undefined
}

const FIRST: ShortcutRule = {
  name: 'Protect positions',
  when: { k: 'liq', below: 5 },
  do: { k: 'close', pct: 50 },
  repeat: true,
  cooldownMin: SHORTCUTS.defaultCooldownMin,
}

const COMMON_COINS = ['BTC', 'ETH', 'SOL', 'HYPE']

/**
 * Make or edit a shortcut as one sentence of tappable parts: "When [ETH] [liq]
 * under [5%] → [Close] [50%], [every time]". Only actions that fit the
 * condition are offered (the same table the server checks). Templates fill it
 * in one tap.
 */
export function ShortcutEditor({
  open,
  onOpenChange,
  editing,
  templates,
  doFor,
  held,
  saving,
  error,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The rule being edited, or null for a new one. */
  editing: ShortcutRule | null
  templates: ShortcutTemplate[]
  doFor: Record<WhenKind, DoKind[]>
  held: Held
  saving: boolean
  error: string | null
  onSave: (rule: ShortcutRule, fromTemplate: boolean) => void
}) {
  const [draft, setDraft] = useState<ShortcutRule>(editing ?? FIRST)
  const [fromTemplate, setFromTemplate] = useState(false)
  const [local, setLocal] = useState<string | null>(null)
  useEffect(() => {
    if (open) {
      setDraft(editing ?? FIRST)
      setFromTemplate(false)
      setLocal(null)
    }
  }, [open, editing])

  const allowed = doFor[draft.when.k] ?? []
  const setWhen = (patch: Partial<ShortcutWhen>) =>
    setDraft((d) => ({ ...d, when: { ...d.when, ...patch } as ShortcutWhen }))
  const setDo = (patch: Partial<ShortcutDo>) =>
    setDraft((d) => ({ ...d, do: { ...d.do, ...patch } as ShortcutDo }))
  const pickWhen = (k: WhenKind) =>
    setDraft((d) => {
      const when = whenDefault(k, held.price('coin' in d.when && d.when.coin ? d.when.coin : 'ETH'))
      // Keep the action if it still fits; otherwise the first one that does.
      const next = doFor[k] ?? []
      return { ...d, when, do: next.includes(d.do.k) ? d.do : doDefault(next[0] ?? 'notify') }
    })

  const save = () => {
    const checked = ShortcutRuleSchema.safeParse(draft)
    if (!checked.success) {
      setLocal(checked.error.issues[0]?.message ?? 'That rule isn’t complete.')
      return
    }
    setLocal(null)
    onSave(checked.data, fromTemplate)
  }

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? 'Edit shortcut' : 'New shortcut'}
      description="Trade shortcuts ask before sending, on your glasses or in Telegram. Notice shortcuts only notify."
      icon={<Zap className="size-5 text-accent-ink" aria-hidden />}
      width="lg"
      footer={
        <div className="flex w-full flex-col gap-2">
          {(local ?? error) && <InlineAlert tone="error">{local ?? error}</InlineAlert>}
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save shortcut'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        {!editing && (
          <section aria-labelledby="templates-title" className="flex flex-col gap-3">
            <h3 id="templates-title" className="text-sm font-medium text-muted-ink">
              Start from one
            </h3>
            <div className="flex flex-col gap-3">
              {TEMPLATE_GROUPS.map((group) => {
                const inGroup = templates.filter((t) => t.group === group)
                if (inGroup.length === 0) return null
                return (
                  <div key={group} className="flex flex-wrap items-center gap-2">
                    <span className="w-24 shrink-0 text-xs font-semibold tracking-wide text-faint uppercase">
                      {TEMPLATE_GROUP_NAMES[group]}
                    </span>
                    {inGroup.map((t) => {
                      // A notice shows what it watches; anything else shows what it does.
                      const Icon = t.rule.do.k === 'notify' ? WHEN_ICON[t.rule.when.k] : DO_ICON[t.rule.do.k]
                      const on = draft.name === t.rule.name && fromTemplate
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            const rule =
                              t.rule.when.k === 'price'
                                ? { ...t.rule, when: whenDefault('price', held.price(t.rule.when.coin)) }
                                : t.rule
                            setDraft(rule)
                            setFromTemplate(true)
                            setLocal(null)
                          }}
                          aria-pressed={on}
                          className={cn(
                            'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors',
                            on
                              ? 'border-accent bg-accent-soft text-accent-ink'
                              : 'border-hairline text-body hover:bg-control',
                          )}
                        >
                          <Icon className="size-3.5" aria-hidden />
                          {t.rule.name}
                        </button>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          </section>
        )}

        <section aria-label="The rule" className="flex flex-col gap-3 rounded-lg border border-hairline p-4">
          <Line word="When">
            <ChoiceMenu
              label="Condition"
              value={draft.when.k}
              options={(Object.keys(WHEN_LABEL) as WhenKind[]).map((k) => ({
                value: k,
                label: WHEN_LABEL[k],
              }))}
              onChange={(v) => pickWhen(v as WhenKind)}
            />
          </Line>
          <Line word="">
            <WhenFields when={draft.when} held={held} setWhen={setWhen} />
          </Line>
          <Line word="Do">
            <ChoiceMenu
              label="Action"
              value={draft.do.k}
              options={allowed.map((k) => ({ value: k, label: DO_LABEL[k] }))}
              onChange={(v) => setDraft((d) => ({ ...d, do: doDefault(v as DoKind) }))}
            />
            <DoFields action={draft.do} setDo={setDo} />
          </Line>
          <Line word="How often">
            <ChoiceMenu
              label="How often"
              value={draft.repeat ? 'repeat' : 'once'}
              options={[
                { value: 'repeat', label: 'Every time' },
                { value: 'once', label: 'Once, then off' },
              ]}
              onChange={(v) => setDraft((d) => ({ ...d, repeat: v === 'repeat' }))}
            />
            {draft.repeat && (
              <ChoiceMenu
                label="At most every"
                lead="at most every"
                value={String(draft.cooldownMin)}
                options={SHORTCUTS.cooldownChoicesMin.map((m) => ({
                  value: String(m),
                  label: m % 60 === 0 ? `${m / 60} h` : `${m} min`,
                }))}
                onChange={(v) => setDraft((d) => ({ ...d, cooldownMin: Number(v) }))}
              />
            )}
          </Line>
          <p className="rounded-md bg-control px-3 py-2 text-sm text-body">
            {describeShortcut(draft)}
            {draft.do.k !== 'notify' && <span className="text-muted-ink"> · you confirm each time</span>}
          </p>
        </section>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="shortcut-name" className="text-sm font-medium text-muted-ink">
            Name
          </label>
          <Input
            id="shortcut-name"
            className="font-sans"
            value={draft.name}
            maxLength={40}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
          />
        </div>
      </div>
    </ResponsiveSheet>
  )
}

function Line({ word, children }: { word: string; children: ReactNode }) {
  return (
    // The label is a real column, so parts that wrap stay under the sentence, not under "WHEN".
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-2">
      <span className="pt-2 text-xs font-semibold tracking-wide text-faint uppercase">{word}</span>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

/** A number in a pill, like the menus beside it: "$ 2,050", "5 %". */
function NumberField({
  label,
  value,
  onChange,
  prefix,
  suffix,
  min,
  max,
  step = 'any',
}: {
  label: string
  value: number
  onChange: (n: number) => void
  prefix?: string
  suffix?: string
  min?: number
  max?: number
  step?: number | 'any'
}) {
  return (
    <span className="inline-flex h-8 items-center gap-1 rounded-md bg-control px-2.5 text-sm font-medium text-ink focus-within:ring-2 focus-within:ring-accent/40">
      {prefix && <span className="text-muted-ink">{prefix}</span>}
      <input
        type="number"
        inputMode="decimal"
        aria-label={label}
        value={Number.isFinite(value) ? value : ''}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(e.target.value === '' ? Number.NaN : Number(e.target.value))}
        className="num w-20 bg-transparent text-ink outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      {suffix && <span className="text-muted-ink">{suffix}</span>}
    </span>
  )
}

const ANY = '__any'

function coinChoices(held: Held, current: string | undefined, any: string | null): Choice[] {
  const coins = [...new Set([...held.coins, ...COMMON_COINS, ...(current ? [current] : [])])]
  return [...(any ? [{ value: ANY, label: any }] : []), ...coins.map((c) => ({ value: c, label: c }))]
}

function WhenFields({
  when,
  held,
  setWhen,
}: {
  when: ShortcutWhen
  held: Held
  setWhen: (patch: Partial<ShortcutWhen>) => void
}) {
  const coin = (any: string | null) => (
    <ChoiceMenu
      label="Which coin"
      value={'coin' in when && when.coin ? when.coin : ANY}
      options={coinChoices(held, 'coin' in when ? when.coin : undefined, any)}
      onChange={(v) => setWhen({ coin: v === ANY ? undefined : v } as Partial<ShortcutWhen>)}
    />
  )
  const side =
    'side' in when || when.k === 'liq' || when.k === 'roi' || when.k === 'pnl' || when.k === 'funding' ? (
      <ChoiceMenu
        label="Which side"
        value={('side' in when && when.side) || ANY}
        options={[
          { value: ANY, label: 'long or short' },
          { value: 'long', label: 'long' },
          { value: 'short', label: 'short' },
        ]}
        onChange={(v) => setWhen({ side: v === ANY ? undefined : v } as Partial<ShortcutWhen>)}
      />
    ) : null
  const op = (value: string, onChange: (v: 'above' | 'below') => void) => (
    <ChoiceMenu
      label="Above or below"
      value={value}
      options={[
        { value: 'above', label: 'above' },
        { value: 'below', label: 'below' },
      ]}
      onChange={(v) => onChange(v as 'above' | 'below')}
    />
  )
  switch (when.k) {
    case 'liq':
      return (
        <>
          {coin('any position')}
          {side}
          <span className="text-sm text-muted-ink">is under</span>
          <NumberField
            label="How close, percent"
            value={when.below}
            suffix="%"
            min={0.5}
            max={100}
            onChange={(below) => setWhen({ below })}
          />
          <span className="text-sm text-muted-ink">from liquidation</span>
        </>
      )
    case 'roi':
      return (
        <>
          {coin('any position')}
          {side}
          <span className="text-sm text-muted-ink">ROI</span>
          {op(when.op, (o) => setWhen({ op: o }))}
          <NumberField label="ROI percent" value={when.pct} suffix="%" onChange={(pct) => setWhen({ pct })} />
        </>
      )
    case 'pnl':
      return (
        <>
          {coin('any position')}
          {side}
          <span className="text-sm text-muted-ink">PnL</span>
          {op(when.op, (o) => setWhen({ op: o }))}
          <NumberField
            label="PnL in dollars"
            value={when.usd}
            prefix="$"
            onChange={(usd) => setWhen({ usd })}
          />
        </>
      )
    case 'funding':
      return (
        <>
          {coin('any position')}
          {side}
          <span className="text-sm text-muted-ink">pays over</span>
          <NumberField
            label="Funding per year, percent"
            value={when.aprPct}
            suffix="% a year"
            onChange={(aprPct) => setWhen({ aprPct })}
          />
        </>
      )
    case 'filled':
      return (
        <>
          {coin('any coin')}
          <span className="text-sm text-muted-ink">order fills (yours or Sōba’s)</span>
        </>
      )
    case 'price':
      return (
        <>
          {coin(null)}
          {op(when.op, (o) => setWhen({ op: o }))}
          <NumberField
            label="Price line in dollars"
            value={when.value}
            prefix="$"
            onChange={(value) => setWhen({ value })}
          />
        </>
      )
    case 'move':
      return (
        <>
          {coin('any position’s coin')}
          <ChoiceMenu
            label="Direction"
            value={when.dir}
            options={[
              { value: 'either', label: 'moves' },
              { value: 'up', label: 'rises' },
              { value: 'down', label: 'falls' },
            ]}
            onChange={(v) => setWhen({ dir: v as 'up' | 'down' | 'either' })}
          />
          <NumberField
            label="Move percent"
            value={when.pct}
            suffix="%"
            onChange={(pct) => setWhen({ pct })}
          />
          <ChoiceMenu
            label="Within"
            lead="in"
            value={String(when.minutes)}
            options={SHORTCUTS.choices.moveMinutes.map((m) => ({
              value: String(m),
              label: m % 60 === 0 ? `${m / 60} h` : `${m} min`,
            }))}
            onChange={(v) => setWhen({ minutes: Number(v) })}
          />
        </>
      )
    case 'odds':
      return (
        <>
          <ChoiceMenu
            label="Which bet"
            value={when.tokenId ?? ANY}
            options={[
              { value: ANY, label: 'any bet' },
              ...held.bets.map((b) => ({
                value: b.tokenId,
                label: `${b.outcome} · ${b.title.slice(0, 36)}`,
              })),
            ]}
            onChange={(v) => {
              const bet = held.bets.find((b) => b.tokenId === v)
              setWhen({
                tokenId: bet?.tokenId,
                title: bet ? `${bet.outcome} · ${bet.title}`.slice(0, 140) : undefined,
              })
            }}
          />
          <ChoiceMenu
            label="How"
            value={when.op}
            options={[
              { value: 'above', label: 'goes above' },
              { value: 'below', label: 'goes below' },
              { value: 'moves', label: 'moves by' },
            ]}
            onChange={(v) => setWhen({ op: v as 'above' | 'below' | 'moves' })}
          />
          <NumberField
            label="Cents"
            value={when.cents}
            suffix="¢"
            min={1}
            max={99}
            step={1}
            onChange={(cents) => setWhen({ cents })}
          />
        </>
      )
    case 'balance':
      return (
        <>
          <ChoiceMenu
            label="Which app"
            value={when.connectionId ?? ANY}
            options={[
              { value: ANY, label: 'any app' },
              ...held.apps.map((a) => ({ value: a.connectionId, label: a.name })),
            ]}
            onChange={(v) => {
              const app = held.apps.find((a) => a.connectionId === v)
              setWhen({ connectionId: app?.connectionId, app: app?.name })
            }}
          />
          <ChoiceMenu
            label="Which money"
            value={when.of ?? 'total'}
            options={[
              { value: 'total', label: 'total' },
              { value: 'free', label: 'free to trade' },
            ]}
            onChange={(v) => setWhen({ of: v === 'free' ? 'free' : undefined })}
          />
          {op(when.op, (o) => setWhen({ op: o }))}
          <NumberField
            label="Balance in dollars"
            value={when.usd}
            prefix="$"
            min={0}
            onChange={(usd) => setWhen({ usd })}
          />
        </>
      )
    case 'phrase':
      return (
        <>
          <span className="text-sm text-muted-ink">“</span>
          <Input
            value={when.text}
            maxLength={40}
            onChange={(e) => setWhen({ text: e.target.value })}
            aria-label="The phrase"
            className="h-8 w-44 font-sans"
          />
          <span className="text-sm text-muted-ink">”</span>
          {coin('all positions')}
        </>
      )
  }
}

function DoFields({ action, setDo }: { action: ShortcutDo; setDo: (patch: Partial<ShortcutDo>) => void }) {
  switch (action.k) {
    case 'close':
      return (
        <NumberField
          label="Close percent"
          value={action.pct}
          suffix="%"
          min={1}
          max={100}
          step={1}
          onChange={(pct) => setDo({ pct })}
        />
      )
    case 'stop':
    case 'target':
      return (
        <>
          <NumberField
            label="Distance percent"
            value={action.pct}
            suffix="%"
            min={0.1}
            onChange={(pct) => setDo({ pct })}
          />
          <span className="text-sm text-muted-ink">from the price</span>
        </>
      )
    case 'margin':
    case 'buyBet':
      return (
        <NumberField
          label="Dollars"
          value={action.usd}
          prefix="$"
          min={1}
          onChange={(usd) => setDo({ usd })}
        />
      )
    case 'sellBet':
      return (
        <NumberField
          label="Sell percent"
          value={action.pct}
          suffix="%"
          min={1}
          max={100}
          step={1}
          onChange={(pct) => setDo({ pct })}
        />
      )
    case 'swap':
      return (
        <>
          <ChoiceMenu
            label="Buy or sell"
            value={action.side}
            options={[
              { value: 'buy', label: 'buy' },
              { value: 'sell', label: 'sell' },
            ]}
            onChange={(v) => setDo({ side: v as 'buy' | 'sell' })}
          />
          <NumberField
            label="Dollars"
            value={action.usd}
            prefix="$"
            min={1}
            onChange={(usd) => setDo({ usd })}
          />
        </>
      )
    case 'move':
      return (
        <>
          <NumberField
            label="Dollars"
            value={action.usd}
            prefix="$"
            min={1}
            onChange={(usd) => setDo({ usd })}
          />
          <ChoiceMenu
            label="To"
            lead="to"
            value={action.to}
            options={[
              { value: 'perps', label: 'perps' },
              { value: 'spot', label: 'spot' },
            ]}
            onChange={(v) => setDo({ to: v as 'perps' | 'spot' })}
          />
        </>
      )
    case 'bulk':
      return (
        <ChoiceMenu
          label="Which"
          value={action.which}
          options={[
            { value: 'protect', label: 'Add missing stops' },
            { value: 'lock', label: 'Add entry stops' },
            { value: 'close', label: 'Close all positions' },
          ]}
          onChange={(v) => setDo({ which: v as 'protect' | 'lock' | 'close' })}
        />
      )
    default:
      return null
  }
}
