'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import { StatusPage } from '@/components/status-page'
import { Button, buttonClasses } from '@/components/ui/button'
import { linesView } from '@/lib/lens-view'
import { ROUTES } from '@/lib/routes'

/** Anything that throws while rendering a page lands here instead of a blank screen. */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])
  return (
    <>
      <title>Something went wrong · Sōba</title>
      <StatusPage
        lens={linesView('Error', [
          { text: 'This page broke', tone: 'bright' },
          { text: 'Your accounts are untouched', tone: 'normal' },
        ])}
        light="error"
        code={error.digest ? `Reference ${error.digest}` : undefined}
        title="Something went wrong"
        detail="Your accounts are untouched. Try again, or start from the home page."
      >
        <Button onClick={reset}>Try again</Button>
        <Link href={ROUTES.home} className={buttonClasses('secondary')}>
          Go to the home page
        </Link>
      </StatusPage>
    </>
  )
}
