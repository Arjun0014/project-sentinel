// Scrolls the panel as Claude Desktop does, and counts each time the engine's answer would pull the page back.
//
//   node tools/desktop-wire/scroll.mjs [work folder] [plugin folder]
//
// The scroller is the app's own logic, modelled: a report for each new row, one at a time, those that wait folded into one;
// an answer that names another row than the one sent moves the page there, unless a newer report was made meanwhile; a
// redraw asked for at each row. What a person sees as "the wheel pulls back" is counted as `pulled`.

import { join, resolve } from 'node:path'

import { PANE, open, sleep } from './wire.mjs'

const folder = resolve(process.argv[2] ?? '.build/wire')
const plugin = resolve(process.argv[3] ?? 'plugins/project-sentinel')
const BODY = 40
const CONTENT = 160
const w = await open({ folder, plugin })

/** The app's scroller over a page of CONTENT rows. `top` is where the page stands, in rows with their parts. */
function scroller(label) {
  const s = { top: 0, told: 0, count: 0, busy: false, waiting: null, pulled: [], answers: 0, slowest: 0, renders: 0, renderMs: 0, lost: 0 }
  const clampTop = v => Math.min(CONTENT - BODY, Math.max(0, v))
  let redraw = null
  const ask = offset => {
    // One redraw under way, the latest place waiting: as the app paces them.
    if (redraw !== null) return void (redraw.next = offset)
    redraw = { next: null }
    const at = performance.now()
    void w.render(78, offset, BODY, { content_rows: CONTENT }).then(() => {
      s.renders += 1
      s.renderMs += performance.now() - at
      const next = redraw.next
      redraw = null
      if (next !== null) ask(next)
    })
  }
  const send = async report => {
    s.busy = true
    const at = performance.now()
    const r = await w.ask({ subtype: 'ui_scroll', ...PANE, offset: report.offset, by: report.by, body_rows: BODY, content_rows: CONTENT, keyed: [] })
    s.slowest = Math.max(s.slowest, performance.now() - at)
    s.busy = false
    const next = s.waiting
    s.waiting = null
    if (next !== null) void send(next)
    if (r.subtype !== 'success') return void (s.lost += 1)
    s.answers += 1
    const named = r.response?.offset
    if (report.n === s.count && named !== undefined && named !== report.offset) {
      s.pulled.push({ sent: report.offset, by: report.by, named, at: Math.round(performance.now()) })
      s.top = named
      s.told = named
      ask(named)
    }
  }
  return {
    state: s,
    /** The wheel moved the page by so many rows (parts of one too). */
    wheel(rows) {
      s.top = clampTop(s.top + rows)
      const offset = Math.round(s.top)
      if (offset === s.told) return
      const report = { offset, by: offset - s.told, n: ++s.count }
      s.told = offset
      if (s.busy) s.waiting = s.waiting === null ? report : { ...report, by: s.waiting.by + report.by }
      else void send(report)
      ask(offset)
    },
    /** The engine moved it: a plugin's scroll. */
    moved(offset) {
      s.top = offset
      s.told = offset
      s.waiting = null
      ask(offset)
    },
    say: extra => console.log(`${label}: ${s.pulled.length === 0 ? 'never pulled' : `PULLED ${s.pulled.length} times ${JSON.stringify(s.pulled.slice(0, 4))}`} · ${s.answers} answers, slowest ${Math.round(s.slowest)} ms · ${s.renders} redraws of ${s.renders === 0 ? 0 : Math.round(s.renderMs / s.renders)} ms · ${s.lost} lost${extra ?? ''}`),
  }
}

/** A flick of the wheel: fast, then slower, at 60 frames a second, down and then up. */
async function flick(v, frames = 70) {
  for (const way of [1, -1]) for (let i = 0; i < frames; i++) {
    v.wheel(way * 3.2 * Math.exp(-i / 22))
    await sleep(16)
  }
  await sleep(500)
}

try {
  await sleep(1500)
  const attached = await w.attach()
  console.log('attach:', JSON.stringify(attached).slice(0, 200))
  await w.ask({ subtype: 'ui_panes', surface: 'desktop' })
  console.log('open:', await w.say('/cr'))
  const panes = await w.ask({ subtype: 'ui_panes' })
  console.log('panes:', JSON.stringify(panes).slice(0, 300))
  const first = await w.render(78, 0, BODY, { content_rows: CONTENT })
  console.log('render:', JSON.stringify(first).length, 'characters', first.subtype, JSON.stringify(first).slice(0, 160))
  let live = null
  w.onPush(p => {
    if (p.subtype === 'ui_scroll') live?.moved(p.offset)
  })

  const run = async (label, around) => {
    const v = scroller(label)
    live = v
    const before = w.pushes.length
    await Promise.all([flick(v), around?.(v)])
    const kinds = {}
    for (const p of w.pushes.slice(before)) kinds[p.subtype] = (kinds[p.subtype] ?? 0) + 1
    v.say(` · pushed ${JSON.stringify(kinds)}`)
    // Back to the top for the next one.
    await w.ask({ subtype: 'ui_scroll', ...PANE, offset: 0, by: -CONTENT, body_rows: BODY, content_rows: CONTENT, keyed: [] })
  }
  await run('idle')
  await run('idle, again')
  await run('while the panel’s figures change', async () => {
    for (let i = 0; i < 12; i++) {
      await w.say(`/cr queue item ${i}`)
      await sleep(60)
    }
  })
  console.log(`debug log: ${join(folder, 'debug.txt')}`)
} finally {
  await w.close()
  process.exit(0)
}
