/** A short, friendly name for the glasses: the display name, else the email's local part. */
export function displayName(user: { name?: string | null; email?: string | null }): string {
  const name = user.name?.trim()
  if (name) return name.split(/\s+/)[0] ?? name
  const email = user.email ?? ''
  if (email && !email.endsWith('.invalid')) return email.split('@')[0] ?? 'there'
  return 'there'
}
