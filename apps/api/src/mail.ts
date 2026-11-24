import { env, isProduction } from './env'

/**
 * Sends the 6-digit sign-in code. With RESEND_API_KEY set it uses Resend's REST
 * API; without it (development only) the code is printed to the server log so
 * the flow can be exercised locally. Production refuses to start without a provider.
 */
export async function sendSignInCode(email: string, code: string): Promise<void> {
  if (!env.RESEND_API_KEY) {
    if (isProduction) throw new Error('No email provider configured')
    console.log(`[mail:dev] sign-in code for ${email}: ${code}`)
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
  if (!response.ok) throw new Error(`Email send failed: ${response.status}`)
}
