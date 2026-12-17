// Where the plugin thinks its controls stand (hooks/ui/desk/measure.ts) beside where the app's own pane puts them, on every page.
//
//   node --experimental-strip-types tools/desktop-wire/places.mjs [widths, by commas]      exits with 1 when a help mark is off by more than half a line (a pane of 380 px may be)
//
// The plugin works it out from its drawing alone, to keep a hover label in view; the app tells it nothing of it.

import { resolve } from 'node:path'

import { measure } from '../../plugins/project-sentinel/hooks/ui/desk/measure.ts'
import { openApp } from './app.mjs'
import { open, sleep } from './wire.mjs'

const widths = (process.argv[2] ?? '641').split(',').map(Number)
const folder = resolve('.build/wire')
const VIEWS = {
  dashboard: [''], run: ['mission', 'ops', 'handoffs'], context: ['now', 'cache', 'autopilot', 'analytics'], agents: ['now', 'policy', 'access'],
  runtime: ['activity', 'processes', 'services', 'machine', 'log'], security: ['overview', 'findings', 'permissions', 'rules', 'exceptions', 'scans'],
  extensions: ['overview', 'servers', 'skills', 'plugins', 'tools', 'packs'], settings: ['behavior', 'notifications', 'modules', 'profiles', 'display', 'about'],
}
let worst = 0
for (const width of widths) {
  const w = await open({ folder, plugin: resolve('plugins/project-sentinel'), script: [{ text: 'hello', usage: { cache_read_input_tokens: 0, cache_creation_input_tokens: 95_000 } }] })
  let tree = null
  const ask = w.ask
  w.ask = async r => {
    const a = await ask(r)
    if (r.subtype === 'ui_render' && r.component === 'Pane' && a.response?.tree) tree = a.response.tree
    return a
  }
  const p = await openApp({ w, folder, width, height: 752, scale: 1.25 })
  try {
    await sleep(1200)
    await w.attach()
    await w.ask({ subtype: 'ui_panes', surface: 'desktop' })
    for (const line of ['/cr frontier on', '/cr qa on', '/cr cache keep on', '/cr queue --handoff Carry the findings into the README', '/cr budget $30', 'Testing reply', '/cr']) await w.say(line)
    await p.load()
    for (const [tab, views] of Object.entries(VIEWS)) {
      for (const view of views) {
        await p.run('scroller.scrollTop = 0; undefined')
        await p.click(`tab-${tab}`)
        await sleep(350)
        if (view !== '') await p.click(`view:${view}`)
        await sleep(450)
        const real = JSON.parse(await p.run(`(() => { const o = scroller.getBoundingClientRect(); return JSON.stringify({ width: host.querySelector('[data-engine-tree]').getBoundingClientRect().width, height: scroller.scrollHeight, at: [...host.querySelectorAll('[data-press-key]')].map(e => { const r = e.getBoundingClientRect(); return [e.dataset.pressKey, r.x - o.x - 4, r.y - o.y + scroller.scrollTop, r.width, r.height] }) }) })()`))
        const page = measure(tree, real.width)
        const off = real.at.map(([key, x, y]) => ({ key, dx: (page.rects.get(key)?.x ?? NaN) - x, dy: (page.rects.get(key)?.y ?? NaN) - y }))
        const marks = off.filter(o => o.key.startsWith('help-'))
        const most = list => list.reduce((m, o) => (Math.abs(o.dy) > Math.abs(m.dy) || Number.isNaN(o.dy) ? o : m), { key: '-', dx: 0, dy: 0 })
        const side = list => list.reduce((m, o) => (Math.abs(o.dx) > Math.abs(m.dx) ? o : m), { key: '-', dx: 0, dy: 0 })
        const [a, m, s] = [most(off), most(marks), side(marks)]
        worst = Math.max(worst, Number.isNaN(m.dy) ? 999 : Math.abs(m.dy))
        console.log(`${width} ${tab}/${view}: page ${Math.round(page.height)} of ${real.height} px · ${off.length} controls, the farthest off ${a.dy.toFixed(1)} down (${a.key}) · ${marks.length} marks, ${m.dy.toFixed(1)} down (${m.key}), ${s.dx.toFixed(1)} across (${s.key})`)
      }
    }
  } finally {
    p.close()
    await w.close()
  }
  await sleep(500)
}
console.log(`the farthest a help mark is off: ${worst.toFixed(1)} px`)
process.exit(worst > 10 ? 1 : 0)
