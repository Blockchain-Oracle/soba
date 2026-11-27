/**
 * The design system's guard: components use the tokens (radius, type scale,
 * colours), never one-off values. Fails on hard-coded `rounded-[…]`,
 * `text-[Npx]` and hex colours in the folders already rebuilt on the kit;
 * each page's folder joins the list when it is rebuilt.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname
const CLEAN = [
  'features',
  'components/ui',
  'components/kit',
  'components/shell',
  'components/overview',
  'components/trade',
  'components/markets',
  'components/swap',
  'components/bets',
  'components/activity',
  'components/earn',
  'components/alerts',
  'components/auth',
  'components/connections',
  'components/dashboard',
  'components/glasses',
  'components/lens',
  'components/link',
  'components/settings',
  'components/shortcuts',
  'components/telegram',
  'components/brand',
  'components/app',
  'components/site-footer.tsx',
  'components/status-page.tsx',
  'components/nansen-credit.tsx',
]
// Files where a raw colour is the medium, each with its reason.
const RAW_COLOUR_OK = {
  'components/glasses/scene-palette.ts': 'WebGL materials and lights take real colours, not CSS variables',
  'components/ui/chapter-player.tsx':
    'its stage is drawn on a canvas from colour ramps it computes, which take real colours',
}
const RULES = [
  { name: 'one-off corner radius (use rounded-xs…2xl)', re: /rounded-\[/ },
  { name: 'one-off font size (use text-2xs…5xl)', re: /text-\[\d+(?:\.\d+)?px\]/ },
  { name: 'hard-coded colour (use a token)', re: /#[0-9a-fA-F]{3,8}\b/, hex: true },
]
// Lines that may name a colour on purpose: comments.
const isComment = (line) => /^\s*(\/\/|\*|\/\*)/.test(line)

function* files(dir) {
  if (!statSync(dir).isDirectory()) {
    yield dir
    return
  }
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* files(path)
    else if (/\.(tsx|ts)$/.test(name)) yield path
  }
}

let problems = 0
for (const folder of CLEAN) {
  for (const file of files(join(ROOT, folder))) {
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (isComment(line)) return
        for (const rule of RULES) {
          if (rule.hex && relative(ROOT, file) in RAW_COLOUR_OK) continue
          if (rule.re.test(line)) {
            problems++
            console.log(`${relative(ROOT, file)}:${i + 1}  ${rule.name}\n    ${line.trim().slice(0, 140)}`)
          }
        }
      })
  }
}
if (problems) {
  console.log(`\n${problems} design-system problem${problems === 1 ? '' : 's'}`)
  process.exit(1)
}
console.log(`Design system: clean (${CLEAN.join(', ')})`)
