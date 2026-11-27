/**
 * What people see when an app stops updating: the cause in plain words and
 * what happens next. The venue's own message goes to the server log only.
 */
const RULES: { test: RegExp; say: (app: string) => string }[] = [
  {
    test: /\b(401|403)\b|invalid (api[- ]?)?key|api[- ]?key|signature|unauthori[sz]ed|permission|forbidden/i,
    say: (app) => `${app} rejected the key. Reconnect it on its page.`,
  },
  {
    test: /\b429\b|rate limit|too many requests/i,
    say: (app) => `${app} is busy. Sōba slows down and retries.`,
  },
  {
    test: /fetch failed|network|ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket|timed? ?out|not answering|reach/i,
    say: (app) => `Can’t reach ${app} right now. Sōba keeps trying.`,
  },
]

/** Messages Sōba already wrote for people pass through unchanged. */
const OWN = /^(Sōba can’t read|The key is missing)/

export function plainReason(app: string, message: string): string {
  if (OWN.test(message)) return message
  return (
    RULES.find((rule) => rule.test.test(message))?.say(app) ??
    `${app} isn’t answering properly. Sōba keeps trying.`
  )
}
