'use client'

import { VENUES, type VenueId } from '@soba/core'
import { Command } from 'cmdk'
import { ArrowLeftRight, ChartCandlestick, Glasses, LogOut, Plus, Search } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Dialog } from 'radix-ui'
import { useState } from 'react'
import { toast } from 'sonner'
import { MODE_NAME, otherMode } from '@/components/app/mode-switch'
import { AssetIcon, VenueLogo } from '@/components/kit/asset-icon'
import { Kbd } from '@/components/ui/kbd'
import { SiriOrb } from '@/components/ui/siri-orb'
import { authClient } from '@/lib/auth-client'
import { useAddWatch, useConnections, useMe, useSetMode, useWatchSearch } from '@/lib/queries'
import { appRoute, betRoute, ROUTES, tradeRoute } from '@/lib/routes'
import { ALL_NAV } from './nav'
import { useShell } from './shell-state'

const groupHeading =
  '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-2xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:tracking-[0.08em] [&_[cmdk-group-heading]]:text-faint [&_[cmdk-group-heading]]:uppercase'
const itemClass =
  'flex h-10 cursor-default items-center gap-3 rounded-md px-2.5 text-md text-body data-[selected=true]:bg-control data-[selected=true]:text-ink [&_svg]:size-4 [&_svg]:text-muted-ink'

/**
 * ⌘K: go anywhere, find a coin or a market, or do a quick thing (switch Live /
 * Practice, change the theme, ask Sōba). Everything it lists is real: pages
 * from the one nav map, the apps you connected, coins and markets from search.
 */
