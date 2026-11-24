import Link from 'next/link'
import { Logo } from '@/components/brand/logo'
import { pillClasses } from '@/components/ui/command-button'

const LINKS = [
  { href: '#how', label: 'How it works' },
  { href: '#safety', label: 'Safety' },
  { href: '#apps', label: 'Apps' },
]

/** Marketing bar: 64px, black, sticky; logo left, chapters centre, account right. */
export function SiteHeader() {
  return (
    <header className="force-dark sticky top-0 z-40 border-b border-edge bg-canvas/85 text-body backdrop-blur-lg">
      <div className="mx-auto flex h-16 max-w-[1856px] items-center justify-between gap-6 px-5 md:px-8">
        <Logo />
        <nav aria-label="Sections" className="flex items-center gap-1 max-md:hidden">
          {LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-[4px] px-3.5 py-1.5 text-[15px] tracking-[-0.01em] text-caption transition-colors hover:text-headline"
            >
              {link.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/app" className={pillClasses('ghost', 'sm', 'max-sm:hidden')}>
            Sign in
          </Link>
          <Link href="/link" className={pillClasses('primary', 'sm')}>
            Link glasses
          </Link>
        </div>
      </div>
    </header>
  )
}
