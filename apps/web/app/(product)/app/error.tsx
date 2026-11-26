'use client'

import { RefreshCw } from 'lucide-react'
import Link from 'next/link'
import { Button, buttonClasses } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { ROUTES } from '@/lib/routes'

/** A page broke: the sidebar and top bar stay, so everything else is one press away. */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <Card className="mx-auto mt-10 max-w-lg">
      <EmptyState
        icon={RefreshCw}
        title="This page didn’t load"
        body={`Your accounts are untouched. Try again, or go to Overview.${error.digest ? ` Reference ${error.digest}.` : ''}`}
        action={
          <>
            <Button size="sm" onClick={reset}>
              Try again
            </Button>
            <Link href={ROUTES.app} className={buttonClasses('secondary', 'sm')}>
              Overview
            </Link>
          </>
        }
      />
    </Card>
  )
}
