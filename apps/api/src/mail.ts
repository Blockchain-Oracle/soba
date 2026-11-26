import { env, isProduction } from './env'

/** Codes stay showable in development for as long as they are valid. */
const DEV_CODE_TTL_MS = 10 * 60 * 1000

/**
 * Development: the latest code per address, so the sign-in page can show it
 * ("Dev code: 123456") instead of sending people to the server log or an
 * inbox (test accounts like design-check@soba.test have none). Never filled
 * in production.
 */
const devCodes = new Map<string, { code: string; at: number }>()

/** Codes are shown on the page in development only (with or without an email provider). */
export const showsDevCodes = !isProduction

export function devCodeFor(email: string): string | null {
  if (!showsDevCodes) return null
  const entry = devCodes.get(email.trim().toLowerCase())
  return entry && Date.now() - entry.at < DEV_CODE_TTL_MS ? entry.code : null
}

/**
 * Sends the 6-digit sign-in code. With RESEND_API_KEY set it uses Resend's REST
 * API. In development the code is also kept for the sign-in page (and printed
 * to the server log), and a refused send (a sending domain not verified yet)
 * is logged rather than failing the sign-in. Production needs the provider.
 */
export async function sendSignInCode(email: string, code: string): Promise<void> {
  if (!isProduction) {
    devCodes.set(email.trim().toLowerCase(), { code, at: Date.now() })
    console.log(`[mail:dev] sign-in code for ${email}: ${code}`)
  }
  if (!env.RESEND_API_KEY) {
    if (isProduction) throw new Error('No email provider configured')
    return
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [email],
      subject: `${code} is your Sōba code`,
      text: `Your Sōba sign-in code is ${code}. It expires in 10 minutes. If you didn't ask for it, ignore this email.`,
    }),
  })
  if (response.ok) return
  if (!isProduction) {
    console.warn(`[mail:dev] Resend refused the send (${response.status}); use the code shown on the page`)
    return
  }
  throw new Error(`Email send failed: ${response.status}`)
}
