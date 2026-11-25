/** Every page's path in one place (§R5), so links never drift from the routes. */
export const ROUTES = {
  home: '/',
  demo: '/demo',
  signIn: '/signin',
  link: '/link',
  app: '/app',
  apps: '/app/apps',
  activity: '/app/activity',
  alerts: '/app/alerts',
  telegram: '/app/telegram',
  glasses: '/app/glasses',
  settings: '/app/settings',
} as const

/** Landing page chapters (anchors). */
export const LANDING_SECTIONS = [
  { href: '/#how', label: 'How it works' },
  { href: '/#apps', label: 'Apps' },
  { href: '/#safety', label: 'Safety' },
] as const
