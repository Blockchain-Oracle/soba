/**
 * Where a result that arrives later reaches the user (`41-money-flow.md`,
 * "every terminal state"): the lens when the glasses are on, Telegram when
 * they're away, and the website's bell always. An answer that came in time is
 * already on the surface that asked, so only late ones go through here.
 */
export function deliveryFor(where: { worn: boolean }): { lens: boolean; telegram: boolean; bell: true } {
  return { lens: where.worn, telegram: !where.worn, bell: true }
}
