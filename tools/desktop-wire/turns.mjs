// Turns a real wheel over the panel in Claude Desktop's own pane (app.mjs), many ways, and tells every move back apart.
//
//   node tools/desktop-wire/turns.mjs [plugin folder] [scale] [times slower] [sections, by commas]
//
// Each section: the pointer anywhere on the page, a fast wheel and a fine one, down and up, with the engine's answers at once,
// late, and late by chance, and while the figures change. A move back is `moved` (the app's code set the place: by which call),
// `clamped` (the page became shorter than where it stood) or `native` (neither). A turn is `short` when it did not get where
// the wheel went. Only the odd ones are printed, then the sum.

import { resolve } from 'node:path'

import { openApp } from './app.mjs'
import { open, sleep } from './wire.mjs'

const [plugin = 'plugins/project-sentinel', scale = '1', slower = '1', sections = 'dashboard,run,context,settings'] = process.argv.slice(2)
const WIDTH = 690
const HEIGHT = 700
const folder = resolve('.build/wire')
const w = await open({ folder, plugin: resolve(plugin) })
const p = await openApp({ w, folder, width: WIDTH, height: HEIGHT, scale: Number(scale) })
// The same chances each time.
let seed = 7
const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const sum = { turns: 0, moved: 0, clamped: 0, native: 0, short: 0 }

async function turn(label, { ticks = 10, every = 90, by = 100, during } = {}) {
  const [x, y] = [Math.round(30 + chance() * (WIDTH - 60)), Math.round(30 + chance() * (HEIGHT - 60))]
  await p.move(x, y)
  await sleep(120)
  await p.clear()
  const from = await p.run('scroller.scrollTop')
  const other = during?.()
  for (let i = 0; i < ticks; i++) {
    void p.wheel(by, x, y)
    await sleep(every)
  }
  await sleep(700)
  await other
  const s = await p.log()
  const way = Math.sign(by)
  const odd = []
  sum.turns += 1
  for (let i = 1; i < s.tops.length; i++) {
    const [before, was] = s.tops[i - 1]
    const [at, is, end] = s.tops[i]
    if ((is - was) * way >= -1) continue
    const move = s.moves.find(m => m[0] >= before - 40 && m[0] <= at + 2)
    const kind = move !== undefined ? 'moved' : way > 0 && was > end + 0.5 ? 'clamped' : 'native'
    sum[kind] += 1
    odd.push(`${kind} ${was}>${is}${move === undefined ? '' : ` by ${move[3]}`}`)
  }
  const to = s.tops.at(-1)[1]
  const end = s.height - s.view
  const want = Math.max(0, Math.min(end, from + ticks * by))
  const isShort = (want - to) * way > 25
  if (isShort) sum.short += 1
  if (odd.length > 0 || isShort || s.moves.length > 0) console.log(`  ${label} at ${x},${y}: ${from} to ${to}, wanted ${Math.round(want)} of ${end}${isShort ? ' SHORT' : ''}, held ${s.held}, ${odd.slice(0, 4).join(' | ')}`)
}

try {
  await sleep(1200)
  await w.attach()
  await w.ask({ subtype: 'ui_panes', surface: 'desktop' })
  for (let i = 0; i < 5; i++) await w.say(`/cr queue --handoff item ${i}`)
  await w.say('/cr')
  await p.load()
  if (Number(slower) > 1) await p.cdp('Emulation.setCPUThrottlingRate', { rate: Number(slower) })
  const lags = { 'at once': () => 0, '150 ms late': () => 150, 'late by chance': () => chance() * 500, 'drawings late': kind => (kind === 'ui_render' ? 350 : 5), 'scrolls late': kind => (kind === 'ui_scroll' ? 350 : 5) }
  const change = async () => {
    for (let i = 0; i < 5; i++) {
      await w.say(`/cr queue --handoff more ${i}`)
      await sleep(80)
    }
  }
  for (const section of sections.split(',')) {
    p.lag = lags['at once']
    await p.run('scroller.scrollTop = 0; undefined')
    await sleep(300)
    await p.click(`tab-${section}`)
    await sleep(700)
    if (section === 'run') await p.click('view:ops')
    await sleep(700)
    for (const [name, lag] of Object.entries(lags)) {
      p.lag = lag
      for (const [way, sign] of [['down', 1], ['up', -1]]) await turn(`${section}, ${name}, ${way}`, { by: 100 * sign })
      for (const [way, sign] of [['down', 1], ['up', -1]]) await turn(`${section}, ${name}, fine, ${way}`, { by: 14 * sign, every: 16, ticks: 45 })
    }
    for (const [way, sign] of [['down', 1], ['up', -1]]) await turn(`${section}, changing, ${way}`, { by: 100 * sign, during: change })
  }
  console.log(JSON.stringify(sum), p.events.length > 0 ? p.events.slice(0, 2) : '')
} finally {
  p.close()
  await w.close()
  process.exit(0)
}
