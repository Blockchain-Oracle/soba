'use client'

import type { Mode } from '@soba/core'
import { useEffect, useRef, useState } from 'react'
import { buttonClasses } from '@/components/ui/command-button'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { useMe, useSetMode } from '@/lib/queries'

/** What the account modes are called on the website. */
export const MODE_NAME: Record<Mode, string> = { live: 'Live', test: 'Practice' }

export function otherMode(mode: Mode): Mode {
  return mode === 'live' ? 'test' : 'live'
}

/** One press to view the other mode, for screens that are empty here but not there. */
export function ShowModeButton({
  mode,
  variant = 'secondary',
}: {
  mode: Mode
  variant?: 'primary' | 'secondary'
}) {
  const setMode = useSetMode()
  return (
    <button
      type="button"
      onClick={() => setMode.mutate(mode)}
      disabled={setMode.isPending}
      className={buttonClasses(variant, 'sm')}
    >
      Show {MODE_NAME[mode]}
    </button>
  )
}

/**
 * Live or Practice for the whole account: the dashboard, the apps list and
 * the glasses all follow it. Each app keeps a login for both.
 */
export function ModeSwitch({ className }: { className?: string }) {
  const me = useMe()
  const setMode = useSetMode()
  const mode = me.data?.viewMode ?? 'live'
  // Say the switch out loud once it lands, from here or from any "Show Practice" button.
  const [said, setSaid] = useState('')
  const previous = useRef<Mode | null>(null)
  useEffect(() => {
    if (!me.data) return
    if (previous.current && previous.current !== mode) setSaid(`Now showing ${MODE_NAME[mode]} accounts`)
    previous.current = mode
  }, [me.data, mode])
  return (
    <>
      <SegmentedControl
        label="Live or Practice"
        size="sm"
        options={[
          { value: 'live', label: MODE_NAME.live },
          { value: 'test', label: MODE_NAME.test },
        ]}
        value={mode}
        onChange={(value) => setMode.mutate(value as Mode)}
        className={className}
      />
      <span role="status" className="sr-only">
        {said}
      </span>
    </>
  )
}
