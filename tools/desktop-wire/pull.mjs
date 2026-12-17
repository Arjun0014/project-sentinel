// The wheel that pulled back (docs/dev/LEDGER-2.0.md, "The Desktop scroll bug"), and whether it still does.
//
//   node tools/desktop-wire/pull.mjs [plugin folder]      WIDTH, HEIGHT, SCALE, CLAUDE_BIN; exits with 1 when a page moved by itself
//
// At each redraw the app takes the pictures out of the page on show to use them in the next one, then swaps the two. With a
// control of the panel focused, the swap blurs it; whatever in the window measures the page in that moment sees it without its
// pictures, and the browser sets the scroll back to that shorter page's end. The lab's window holds nothing but the pane, so a
// listener stands in for the app's (`measure`). Then, on every page: its height with and without its pictures; and on the pages
// of the owner's traces the wheel one way, slow and fast, turned round, the scrollbar dragged, with figures changing, with a
// help open, from a deep link, each time hands off at the end.

import { resolve } from 'node:path'

import { openApp } from './app.mjs'
import { open, sleep } from './wire.mjs'

const [plugin = 'plugins/project-sentinel'] = process.argv.slice(2)
const WIDTH = Number(process.env.WIDTH ?? 641)
const HEIGHT = Number(process.env.HEIGHT ?? 752)
const folder = resolve('.build/wire')
const w = await open({ folder, plugin: resolve(plugin), script: [{ text: 'hello', usage: { cache_read_input_tokens: 0, cache_creation_input_tokens: 95_000 } }] })
const p = await openApp({ w, folder, width: WIDTH, height: HEIGHT, scale: Number(process.env.SCALE ?? 1.25) })
const [X, Y] = [Math.round(WIDTH / 2), Math.round(HEIGHT / 2)]
const VIEWS = {
  dashboard: [''], run: ['mission', 'ops', 'handoffs'], context: ['now', 'cache', 'autopilot', 'analytics'], agents: ['now', 'policy', 'access'],
  runtime: ['activity', 'processes', 'services', 'machine', 'log'], security: ['overview', 'findings', 'permissions', 'rules', 'exceptions', 'scans'],
  extensions: ['overview', 'servers', 'skills', 'plugins', 'tools', 'packs'], settings: ['behavior', 'notifications', 'modules', 'profiles', 'display', 'about'],
}
const TRACED = [['settings', 'behavior'], ['settings', 'display'], ['run', 'ops'], ['run', 'handoffs'], ['context', 'now'], ['context', 'autopilot'], ['dashboard', '']]
let faults = 0
let turned = 0

async function go(tab, view) {
  await p.run('scroller.scrollTop = 0; undefined')
  await sleep(150)
  await p.click(`tab-${tab}`)
  await sleep(400)
  if (view !== '') await p.click(`view:${view}`)
  await sleep(500)
}

/** What happened to the page while `act` ran and for a while after it: every move against `way` (0: any move once the hands are off). */
async function watched(label, act, { way = 1, wantEnd = false, rest = 700 } = {}) {
  await p.clear()
  await act()
  await sleep(60)
  const off = (await p.log()).tops.at(-1)[0]
  await sleep(rest)
  const s = await p.log()
  turned += 1
  const back = []
  for (let i = 1; i < s.tops.length; i++) {
    const step = s.tops[i][1] - s.tops[i - 1][1]
    if (way !== 0 && step * way < -0.5) back.push(`${s.tops[i - 1][1]} > ${s.tops[i][1]}`)
  }
  // Hands off: what the wheel still has to run is short and goes its way; nothing turns.
  const after = s.tops.filter(t => t[0] > off + 250).map(t => t[1])
  const drift = Math.max(...after) - Math.min(...after)
  const isShort = wantEnd && s.tops.at(-1)[2] - s.tops.at(-1)[1] > 1.5
  const isFault = back.length > 0 || drift > 0.5 || isShort
  if (isFault) faults += 1
  if (isFault || process.env.ALL) console.log(`  ${isFault ? 'FAULT' : 'ok   '} ${label}: at ${s.tops.at(-1)[1]} of ${s.tops.at(-1)[2]}, ${s.draws} drawings, rows told ${s.reports.map(r => r[1]).join(' ')}${back.length > 0 ? `, went back ${back.length} times (${back.slice(0, 3).join('; ')})` : ''}${drift > 0.5 ? `, moved ${drift} px with hands off` : ''}${isShort ? ', never at its end' : ''}`)
}
const wheel = async (ticks, by, every) => {
  for (let i = 0; i < ticks; i++) {
    void p.wheel(by, X, Y)
    await sleep(every)
  }
}

