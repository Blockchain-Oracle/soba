'use client'

import {
  createContext,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type TextareaHTMLAttributes,
  useContext,
  useEffect,
  useRef,
} from 'react'
import { cn } from '@/lib/utils'
import { Tip } from './tooltip'

/**
 * AI Prompt Box, from 21st.dev (@jahed, the most downloaded chat input): a
 * rounded box holding a self-sizing text area and a row of actions; Enter
 * sends, Shift+Enter breaks the line; while recording, a timer and a live
 * level meter take the text area's place. Adapted: Sōba's tokens instead of
 * the dark demo palette, the image/search/think/canvas extras left out (Sōba
 * asks about money), and the meter fed by the real microphone level.
 */
interface PromptInputState {
  value: string
  setValue: (value: string) => void
  onSubmit?: () => void
  disabled: boolean
  maxHeight: number
}

const PromptInputContext = createContext<PromptInputState | null>(null)

function usePromptInput(): PromptInputState {
  const state = useContext(PromptInputContext)
  if (!state) throw new Error('usePromptInput outside PromptInput')
  return state
}

export function PromptInput({
  value,
  onValueChange,
  onSubmit,
  disabled = false,
  active = false,
  maxHeight = 160,
  className,
  children,
}: {
  value: string
  onValueChange: (value: string) => void
  onSubmit?: () => void
  disabled?: boolean
  /** Recording or waiting: the border lights up. */
  active?: boolean
  maxHeight?: number
  className?: string
  children: ReactNode
}) {
  return (
    <PromptInputContext.Provider value={{ value, setValue: onValueChange, onSubmit, disabled, maxHeight }}>
      <div
        className={cn(
          'rounded-2xl bg-surface p-2 shadow-md ring-1 ring-rule ring-inset transition-shadow duration-300 focus-within:ring-accent/60',
          active && 'ring-accent',
          className,
        )}
      >
        {children}
      </div>
    </PromptInputContext.Provider>
  )
}

export function PromptInputTextarea({
  className,
  onKeyDown,
  ...props
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) {
  const { value, setValue, maxHeight, onSubmit, disabled } = usePromptInput()
  const ref = useRef<HTMLTextAreaElement>(null)

  // Grow with the text up to maxHeight, then scroll.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`
  }, [value, maxHeight])

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      onSubmit?.()
    }
    onKeyDown?.(e)
  }

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={handleKeyDown}
      disabled={disabled}
      className={cn(
        'block min-h-11 w-full resize-none bg-transparent px-3 py-2.5 text-base text-ink outline-none! placeholder:text-faint disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
      {...props}
    />
  )
}

export function PromptInputActions({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex items-center gap-2', className)} {...props} />
}

/** One action in the row, named by a tooltip (and its own aria-label). */
export function PromptInputAction({ tooltip, children }: { tooltip: ReactNode; children: ReactNode }) {
  return <Tip label={tooltip}>{children}</Tip>
}

/** While recording: the elapsed time and the microphone's live level, bar by bar. */
export function VoiceRecorder({ seconds, levels }: { seconds: number; levels: number[] }) {
  const mm = Math.floor(seconds / 60)
    .toString()
    .padStart(2, '0')
  const ss = (seconds % 60).toString().padStart(2, '0')
  return (
    <div className="flex flex-col items-center justify-center py-2" aria-live="polite">
      <div className="mb-2 flex items-center gap-2">
        <span aria-hidden className="size-2 animate-pulse rounded-full bg-down" />
        <span className="font-mono text-sm text-body num">
          {mm}:{ss}
        </span>
        <span className="sr-only">Recording</span>
      </div>
      <div aria-hidden className="flex h-10 w-full items-center justify-center gap-0.5 px-4">
        {levels.map((level, i) => (
          <span
            key={i}
            className="w-0.5 rounded-full bg-accent/60 transition-[height] duration-75"
            style={{ height: `${Math.max(12, level * 100)}%` }}
          />
        ))}
      </div>
    </div>
  )
}
