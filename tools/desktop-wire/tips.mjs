// Every hover label of the panel, in Claude Desktop's own pane: is all of it in view, is nothing over it, does the page stay put?
//
//   node tools/desktop-wire/tips.mjs [plugin folder]      WIDTH, HEIGHT, SCALE, ONLY (tab or tab/view, by commas), SHOTS=1; exits with 1 when one is not
//
// On every page, scrolled to its top, a third, two thirds and its end: a real pointer goes onto each help mark, icon button and
// tile in view. The label must lie inside the visible pane, be what a pointer at its corners and middle would touch (else a
// later card is painted over it), hold its whole text, and leave the page's place and height as they were.

import { copyFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

import { openApp } from './app.mjs'
import { open, sleep } from './wire.mjs'

const [plugin = 'plugins/project-sentinel'] = process.argv.slice(2)
const WIDTH = Number(process.env.WIDTH ?? 641)
const HEIGHT = Number(process.env.HEIGHT ?? 752)
const ONLY = process.env.ONLY?.split(',')
const folder = resolve('.build/wire')
const VIEWS = {
  dashboard: [''], run: ['mission', 'ops', 'handoffs'], context: ['now', 'cache', 'autopilot', 'analytics'], agents: ['now', 'policy', 'access'],
  runtime: ['activity', 'processes', 'services', 'machine', 'log'], security: ['overview', 'findings', 'permissions', 'rules', 'exceptions', 'scans'],
  extensions: ['overview', 'servers', 'skills', 'plugins', 'tools', 'packs'], settings: ['behavior', 'notifications', 'modules', 'profiles', 'display', 'about'],
}
const w = await open({ folder, plugin: resolve(plugin), script: [{ text: 'hello', usage: { cache_read_input_tokens: 0, cache_creation_input_tokens: 95_000 } }] })
const p = await openApp({ w, folder, width: WIDTH, height: HEIGHT, scale: Number(process.env.SCALE ?? 1.25) })
const sum = { looked: 0, over: 0, under: 0, late: 0, faults: 0 }
const seen = {}
try {
  await sleep(1200)
  await w.attach()
  await w.ask({ subtype: 'ui_panes', surface: 'desktop' })
  for (const line of ['/cr frontier on', '/cr qa on', '/cr cache keep on', '/cr queue --handoff Carry the findings into the README', '/cr watch in 2h the S-002 result', '/cr budget $30', 'Testing reply', '/cr']) await w.say(line)
  await p.load()
  await p.run(`window.label = key => {
    const mark = host.querySelector('[data-press-key="' + CSS.escape(key) + '"]'); const pane = scroller.getBoundingClientRect(); const m = mark?.getBoundingClientRect()
    const shown = [...host.querySelectorAll('[data-hover-card-box]')].filter(e => getComputedStyle(e).display !== 'none' && e.textContent.trim() !== '')
    const at = shown.map(e => { const r = e.getBoundingClientRect(); const text = e.querySelector('span')
      const points = [[r.left + 6, r.top + 4], [r.right - 6, r.top + 4], [r.left + 6, r.bottom - 4], [r.right - 6, r.bottom - 4], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]]
      return { text: e.textContent.slice(0, 40), out: [pane.top - r.top, r.bottom - pane.bottom, pane.left - r.left, r.right - pane.left - scroller.clientWidth].map(x => Math.round(x * 10) / 10), covered: points.filter(([x, y]) => { const hit = host.elementFromPoint(x, y); return !(hit !== null && e.contains(hit)) }).map(([x, y]) => { const hit = host.elementFromPoint(x, y); return Math.round(x) + ',' + Math.round(y) + ' ' + (hit === null ? 'nothing' : hit.tagName + ' ' + (hit.dataset.pressKey ?? hit.textContent.slice(0, 20))) }), cut: text !== null && (text.scrollHeight > text.clientHeight + 1 || text.scrollWidth > text.clientWidth + 1), isUnder: m !== undefined && r.top >= m.bottom - 1, gap: m === undefined ? 0 : Math.round(r.top >= m.bottom - 1 ? r.top - m.bottom : m.top - r.bottom), wide: Math.round(r.width), tall: Math.round(r.height) } })
    return JSON.stringify({ at, top: scroller.scrollTop, height: scroller.scrollHeight, focus: host.activeElement?.dataset.pressKey ?? null })
  }; undefined`)
  for (const [tab, views] of Object.entries(VIEWS)) {
    for (const view of views) {
      if (ONLY !== undefined && !ONLY.includes(tab) && !ONLY.includes(`${tab}/${view}`)) continue
      await p.move(2, 2)
      await p.run('scroller.scrollTop = 0; undefined')
      await sleep(120)
      await p.click(`tab-${tab}`)
      await sleep(350)
      if (view !== '') await p.click(`view:${view}`)
      await sleep(400)
      const end = await p.run('scroller.scrollHeight - scroller.clientHeight')
      const stops = [...new Set([0, 0.33, 0.66, 1].map(s => Math.round(end * s)))]
      for (const top of stops) {
        await p.move(2, 2)
        await p.run(`scroller.scrollTop = ${top}; undefined`)
        await sleep(260)
        const keys = JSON.parse(await p.run(`JSON.stringify([...host.querySelectorAll('[data-press-key]')].filter(e => { const r = e.getBoundingClientRect(), o = scroller.getBoundingClientRect(); return (/^help-/.test(e.dataset.pressKey) || /^tile-/.test(e.dataset.pressKey) || (e.textContent === '·' && e.querySelectorAll('div').length === 1)) && r.top >= o.top && r.bottom <= o.bottom }).map(e => e.dataset.pressKey))`))
        for (const key of keys) {
          const at = await p.place(key)
          if (at === null) continue
          // Off the last label first: one that is open holds the pointer, as it lies over what is under it.
          await p.move(2, 2)
          await sleep(20)
          const was = JSON.parse(await p.run(`label(${JSON.stringify(key)})`))
          await p.move(at.x, at.y)
          await sleep(45)
          let is = JSON.parse(await p.run(`label(${JSON.stringify(key)})`))
          if (is.at.length === 0) {
            // The page may have been drawn again in that moment: the same pointer, still at rest, a little later.
            sum.late += 1
            await sleep(250)
            is = JSON.parse(await p.run(`label(${JSON.stringify(key)})`))
          }
          const l = is.at[0]
          sum.looked += 1
          const faults = []
          if (is.at.length !== 1) faults.push(`${is.at.length} labels show`)
          if (l !== undefined) {
            sum[l.isUnder ? 'under' : 'over'] += 1
            const [up, down, left, right] = l.out
            if (up > 0 || down > 0) faults.push(`${Math.max(up, down)} px of it out of view ${up > 0 ? 'above' : 'below'}`)
            if (left > 0 || right > 0) faults.push(`${Math.max(left, right)} px past the ${left > 0 ? 'left' : 'right'} edge`)
            if (l.covered.length > 0) faults.push(`something is over it at ${l.covered.join('; ')}`)
            if (l.cut) faults.push('its text is cut')
            // Where a mark stands is worked out: within 4 pixels from 640 px on, a wrapped line's worth in a pane of 380.
            if (l.gap < -8 || l.gap > 32) faults.push(`${l.gap} px from its mark`)
          }
          if (is.top !== was.top) faults.push(`the page moved from ${was.top} to ${is.top}`)
          if (is.height !== was.height) faults.push(`the page grew from ${was.height} to ${is.height}`)
          if (faults.length > 0) {
            sum.faults += 1
            if ((seen[`${tab}/${view} ${key}`] ??= 0) < 2) console.log(`  FAULT ${tab}/${view} at ${top} of ${Math.round(end)}, ${key}: ${faults.join('; ')}${l === undefined ? '' : ` ("${l.text}…", ${l.wide} by ${l.tall}, ${l.isUnder ? 'under' : 'over'})`}`)
            seen[`${tab}/${view} ${key}`] += 1
          }
          if (process.env.SHOTS === '1' && l !== undefined && /help-frontier$|help-cache-idle$|help-perm-|tile-ctx/.test(key)) {
            mkdirSync(resolve('.build/gal/tips'), { recursive: true })
            await p.shot('tip')
            copyFileSync(resolve(folder, 'tip.png'), resolve('.build/gal/tips', `${tab}-${view}-${top}-${key.replace(/[^a-z0-9-]/gi, '_')}.png`))
          }
        }
      }
    }
  }
  console.log(`${sum.looked} labels looked at in ${WIDTH} by ${HEIGHT} px: ${sum.over} over their marks, ${sum.under} under them, ${sum.late} a moment late, ${sum.faults} faults${p.events.length > 0 ? `, page errors: ${p.events.slice(0, 2).join(' | ')}` : ''}`)
} finally {
  p.close()
  await w.close()
  process.exit(sum.faults > 0 ? 1 : 0)
}
