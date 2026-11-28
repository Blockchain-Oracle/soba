/** Sōba's two looks: the render's dark (the default) and light. */
export type Theme = 'dark' | 'light'

/** Where the choice is kept on this browser. */
export const THEME_KEY = 'soba-theme'

/**
 * Runs in <head> before the page paints: puts the saved theme on <html>, so a
 * light choice never flashes dark first. Kept tiny and dependency-free.
 */
export const THEME_BOOT = `try{var t=localStorage.getItem('${THEME_KEY}');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}`

export function readTheme(): Theme {
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
}

export function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute('data-theme', theme)
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {}
  window.dispatchEvent(new CustomEvent('soba-theme', { detail: theme }))
}
