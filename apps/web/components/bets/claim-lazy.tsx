'use client'

import dynamic from 'next/dynamic'

/**
 * The claim parts, loaded only when a won bet is on screen: they bring the
 * wallet kit, which no other part of these pages needs.
 */
export const ClaimButton = dynamic(() => import('./claim-button').then((m) => m.ClaimButton), {
  ssr: false,
  loading: () => <span className="skeleton block h-8 w-28 rounded-md" aria-hidden />,
})

export const ClaimBanner = dynamic(() => import('./claim-button').then((m) => m.ClaimBanner), {
  ssr: false,
  loading: () => <span className="skeleton mb-4 block h-14 rounded-lg" aria-hidden />,
})
