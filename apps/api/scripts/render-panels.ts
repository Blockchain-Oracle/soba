/**
 * Renders every Telegram panel for one account, as the bot would send them,
 * without Telegram: `tsx --env-file=.env scripts/render-panels.ts <userId> <out-dir>`.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type PanelId, panelFor } from '../src/telegram/panels'
import { png } from '../src/telegram/render/draw'

const [userId, out = '.'] = process.argv.slice(2)
if (!userId) throw new Error('Usage: render-panels.ts <userId> <out-dir>')
for (const id of ['home', 'open', 'today', 'calls', 'money', 'settings'] as PanelId[]) {
  const started = Date.now()
  const panel = await panelFor(userId, id)
  writeFileSync(join(out, `panel-${id}.png`), await png(panel.picture))
  const buttons = panel.keyboard.inline_keyboard.map((row) => row.map((b) => b.text).join(' | '))
  console.log(`\n## ${id} (${Date.now() - started} ms)\n${panel.caption}\n[${buttons.join(']\n[')}]`)
}
process.exit(0)
