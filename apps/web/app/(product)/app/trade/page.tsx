import { redirect } from 'next/navigation'
import { DEFAULT_TRADE_COIN, tradeRoute } from '@/lib/routes'

/** /app/trade on its own opens the default coin's page. */
export default function Page() {
  redirect(tradeRoute(DEFAULT_TRADE_COIN))
}
