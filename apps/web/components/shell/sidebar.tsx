'use client'

import { VENUES } from '@soba/core'
import { Plus } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LogoMark } from '@/components/brand/logo'
import { VenueLogo } from '@/components/kit/asset-icon'
import { LiveNumber } from '@/components/kit/live-number'
import { Kbd } from '@/components/ui/kbd'
import { ShinyButton } from '@/components/ui/shiny-button'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'
import { SiriOrb } from '@/components/ui/siri-orb'
import { Tip } from '@/components/ui/tooltip'
import { useConnectDialog } from '@/features/connect/connect-dialog'
import { loginStatus } from '@/lib/graph'
import { usePortfolio } from '@/lib/queries'
import { appRoute, ROUTES } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { isActive, NAV_GROUPS, type NavGroup, type NavItem, SETTINGS_ITEM } from './nav'
import { useShell } from './shell-state'

/** The public demo has one page: the dashboard of real public accounts. */
const DEMO_GROUPS: NavGroup[] = [
  { label: 'Live demo', items: [{ ...NAV_GROUPS[0]!.items[0]!, href: ROUTES.demo }] },
]

/** Closes the phone's sheet after a tap; does nothing on desktop. */
function useCloseOnPhone() {
  const { isMobile, setOpenMobile } = useSidebar()
  return () => isMobile && setOpenMobile(false)
}

/**
 * One destination (shadcn SidebarMenuButton): Zentra's solid violet pill with
 * a white dot when active; an icon with a tooltip when the rail is collapsed.
 */
function NavLink({ item }: { item: NavItem }) {
  const pathname = usePathname()
  const close = useCloseOnPhone()
  const active = isActive(pathname, item.href)
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={active}
        tooltip={item.label}
        className={cn(
          'h-9 gap-2.5 px-2.5 text-md text-body [&>svg]:size-[18px] [&>svg]:text-muted-ink hover:[&>svg]:text-ink',
          'relative data-[active=true]:bg-raised data-[active=true]:font-medium data-[active=true]:text-ink data-[active=true]:[&>svg]:text-ink',
          'data-[active=true]:before:absolute data-[active=true]:before:top-1/2 data-[active=true]:before:-left-1.5 data-[active=true]:before:h-4 data-[active=true]:before:w-0.5 data-[active=true]:before:-translate-y-1/2 data-[active=true]:before:rounded-full data-[active=true]:before:bg-ink',
        )}
      >
        <Link
          href={item.href}
          onClick={close}
          aria-current={active ? 'page' : undefined}
          data-tour={`nav-${item.label.toLowerCase()}`}
        >
          <item.icon strokeWidth={1.75} aria-hidden />
          <span className="group-data-[collapsible=icon]:sr-only">{item.label}</span>
        </Link>
      </SidebarMenuButton>
      {active && (
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-3 size-1.5 -translate-y-1/2 rounded-full bg-on-accent/80 group-data-[collapsible=icon]:hidden"
        />
      )}
    </SidebarMenuItem>
  )
}

/**
 * Ask Sōba: first in the sidebar, the one control with the iridescent border
 * (Zentra's "Ask AI"). Shiny Button + Siri Orb from 21st.dev; ⌘J from anywhere.
 */
function AskSobaButton() {
  const { openAsk } = useShell()
  const { state, isMobile, setOpenMobile } = useSidebar()
  const collapsed = state === 'collapsed' && !isMobile
  const button = (
    <ShinyButton
      onClick={() => {
        if (isMobile) setOpenMobile(false)
        openAsk()
      }}
      aria-label={collapsed ? 'Ask Sōba' : undefined}
      aria-keyshortcuts="Meta+J"
      data-tour="ask"
      className={cn(
        'h-10 gap-2.5 rounded-md text-md text-ink',
        collapsed ? 'mx-auto size-10 justify-center' : 'w-full px-3',
      )}
    >
      <SiriOrb size={20} />
      {!collapsed && (
        <>
          <span>Ask Sōba</span>
          <Kbd className="ml-auto max-md:hidden">⌘J</Kbd>
        </>
      )}
    </ShinyButton>
  )
  return collapsed ? (
    <Tip label="Ask Sōba · ⌘J" side="right">
      {button}
    </Tip>
  ) : (
    button
  )
}

/**
 * Each connected app, with its real logo and value, largest first. A dot
 * marks an app that can't trade now (read-only, paused, expired); its page
 * says why and how to fix it. Then one way to add another.
 */
