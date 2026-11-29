/** The name Sōba's trading agent carries on Hyperliquid, and how long one approval lasts. */
export const AGENT_NAME = 'soba'
export const AGENT_VALID_DAYS = 180

/** The approval name Hyperliquid reads its expiry from ("soba valid_until 1811…"). */
export const agentApprovalName = (validUntil: number) => `${AGENT_NAME} valid_until ${validUntil}`

export const agentValidUntil = (now = Date.now()) => now + AGENT_VALID_DAYS * 24 * 60 * 60 * 1000
