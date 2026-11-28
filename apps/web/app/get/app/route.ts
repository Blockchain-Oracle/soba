import { NextResponse } from 'next/server'
import { EVEN_APP_ANDROID_URL, EVEN_APP_IOS_URL } from '@/lib/config'

/**
 * What the QR codes open: the Even Realities app in this phone's store
 * (App Store on iPhone and iPad, Google Play on Android), or /get elsewhere.
 */
export function GET(request: Request) {
  const agent = request.headers.get('user-agent') ?? ''
  if (/iPhone|iPad|iPod/i.test(agent)) return NextResponse.redirect(EVEN_APP_IOS_URL, 302)
  if (/Android/i.test(agent)) return NextResponse.redirect(EVEN_APP_ANDROID_URL, 302)
  return NextResponse.redirect(new URL('/get', request.url), 302)
}