function YourApps() {
  const portfolio = usePortfolio('me')
  const pathname = usePathname()
  const close = useCloseOnPhone()
  const openConnect = useConnectDialog()
  const apps = [...(portfolio.data?.connections ?? [])].sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0))
  return (
    <SidebarGroup className="py-1.5 group-data-[collapsible=icon]:items-center">
      <SidebarGroupLabel className="h-7 px-2.5 text-2xs font-medium tracking-[0.08em] text-faint uppercase">
        Your apps
      </SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5 group-data-[collapsible=icon]:items-center">
          {apps.map((app) => {
            const href = appRoute(app.venue)
            const blocked = loginStatus(app)
            const name = VENUES[app.venue].name
            return (
              <SidebarMenuItem key={app.connectionId}>
                <SidebarMenuButton
                  asChild
                  isActive={pathname === href}
                  tooltip={blocked ? `${name} · ${blocked.copy}` : name}
                  className="relative h-9 gap-2.5 px-2.5 text-md text-body data-[active=true]:bg-raised data-[active=true]:font-medium data-[active=true]:text-ink"
                >
                  <Link href={href} onClick={close}>
                    <span className="relative shrink-0">
                      <VenueLogo venue={app.venue} size="xs" />
                      {blocked ? (
                        <span
                          aria-hidden
                          className="absolute -right-0.5 -bottom-0.5 size-2 rounded-full bg-warn ring-2 ring-surface"
                        />
                      ) : null}
                    </span>
                    <span className="truncate">{name}</span>
                    <LiveNumber value={app.valueUsd} compact className="ml-auto text-xs text-muted-ink" />
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              tooltip="Connect an app"
              className="h-9 gap-2.5 px-2.5 text-md text-muted-ink hover:text-ink [&>svg]:size-[18px]"
            >
              <button
                type="button"
                onClick={() => {
                  close()
                  openConnect()
                }}
              >
                <Plus aria-hidden />
                <span>Connect an app</span>
              </button>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

/**
 * The app's sidebar, built on shadcn's Sidebar (21st.dev) and laid out as
 * brand and collapse, Ask Sōba, the main places, your apps (each one's own
 * page), setup, then Settings. It collapses to an icon rail at any width
 * (the button or ⌘B); on phones the same content opens as a sheet from the
 * tab bar's More.
 */
export function AppSidebar() {
  const { source } = useShell()
  const { isMobile } = useSidebar()
  const demo = source === 'demo'
  return (
    <Sidebar collapsible="icon" className="border-hairline">
      <SidebarHeader className="gap-4 px-3.5 pt-4 pb-3 group-data-[collapsible=icon]:px-3">
        <div className="flex h-8 items-center gap-2.5 group-data-[collapsible=icon]:justify-center">
          <Link
            href={demo ? ROUTES.demo : ROUTES.app}
            className="flex items-center gap-2.5 text-lg font-semibold tracking-[-0.03em] text-ink"
            aria-label="Sōba home"
          >
            <LogoMark />
            <span className="group-data-[collapsible=icon]:hidden">Sōba</span>
          </Link>
          {!isMobile && (
            <Tip label="Collapse · ⌘B">
              <SidebarTrigger
                aria-label="Collapse sidebar"
                className="ml-auto text-muted-ink group-data-[collapsible=icon]:hidden"
              />
            </Tip>
          )}
        </div>
        <AskSobaButton />
      </SidebarHeader>

      <SidebarContent className="no-scrollbar gap-1 px-1.5 group-data-[collapsible=icon]:px-1">
        {(demo ? DEMO_GROUPS : NAV_GROUPS.slice(0, 1)).map((group) => (
          <SidebarGroup key={group.label} className="py-1.5 group-data-[collapsible=icon]:items-center">
            <SidebarGroupLabel className="h-7 px-2.5 text-2xs font-medium tracking-[0.08em] text-faint uppercase">
              {group.label}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5 group-data-[collapsible=icon]:items-center">
                {group.items.map((item) => (
                  <NavLink key={item.href} item={item} />
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
        {!demo && <YourApps />}
        {!demo &&
          NAV_GROUPS.slice(1).map((group) => (
            <SidebarGroup key={group.label} className="py-1.5 group-data-[collapsible=icon]:items-center">
              <SidebarGroupLabel className="h-7 px-2.5 text-2xs font-medium tracking-[0.08em] text-faint uppercase">
                {group.label}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5 group-data-[collapsible=icon]:items-center">
                  {group.items.map((item) => (
                    <NavLink key={item.href} item={item} />
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
      </SidebarContent>

      <SidebarFooter className="gap-1 px-3 pt-2 pb-4">
        <SidebarMenu className="gap-0.5 group-data-[collapsible=icon]:items-center">
          {!demo && <NavLink item={SETTINGS_ITEM} />}
          {!isMobile && (
            <SidebarMenuItem className="hidden group-data-[collapsible=icon]:flex">
              <Tip label="Expand · ⌘B" side="right">
                <SidebarTrigger aria-label="Expand sidebar" className="text-muted-ink" />
              </Tip>
            </SidebarMenuItem>
          )}
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
