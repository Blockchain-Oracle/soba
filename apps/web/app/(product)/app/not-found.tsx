import { Compass } from 'lucide-react'
import Link from 'next/link'
import { buttonClasses } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { ROUTES } from '@/lib/routes'

/** An address inside the app that doesn't exist: search or go to Overview. */
export default function AppNotFound() {
  return (
    <Card className="mx-auto mt-10 max-w-lg">
      <EmptyState
        icon={Compass}
        title="This page isn’t here"
        body="The link may be old. Press ⌘K to search, or go to Overview."
        action={
          <Link href={ROUTES.app} className={buttonClasses('primary', 'sm')}>
            Overview
          </Link>
        }
      />
    </Card>
  )
}
