import type { BaseLayoutProps, LinkItemType } from 'fumadocs-ui/layouts/shared'
import { SobaMark } from '@/components/soba-mark'
import { DOCS, SITE } from './site'

/** The one filled action in the bar: into the app, as the landing's "Try free". */
const openApp: LinkItemType = {
  type: 'custom',
  secondary: true,
  children: (
    <a
      href={SITE.try}
      className="accent-fill inline-flex h-8 items-center rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap transition-opacity hover:opacity-90"
    >
      Try Sōba
    </a>
  ),
}

/** The bar on every page: the lit-lens mark, "Sōba / docs", the source on GitHub, the theme switch, and the app. */
export function baseOptions(): BaseLayoutProps {
  return {
    githubUrl: SITE.repo,
    nav: {
      title: (
        <span className="flex items-center gap-2.5">
          <SobaMark width={30} />
          <span className="text-[17px] font-semibold tracking-[-0.03em] text-ink">{SITE.name}</span>
          <span className="label-mono hidden sm:inline">/ docs</span>
        </span>
      ),
      url: '/',
    },
    links: [openApp],
  }
}

/** The home page's bar also names the docs' sections (inside the docs they are the tabs). */
export function homeOptions(): BaseLayoutProps {
  const base = baseOptions()
  return {
    ...base,
    links: [
      { text: 'Guide', url: DOCS.start, active: 'nested-url' },
      { text: 'Glasses', url: DOCS.lens, active: 'nested-url' },
      { text: 'Apps', url: DOCS.apps, active: 'nested-url' },
      { text: 'Automate', url: DOCS.automate, active: 'nested-url' },
      { text: 'Build', url: DOCS.build, active: 'nested-url' },
      openApp,
    ],
  }
}
