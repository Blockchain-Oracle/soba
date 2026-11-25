'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import { StatusPage } from '@/components/status-page'
import { buttonClasses, CommandButton } from '@/components/ui/command-button'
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
        code={error.digest ? `Reference ${error.digest}` : undefined}
        title="Something went wrong"
        detail="Your accounts are untouched. Try again, or start from the home page."
      >
        <CommandButton onClick={reset}>Try again</CommandButton>
        <Link href={ROUTES.home} className={buttonClasses('secondary')}>
          Go to the home page
        </Link>
      </StatusPage>
    </>
  )
}
