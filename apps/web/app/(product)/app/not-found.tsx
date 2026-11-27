import Link from 'next/link'
import { LensStage } from '@/components/lens/lens-stage'
import { buttonClasses } from '@/components/ui/button'
import { linesView } from '@/lib/lens-view'
import { ROUTES } from '@/lib/routes'

/** An address inside the app that doesn't exist: the lens says so, then search or go Home. */
export default function AppNotFound() {
  return (
    <div className="mx-auto mt-10 flex max-w-md flex-col items-center gap-6 text-center">
      <LensStage
        view={linesView(
          '404',
          [
            { text: 'Nothing at this address', tone: 'bright' },
            { text: 'Press ⌘K to search', tone: 'normal' },
          ],
          'double-tap: back',
        )}
        className="max-w-[400px]"
      />
      <div>
        <h1 className="text-heading text-ink">This page isn’t here</h1>
        <p className="mt-1 text-support text-muted-ink">The link may be old. Search, or go Home.</p>
      </div>
      <Link href={ROUTES.app} className={buttonClasses('primary', 'sm')}>
        Home
      </Link>
    </div>
  )
}
