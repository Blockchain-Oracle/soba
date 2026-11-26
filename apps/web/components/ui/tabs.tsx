'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Tabs as TabsPrimitive } from 'radix-ui'
import { type ComponentProps, useCallback } from 'react'
import { cn } from '@/lib/utils'

/**
 * Tabs, from the 21st pick "Tabs with Count Badge" (coss.com), on Radix:
 * roving focus and ARIA come with it. `pill` sits on a track (in-page
 * switches); `line` underlines (a page's own tabs). A tab can carry a count.
 */
export const Tabs = TabsPrimitive.Root

export function TabsList({
  variant = 'line',
  className,
  ...props
}: ComponentProps<typeof TabsPrimitive.List> & { variant?: 'line' | 'pill' }) {
  return (
    <TabsPrimitive.List
      data-variant={variant}
      className={cn(
        'group/tabs no-scrollbar flex items-center overflow-x-auto',
        variant === 'pill' ? 'w-fit gap-1 rounded-md bg-control p-1' : 'gap-5 border-b border-hairline',
        className,
      )}
      {...props}
    />
  )
}

export function TabsTrigger({
  className,
  count,
  children,
  ...props
}: ComponentProps<typeof TabsPrimitive.Trigger> & { count?: number }) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 text-sm font-medium whitespace-nowrap text-muted-ink transition-colors hover:text-ink disabled:pointer-events-none disabled:opacity-40',
        // line: an underline that sits on the list's hairline
        'group-data-[variant=line]/tabs:-mb-px group-data-[variant=line]/tabs:border-b-2 group-data-[variant=line]/tabs:border-transparent group-data-[variant=line]/tabs:pb-2.5',
        'group-data-[variant=line]/tabs:data-[state=active]:border-ink group-data-[variant=line]/tabs:data-[state=active]:text-ink',
        // pill: a raised segment on the track
        'group-data-[variant=pill]/tabs:h-7 group-data-[variant=pill]/tabs:rounded-sm group-data-[variant=pill]/tabs:px-3',
        'group-data-[variant=pill]/tabs:data-[state=active]:bg-raised group-data-[variant=pill]/tabs:data-[state=active]:text-ink group-data-[variant=pill]/tabs:data-[state=active]:shadow-sm',
        className,
      )}
      {...props}
    >
      {children}
      {count !== undefined ? (
        <span className="num rounded-xs px-1.5 text-xs leading-5 text-faint ring-1 ring-hairline ring-inset group-data-[state=active]:text-muted-ink">
          {count}
        </span>
      ) : null}
    </TabsPrimitive.Trigger>
  )
}

export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn('outline-none', className)} {...props} />
}

/**
 * The selected tab lives in the URL (`?tab=`), so a link, Back and a reload
 * all land on the same tab. Unknown values fall back to the first tab.
 */
export function useTabParam<T extends string>(tabs: readonly T[], key = 'tab') {
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const raw = params.get(key)
  const value = (tabs as readonly string[]).includes(raw ?? '') ? (raw as T) : tabs[0]!
  const set = useCallback(
    (next: string) => {
      const q = new URLSearchParams(params.toString())
      if (next === tabs[0]) q.delete(key)
      else q.set(key, next)
      const query = q.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
    },
    [params, router, pathname, key, tabs],
  )
  return [value, set] as const
}
