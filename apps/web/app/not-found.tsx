import Link from 'next/link'
import { StatusPage } from '@/components/status-page'
import { buttonClasses } from '@/components/ui/button'
import { linesView } from '@/lib/lens-view'
import { ROUTES } from '@/lib/routes'

export const metadata = { title: 'Page not found' }

export default function NotFound() {
  return (
    <StatusPage
      lens={linesView(
        '404',
        [
          { text: 'Nothing at this address', tone: 'bright' },
          { text: 'The link may be old', tone: 'normal' },
        ],
        'double-tap: back',
      )}
      title="This page isn’t here"
      detail="The link may be old, or the address has a typo."
    >
      <Link href={ROUTES.home} className={buttonClasses('primary')}>
        Go to the home page
      </Link>
      <Link href={ROUTES.try} className={buttonClasses('secondary')}>
        Try Sōba
      </Link>
    </StatusPage>
  )
}
