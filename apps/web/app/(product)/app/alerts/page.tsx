import { redirect } from 'next/navigation'
import { ROUTES } from '@/lib/routes'

/** Alerts grew into Shortcuts (plan §R5.5); old links land there. */
export default function Page() {
  redirect(ROUTES.shortcuts)
}
