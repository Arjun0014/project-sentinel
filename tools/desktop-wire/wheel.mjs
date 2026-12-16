// Turns a real mouse wheel over the panel in a real Chromium, with a real Claude Code behind it, and looks at where the page goes.
//
//   node tools/desktop-wire/wheel.mjs [work folder] [plugin folder]
//
// page.js is the app's pane as far as scrolling goes. Reported for each way of scrolling: how far the page got, and every
// time it went back while the wheel went on. CHROME names the browser; COLUMNS_, BODY the pane's size.

import { resolve } from 'node:path'

import { openPage } from './chromium.mjs'
import { open, sleep } from './wire.mjs'

const folder = resolve(process.argv[2] ?? '.build/wire')
const w = await open({ folder, plugin: resolve(process.argv[3] ?? 'plugins/project-sentinel') })
const page = await openPage({ w, folder })
const { run, wheel, press, shot, events } = page

/** Ticks of the wheel, then a rest; what the page did meanwhile. */
async function turn(label, { ticks = 12, every = 90, by = 100, before, during } = {}) {
  await run('scroller.scrollTop = 0; undefined')
  await sleep(500)
  await before?.()
  await run('log.tops.length = 0; log.set.length = 0; log.swaps = 0; log.slowest = 0')
  const other = during?.()
  for (let i = 0; i < ticks; i++) {
    void wheel(by)
    await sleep(every)
  }
  await sleep(700)
  await other
  const seen = JSON.parse(await run('JSON.stringify({ tops: log.tops, set: log.set, swaps: log.swaps, slowest: log.slowest, height: scroller.scrollHeight, view: scroller.clientHeight })'))
  let back = 0
  const steps = []
  for (let i = 1; i < seen.tops.length; i++) {
    const d = seen.tops[i][1] - seen.tops[i - 1][1]
    if (d < -1) (back += 1), steps.push(`${seen.tops[i - 1][1]}>${seen.tops[i][1]}`)
  }
  const to = seen.tops.at(-1)?.[1] ?? 0
  const want = Math.min(ticks * by, seen.height - seen.view)
  console.log(`${label}: ${back === 0 ? 'never back' : `BACK ${back} times (${steps.slice(0, 6).join(', ')})`} · reached ${to} of ${want} px · ${seen.swaps} swaps, slowest ${Math.round(seen.slowest)} ms · set by answers ${seen.set.length === 0 ? 'never' : JSON.stringify(seen.set.slice(0, 5))}`)
  return { back, to, want }
}

try {
  await sleep(1200)
  await w.attach()
  await w.ask({ subtype: 'ui_panes', surface: 'desktop' })
  console.log(await w.say('/cr'))
  await page.load()
  const size = await run('`${scroller.scrollHeight} px of page in ${scroller.clientHeight}, ${host.querySelectorAll("*").length} elements`')
  console.log('the panel:', size)
  await shot('wheel-top')

  await turn('plain')
  await turn('with no redraws', { before: () => run('window.REDRAWS = false'), during: () => undefined })
  await run('window.REDRAWS = true')
  page.lag = () => 60
  await turn('answers 60 ms late')
  page.lag = () => 250
  await turn('answers 250 ms late')
  page.lag = kind => (kind === 'ui_render' ? 40 : Math.random() * 400)
  await turn('answers late by chance, up to 400 ms')
  page.lag = () => 0
  await turn('figures change meanwhile', { during: async () => { for (let i = 0; i < 8; i++) { await w.say(`/cr queue item ${i}`); await sleep(50) } } })
  await press('tab-run')
  await sleep(400)
  await press('view:ops')
  await sleep(600)
  console.log('Operations:', await run('`${scroller.scrollHeight} px of page in ${scroller.clientHeight}`'))
  await shot('wheel-ops')
  await turn('Operations, plain')
  page.lag = () => 120
  await turn('Operations, answers 120 ms late')
  page.lag = () => 0
  await turn('Operations, small steps (a trackpad)', { ticks: 60, every: 16, by: 18 })
  if (events.length > 0) console.log('page errors:', events.slice(0, 3))
} finally {
  page.close()
  await w.close()
  process.exit(0)
}
