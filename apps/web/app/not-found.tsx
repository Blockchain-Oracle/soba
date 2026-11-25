import Link from 'next/link'
import { StatusPage } from '@/components/status-page'
import { buttonClasses } from '@/components/ui/command-button'
import { ROUTES } from '@/lib/routes'

export const metadata = { title: 'Page not found' }

export default function NotFound() {
  return (
    <StatusPage
      code="404"
      title="This page isn’t here"
      detail="The link may be old, or the address has a typo."
    >
      <Link href={ROUTES.home} className={buttonClasses('primary')}>
        Go to the home page
      </Link>
      <Link href={ROUTES.demo} className={buttonClasses('secondary')}>
        Try the live demo
      </Link>
    </StatusPage>
  )
}