export function CommandMenu() {
  const { commandOpen, setCommandOpen, openAsk, source } = useShell()
  const router = useRouter()
  const [query, setQuery] = useState('')
  const signedIn = source === 'me'
  const connections = useConnections(signedIn)
  const me = useMe(signedIn)
  const setMode = useSetMode()
  const search = useWatchSearch(signedIn ? query : '')
  const addWatch = useAddWatch()

  const run = (fn: () => void) => {
    setCommandOpen(false)
    setQuery('')
    fn()
  }
  const apps = [
    ...new Map(
      (connections.data ?? []).filter((c) => c.status !== 'revoked').map((c) => [c.venue, c]),
    ).values(),
  ]
  const mode = me.data?.viewMode ?? 'live'

  return (
    <Dialog.Root open={commandOpen} onOpenChange={setCommandOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed top-[12vh] left-1/2 z-[61] w-[min(640px,calc(100vw-24px))] -translate-x-1/2 overflow-hidden rounded-xl bg-surface shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[0.98]">
          <Dialog.Title className="sr-only">Search Sōba</Dialog.Title>
          <Dialog.Description className="sr-only">
            Pages, apps, coins, markets and quick actions
          </Dialog.Description>
          <Command label="Search Sōba" shouldFilter loop>
            <div className="flex items-center gap-2.5 border-b border-hairline px-4">
              <Search className="size-4 text-muted-ink" aria-hidden />
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder={signedIn ? 'Search pages, apps, coins and markets…' : 'Search…'}
                className="h-13 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-faint"
              />
              <Kbd>Esc</Kbd>
            </div>
            <Command.List className="max-h-[min(440px,60vh)] overflow-y-auto overscroll-contain p-2">
              <Command.Empty className="px-3 py-8 text-center text-sm text-muted-ink">
                {search.isFetching ? 'Searching…' : 'Nothing matches that.'}
              </Command.Empty>

              <Command.Group heading="Ask" className={groupHeading}>
                <Command.Item
                  value={`ask ${query}`}
                  onSelect={() => run(() => openAsk(query.trim() || undefined))}
                  className={itemClass}
                >
                  <SiriOrb size={16} />
                  {query.trim() ? (
                    <span className="truncate">
                      Say to your glasses: <span className="text-ink">“{query.trim()}”</span>
                    </span>
                  ) : (
                    'Talk to your glasses'
                  )}
                  <span className="ml-auto flex gap-0.5">
                    <Kbd>⌘</Kbd>
                    <Kbd>J</Kbd>
                  </span>
                </Command.Item>
              </Command.Group>

              {signedIn && (
                <Command.Group heading="Pages" className={groupHeading}>
                  {ALL_NAV.map((item) => (
                    <Command.Item
                      key={item.href}
                      value={`${item.label} ${item.keywords?.join(' ') ?? ''}`}
                      onSelect={() => run(() => router.push(item.href))}
                      className={itemClass}
                    >
                      <item.icon aria-hidden />
                      {item.label}
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {signedIn && apps.length > 0 && (
                <Command.Group heading="Your apps" className={groupHeading}>
                  {apps.map((c) => (
                    <Command.Item
                      key={c.venue}
                      value={`app ${VENUES[c.venue as VenueId]?.name ?? c.venue}`}
                      onSelect={() => run(() => router.push(appRoute(c.venue)))}
                      className={itemClass}
                    >
                      <VenueLogo venue={c.venue as VenueId} size="sm" />
                      {VENUES[c.venue as VenueId]?.name ?? c.venue}
                      <span className="ml-auto text-xs text-faint">App</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              {signedIn && (search.data ?? []).length > 0 && (
                <Command.Group heading="Coins and markets" className={groupHeading}>
                  {(search.data ?? []).slice(0, 8).map((c) => {
                    const name = c.kind === 'coin' ? c.symbol : `${c.outcome} · ${c.title}`
                    return (
                      <Command.Item
                        key={c.kind === 'coin' ? c.symbol : c.tokenId}
                        value={`${query} ${name}`}
                        onSelect={() =>
                          run(() =>
                            // A coin opens its trading view; a bet opens its page (both have a star to watch).
                            c.kind === 'coin'
                              ? router.push(tradeRoute(c.symbol))
                              : betSlug(c.url)
                                ? router.push(betRoute(betSlug(c.url)!, c.tokenId))
                                : addWatch.mutate(
                                    { kind: 'market', tokenId: c.tokenId },
                                    {
                                      onSuccess: () =>
                                        toast.success(`Watching ${c.outcome}`, {
                                          description: 'On your glasses and in Alerts',
                                        }),
                                      onError: () => toast.error('Couldn’t add that. Try again.'),
                                    },
                                  ),
                          )
                        }
                        className={itemClass}
                      >
                        <AssetIcon
                          symbol={c.kind === 'coin' ? c.symbol : c.outcome}
                          src={c.kind === 'coin' ? undefined : c.icon}
                          size="sm"
                        />
                        <span className="min-w-0 truncate">{name}</span>
                        <span className="ml-auto flex shrink-0 items-center gap-1 text-xs text-faint">
                          {c.kind === 'coin' ? (
                            <>
                              <ChartCandlestick className="size-3.5" aria-hidden /> Trade
                            </>
                          ) : (
                            <>
                              <Plus className="size-3.5" aria-hidden /> Watch
                            </>
                          )}
                        </span>
                      </Command.Item>
                    )
                  })}
                </Command.Group>
              )}

              <Command.Group heading="Actions" className={groupHeading}>
                {signedIn && (
                  <Command.Item
                    value={`switch to ${MODE_NAME[otherMode(mode)]} mode live demo`}
                    onSelect={() => run(() => setMode.mutate(otherMode(mode)))}
                    className={itemClass}
                  >
                    <ArrowLeftRight aria-hidden />
                    Switch to {MODE_NAME[otherMode(mode)]}
                  </Command.Item>
                )}
                {signedIn && (
                  <Command.Item
                    value="link glasses g2 code"
                    onSelect={() => run(() => router.push(ROUTES.link))}
                    className={itemClass}
                  >
                    <Glasses aria-hidden />
                    Link glasses
                  </Command.Item>
                )}
                {signedIn && (
                  <Command.Item
                    value="sign out log out"
                    onSelect={() =>
                      run(async () => {
                        await authClient.signOut()
                        router.replace(ROUTES.home)
                      })
                    }
                    className={itemClass}
                  >
                    <LogOut aria-hidden />
                    Sign out
                  </Command.Item>
                )}
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** A Polymarket event's slug from its address (https://polymarket.com/event/<slug>). */
function betSlug(url: string): string | null {
  return /^https:\/\/polymarket\.com\/event\/([^/?#]+)/.exec(url)?.[1] ?? null
}
