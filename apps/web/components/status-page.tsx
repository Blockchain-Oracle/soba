import type { GlassView } from '@soba/core'
import type { ReactNode } from 'react'
import { Logo } from '@/components/brand/logo'
import { LensStage, type StageLight } from '@/components/lens/lens-stage'

/**
 * Whole-page status (not found, something broke): the lens says it the way
 * the glasses would, on a dark stage, then a short heading, one line of help
 * and a way forward. No dead ends.
 */
export function StatusPage({
  code,
  title,
  detail,
  lens,
  light = 'idle',
  children,
}: {
  code?: string
  title: string
  detail: string
  lens?: GlassView
  light?: StageLight
  children: ReactNode
}) {
  return (
    <main id="main" tabIndex={-1} className="flex min-h-dvh flex-col bg-lens-ground px-4 outline-none">
      <div className="mx-auto flex h-16 w-full max-w-[1284px] items-center">
        <Logo />
      </div>
      <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col items-center justify-center pb-24 text-center">
        {lens ? <LensStage view={lens} light={light} className="mb-10 max-w-[460px]" /> : null}
        {code ? <p className="num font-mono text-sm text-muted-ink">{code}</p> : null}
        <h1 className="text-heading mt-3 text-ink">{title}</h1>
        <p className="text-support mt-3 text-muted-ink">{detail}</p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-2">{children}</div>
      </div>
    </main>
  )
}
