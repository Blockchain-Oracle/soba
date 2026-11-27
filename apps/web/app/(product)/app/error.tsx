'use client'

import Link from 'next/link'
import { LensStage } from '@/components/lens/lens-stage'
import { Button, buttonClasses } from '@/components/ui/button'
import { linesView } from '@/lib/lens-view'
import { ROUTES } from '@/lib/routes'

/** A page broke: the sidebar and top bar stay, the lens says it, and everything else is one press away. */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <div className="mx-auto mt-10 flex max-w-md flex-col items-center gap-6 text-center">
      <LensStage
        view={linesView('Error', [
          { text: 'This page didn’t load', tone: 'bright' },
          { text: 'Your accounts are untouched', tone: 'normal' },
        ])}
        light="error"
        className="max-w-[400px]"
      />
      <div>
        <h1 className="text-heading text-ink">This page didn’t load</h1>
        <p className="mt-1 text-support text-muted-ink">
          Try again, or go Home.{error.digest ? ` Reference ${error.digest}.` : ''}
        </p>
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={reset}>
          Try again
        </Button>
        <Link href={ROUTES.app} className={buttonClasses('secondary', 'sm')}>
          Home
        </Link>
      </div>
    </div>
  )
}
