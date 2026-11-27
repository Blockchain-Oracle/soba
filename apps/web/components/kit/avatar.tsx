import { UserRound } from 'lucide-react'
import type { CSSProperties } from 'react'
import { initialOf } from '@/lib/account'
import { isGuest } from '@/lib/auth-client'
import { cn } from '@/lib/utils'

interface AvatarUser {
  id: string
  name?: string | null
  email: string
  image?: string | null
  isAnonymous?: boolean | null
}

/** A small, stable hash of the account id: the same person always gets the same colours. */
function hashOf(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return h >>> 0
}

/**
 * Three soft lights in one hue family, placed from the account id (in the
 * spirit of 21st.dev's Fallback Avatar, drawn in CSS: no canvas to paint).
 */
function lightsFor(id: string, hueOf?: number): CSSProperties {
  const h = hashOf(id)
  const hue = hueOf ?? h % 360
  const at = (shift: number) => `${20 + ((h >>> shift) % 60)}% ${20 + ((h >>> (shift + 7)) % 60)}%`
  return {
    background: [
      `radial-gradient(circle at ${at(3)}, oklch(0.84 0.13 ${hue}) 0%, transparent 55%)`,
      `radial-gradient(circle at ${at(11)}, oklch(0.66 0.19 ${(hue + 55) % 360}) 0%, transparent 60%)`,
      `oklch(0.42 0.11 ${(hue + 320) % 360})`,
    ].join(', '),
  }
}

/** Practice violet's hue: a visitor's lights stay in the colour of lent accounts. */
const PRACTICE_HUE = 290

/**
 * Who's signed in, at a glance: their own photo when the sign-in gave one;
 * otherwise their initial over lights drawn from their account, never a flat
 * disc. A visitor trying Sōba gets lights in Practice violet and no initial:
 * the accounts here are lent, not theirs.
 */
export function Avatar({
  user,
  size = 40,
  className,
}: {
  user: AvatarUser
  size?: number
  className?: string
}) {
  const box = { width: size, height: size }
  if (isGuest(user))
    return (
      <span
        className={cn(
          'grid shrink-0 place-items-center rounded-full ring-1 ring-white/15 ring-inset',
          className,
        )}
        style={{ ...box, ...lightsFor(user.id, PRACTICE_HUE) }}
      >
        <UserRound
          className="text-white drop-shadow-sm"
          style={{ width: size * 0.45, height: size * 0.45 }}
          aria-hidden
        />
      </span>
    )
  if (user.image)
    return (
      // biome-ignore lint/performance/noImgElement: a sign-in provider's photo (Google), any host
      <img
        src={user.image}
        alt=""
        referrerPolicy="no-referrer"
        className={cn('shrink-0 rounded-full object-cover ring-1 ring-hairline', className)}
        style={box}
      />
    )
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center rounded-full font-semibold text-on-accent ring-1 ring-white/15 ring-inset',
        className,
      )}
      style={{ ...box, ...lightsFor(user.id), fontSize: size * 0.42 }}
    >
      <span className="text-white drop-shadow-sm">{initialOf(user)}</span>
    </span>
  )
}
