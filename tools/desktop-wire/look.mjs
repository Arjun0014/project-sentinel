// One picture of the panel, drawn by Claude Desktop's own pane (app.mjs), with a run under way over the stand-in API.
//
//   node tools/desktop-wire/look.mjs <out.png> <width> <height> <section> [view] [--light] [--hover <key>] [--scroll <px>] [--calm]
//   node tools/desktop-wire/look.mjs <out.png> <width> <height> --band [--light] [--hover <key>] [--kit]      the status bar instead, above the prompt
//
// PLUGIN names another plugin folder than this checkout's.

import { copyFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { openApp } from './app.mjs'
import { open, sleep } from './wire.mjs'

const words = process.argv.slice(2)
const after = name => (words.includes(name) ? words[words.indexOf(name) + 1] : null)
const [out, width, height, section, view] = words
const folder = resolve('.build/wire')
const milestones = [
  { title: 'Understand the grammar', status: 'completed', evidence: 'read 4 files' },
  { title: 'Build the lexer', status: 'completed', evidence: '42 tests pass' },
  { title: 'Build the parser', status: 'in_progress', doing: 'Writing the expression rules' },
  { title: 'Cover it with tests', status: 'pending' },
]
const script = [
  {
    text: 'I will read the code first.',
    tools: [
      { name: 'mcp__project-sentinel__milestones', input: { objective: 'Build the parser and cover it with tests', milestones } },
      { name: 'mcp__project-sentinel__decision_request', input: { question: 'Postgres or SQLite for the index?', context: 'SQLite keeps it one file; Postgres is already running in staging.', options: ['Postgres', 'SQLite'], allowText: true } },
    ],
    usage: { cache_read_input_tokens: 412_000, cache_creation_input_tokens: 9_000 },
  },
  { waitMs: 60_000, text: 'done' },
]
const w = await open({ folder, plugin: resolve(process.env.PLUGIN ?? 'plugins/project-sentinel'), script })
const isBand = words.includes('--band')
const p = await openApp({ w, folder, width: Number(width), height: Number(height), isLight: words.includes('--light'), isBand })
try {
  await sleep(1200)
  await w.attach()
  await w.ask({ subtype: 'ui_panes', surface: 'desktop' })
  for (const line of ['queue --handoff Carry the findings into the README', 'queue --handoff Run the benchmark again', 'budget $30', 'watch in 2h the S-002 result', '']) await w.say(`/cr ${line}`.trim())
  if (words.includes('--kit')) await w.say('/cr companion on')
  await p.load()
  if (!words.includes('--calm')) {
    w.begin('Build the parser and cover it with tests.')
    await sleep(3500)
  }
  if (!isBand) await p.click(`tab-${section}`)
  await sleep(700)
  if (!isBand && view !== undefined && !view.startsWith('--')) await p.click(`view:${view}`)
  await sleep(900)
  if (after('--scroll') !== null) await p.run(`scroller.scrollTop = ${Number(after('--scroll'))}; undefined`)
  const at = after('--hover') === null ? null : await p.place(after('--hover'))
  await p.move(at?.x ?? 5, at?.y ?? 5)
  await sleep(500)
  await p.shot('look')
  copyFileSync(resolve(folder, 'look.png'), resolve(out))
  if (p.events.length > 0) console.log('page errors:', p.events.slice(0, 3))
} finally {
  p.close()
  await w.close()
  process.exit(0)
}
