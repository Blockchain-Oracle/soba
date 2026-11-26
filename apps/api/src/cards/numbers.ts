export { formatQty, formatUsd, formatUsdPrice, signedPct, signedUsd } from '@soba/glass-format'

/** "45¢", "97.5¢": a limit price exactly as it rests (formatCents rounds above 10¢). */
export const exactCents = (price: number) => `${Number((price * 100).toFixed(1))}¢`

/** Prediction shares, as Polymarket counts them (hundredths): "10.64", "1,250". */
export const formatShares = (shares: number) =>
  shares.toLocaleString('en-US', { maximumFractionDigits: shares >= 1_000 ? 0 : 2 })