try {
  await sleep(1200)
  await w.attach()
  await w.ask({ subtype: 'ui_panes', surface: 'desktop' })
  for (const line of ['/cr frontier on', '/cr qa on', '/cr subagents block', 'Testing reply', '/cr']) await w.say(line)
  await p.load()
  // Somebody in the app's window who looks at the page when a control loses the focus.
  await p.run(`document.addEventListener('focusout', () => void scroller.scrollHeight, true); undefined`)

  let pages = 0
  for (const [tab, views] of Object.entries(VIEWS)) {
    for (const view of views) {
      await go(tab, view)
      const [full, bare] = JSON.parse(await p.run(`(() => { const imgs = [...host.querySelectorAll('img')]; const at = imgs.map(i => [i, i.parentNode, i.nextSibling]); const full = scroller.scrollHeight; imgs.forEach(i => i.remove()); const bare = scroller.scrollHeight; at.forEach(([i, up, next]) => up.insertBefore(i, next)); return JSON.stringify([full, bare]) })()`))
      pages += 1
      if (full !== bare) {
        faults += 1
        console.log(`  FAULT ${tab}/${view}: ${full} px tall, ${bare} without its pictures`)
      }
    }
  }
  console.log(`${pages} pages looked at with and without their pictures`)

  for (const [tab, view] of TRACED) {
    const at = `${tab}/${view}`
    await go(tab, view)
    await p.move(X, Y)
    await watched(`${at}, down, as a wheel turns`, () => wheel(12, 100, 90), { wantEnd: tab !== 'dashboard' })
    await watched(`${at}, up`, () => wheel(12, -100, 90), { way: -1 })
    await watched(`${at}, down, finely`, () => wheel(70, 14, 16))
    await watched(`${at}, down, fast`, () => wheel(16, 160, 24), { wantEnd: true })
    await watched(`${at}, at its end and on`, () => wheel(6, 100, 120), { wantEnd: true })
    // Turned round on purpose, stopped short of the end: it stays where the hand left it.
    await watched(`${at}, to and fro`, async () => (await wheel(3, -60, 70), await wheel(3, 60, 70), await wheel(2, -100, 90)), { way: 0 })
    await watched(
      `${at}, figures changing`,
      async () => {
        const said = (async () => {
          for (let i = 0; i < 4; i++) {
            await w.say(`/cr checkpoint lab ${i}`)
            await sleep(60)
          }
        })()
        await wheel(8, -100, 110)
        await said
      },
      { way: -1 },
    )
  }
  // The bar dragged: down with the mouse held, then let go.
  await go('settings', 'display')
  const bar = JSON.parse(await p.run(`(() => { const r = scroller.getBoundingClientRect(); return JSON.stringify([r.right - 5, r.top + 60, r.top + r.height * 0.8]) })()`))
  await watched('the scrollbar dragged', async () => {
    const mouse = (type, y, more) => p.cdp('Input.dispatchMouseEvent', { type, x: bar[0], y, ...more })
    await mouse('mouseMoved', bar[1])
    await mouse('mousePressed', bar[1], { button: 'left', clickCount: 1, buttons: 1 })
    for (let i = 1; i <= 10; i++) {
      await mouse('mouseMoved', bar[1] + ((bar[2] - bar[1]) * i) / 10, { buttons: 1 })
      await sleep(40)
    }
    await mouse('mouseReleased', bar[2], { button: 'left', clickCount: 1 })
  })
  // A help opened in its place, then the wheel; and a place the status bar's chips lead to.
  await go('settings', 'behavior')
  const mark = await p.run(`[...host.querySelectorAll('[data-press-key^="help-"]')].map(e => e.dataset.pressKey)[0]`)
  if (typeof mark === 'string') {
    await p.click(mark)
    await sleep(500)
    await p.move(X, Y)
    await watched('a help open, down', () => wheel(12, 100, 90), { wantEnd: true })
    await watched('a help open, up', () => wheel(12, -100, 90), { way: -1 })
  }
  await w.say('/cr decisions')
  await sleep(900)
  await watched('from a deep link, down', () => wheel(10, 100, 90), { wantEnd: true })
  console.log(`${turned} turns of the wheel and the bar, ${faults} faults${p.events.length > 0 ? `, page errors: ${p.events.slice(0, 2).join(' | ')}` : ''}`)
} finally {
  p.close()
  await w.close()
  process.exit(faults > 0 ? 1 : 0)
}
