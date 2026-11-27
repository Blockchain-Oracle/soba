/** Unsigned money, compact: "$12,345" / "$3.10". One formatter for every surface's words. */
export function formatUsd(value: number): string {
  const abs = Math.abs(value)
  const digits = abs >= 100 ? 0 : 2
  return `$${abs.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`
}
