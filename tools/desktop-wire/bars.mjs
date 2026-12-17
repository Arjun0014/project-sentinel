// The bars of the run's contexts (ui/desk/contexts.tsx), in Claude Desktop's own pane: a real pointer on each, does that one's own
// label open, over its own bar, whole, with nothing over it, and go when the pointer goes?
//
//   python tools/desktop-preview/preview.py                        draws the pages once (trees.json)
//   node tools/desktop-wire/bars.mjs [out folder for pictures]     SCALE; exits with 1 on a fault
//
// On the preview's made-up run of five contexts, at the Dashboard's end and at the head of Run → Handoffs. No Claude Code runs.

import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { openApp } from './app.mjs'
import { PANE, sleep } from './wire.mjs'

const out = process.argv[2]
const trees = JSON.parse(readFileSync('tools/desktop-preview/out/trees.json', 'utf8')).filter(t => t.surface === 'desktop')
const folder = resolve('.build/wire')
mkdirSync(folder, { recursive: true })
if (out !== undefined) mkdirSync(resolve(out), { recursive: true })
let faults = 0
for (const width of [500, 690, 1400]) {
  for (const name of ['past-dashboard', 'past-handoffs']) {
    const tree = trees.filter(t => t.name === `pane-${name}`).sort((a, b) => Math.abs(a.columns - width / 8.8) - Math.abs(b.columns - width / 8.8))[0].tree
    const panes = { panes: [{ id: PANE.instance_id, title: 'Control Room', plugin: 'project-sentinel', rows: 36, columns: 78 }], shown_id: PANE.instance_id, focused_id: null, focus_requested_id: null }
    const w = { onPush: () => undefined, ask: async r => ({ subtype: 'success', response: r.subtype === 'ui_panes' ? panes : r.subtype !== 'ui_render' ? {} : { tree, props: r.props ?? {}, rewritten: false, hooked: true, drawn_by: ['project-sentinel'] } }) }
    const p = await openApp({ w, folder, width, height: 2400, scale: Number(process.env.SCALE ?? 1) })
    try {
      await p.load()
      await p.run(`window.chart = () => { const i = [...host.querySelectorAll('img')].find(x => /contexts got/.test(x.alt)); const r = i.parentElement.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } }
        window.labels = () => [...host.querySelectorAll('[data-hover-card-box]')].filter(e => getComputedStyle(e).display !== 'none' && /^Session/.test(e.textContent)).map(e => { const r = e.getBoundingClientRect(); const pane = scroller.getBoundingClientRect(); const hit = host.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { text: e.textContent, lines: [...e.querySelectorAll('span')].map(s => s.innerText), x: r.x, y: r.y, width: r.width, height: r.height, isIn: r.x >= pane.x && r.right <= pane.x + scroller.clientWidth && r.y >= pane.y && r.bottom <= pane.bottom, isOnTop: hit !== null && e.contains(hit), isCut: [...e.querySelectorAll('span')].some(s => s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 1) } }); undefined`)
      const at = JSON.parse(await p.run('JSON.stringify(chart())'))
      const said = []
      for (let i = 0; i < 5; i++) {
        // Ten places, the first five with a bar in them; low in the column, where every bar is.
        const x = at.x + (at.width * (i + 0.5)) / 10
        await p.move(x, at.y + at.height - 8)
        await sleep(120)
        const open = JSON.parse(await p.run('JSON.stringify(labels())'))
        const l = open[0]
        const why = []
        if (open.length !== 1) why.push(`${open.length} labels open`)
        else {
          if (!l.text.startsWith(`Session ${i + 1} `)) why.push(`it says "${l.text.slice(0, 30)}"`)
          if (!l.isIn) why.push('it leaves the pane')
          if (!l.isOnTop) why.push('something is over it')
          if (l.isCut) why.push('its text is cut')
          // Over its bar, or under the chart where the page begins with it; from its column's left, or against the edge. The
          // made-up page was drawn for a width of its own, so sideways it is held to a column only.
          if (l.y + l.height > at.y + at.height && l.y < at.y + at.height) why.push('it lies on its own bar')
          if (Math.abs(l.x - (x - at.width / 20)) > at.width / 20 && l.x + l.width < at.x + at.width - 12) why.push(`${Math.round(l.x - x)} px from its bar`)
          said.push(l.lines.join(' / ').replace(/\n/g, ' | '))
        }
        if (why.length > 0) { faults += 1; console.log(`  FAULT ${name} at ${width}, bar ${i + 1}: ${why.join('; ')} ${JSON.stringify(l ?? null)}`) }
        if (out !== undefined && i === 2) { await p.shot('bars', Math.ceil(at.y + at.height + 60)); copyFileSync(resolve(folder, 'bars.png'), resolve(out, `${name}-${width}.png`)) }
      }
      await p.move(4, 4)
      await sleep(120)
      const left = await p.run('labels().length')
      if (left !== 0) { faults += 1; console.log(`  FAULT ${name} at ${width}: ${left} stay open`) }
      console.log(`${name} at ${width}: ${said.length} labels${width === 690 ? `\n    ${said.join('\n    ')}` : ''}`)
      if (p.events.length > 0) console.log('page errors:', p.events.slice(0, 2))
    } finally {
      p.close()
      await sleep(400)
    }
  }
}
console.log(`${faults} faults`)
process.exit(faults === 0 ? 0 : 1)
