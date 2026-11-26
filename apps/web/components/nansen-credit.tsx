/**
 * Nansen's redistribution guide asks for credit where its market data is
 * shown (the 24-hour market numbers); a footer line is one of its accepted
 * forms. Wallet profit and loss needs none.
 */
export function NansenCredit({ className }: { className?: string }) {
  return (
    <p className={className ?? 'mt-14 text-center text-2xs text-muted-ink'}>
      Blockchain analytics powered by{' '}
      <a
        href="https://www.nansen.ai"
        target="_blank"
        rel="noreferrer"
        className="underline-offset-2 hover:underline"
      >
        Nansen<span className="sr-only"> (opens in a new tab)</span>
      </a>
    </p>
  )
}
