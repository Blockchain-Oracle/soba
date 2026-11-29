import { redirect } from 'next/navigation'
import { ROUTES } from '@/lib/routes'

/**
 * The old sandbox ran on pretend money. Trying Sōba is now a demo account on
 * real test networks, with its glasses on Home: this address leads there.
 * (The sandbox's parts live on in the glasses: components/glasses.)
 */
export default function Page() {
  redirect(ROUTES.try)
}
