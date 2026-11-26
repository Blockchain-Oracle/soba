/** How a signed-in person is named: email, or what they signed in with. */
export function accountLabel(user: { name?: string | null; email: string }): string {
  if (user.email.endsWith('@telegram.invalid')) return user.name || 'Telegram account'
  if (user.email.includes('.placeholder.invalid') || user.email.endsWith('.invalid'))
    return user.name || 'Wallet'
  return user.email
}

/** One letter for the avatar. */
export function initialOf(user: { name?: string | null; email: string }): string {
  return (user.name || accountLabel(user) || '?').replace(/^0x/, '').trim().charAt(0).toUpperCase() || '?'
}

/** A short, friendly name: the first name, else the email's local part (never a placeholder). */
export function firstNameOf(user: { name?: string | null; email: string } | undefined): string {
  const name = user?.name?.trim()
  if (name) return name.split(/\s+/)[0] ?? name
  const email = user?.email ?? ''
  if (email && !email.endsWith('.invalid')) return email.split('@')[0] ?? 'there'
  return 'there'
}
