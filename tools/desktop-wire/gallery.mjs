// Pictures of the panel's pages with the preview's made-up data (tools/desktop-preview), drawn by Claude Desktop's own pane
// (app.mjs): every page with something on it, whole, whatever its height. No Claude Code runs while the pictures are taken.
//
//   python tools/desktop-preview/preview.py                        draws the pages once (trees.json)
//   node tools/desktop-wire/gallery.mjs <out folder> <width> <name ...> [--light] [--hover <key>] [--max <px>] [--scale 2] [--band]
//
// `--band`: the status bar's drawings (`working`, `kit`, `size-expanded`, …) in their place above the prompt, instead of the panel's.
//
// <width> in pixels: the drawing made for the nearest width in columns is taken. <name>: `run-mission`, or `context` for every
// drawing whose name starts so. Each picture is <name>-<width>.png, its count of pictures and its height are told.

import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { openApp } from './app.mjs'
import { PANE, sleep } from './wire.mjs'

const words = process.argv.slice(2)
const after = name => (words.includes(name) ? words[words.indexOf(name) + 1] : null)
const plain = words.filter((x, i) => !x.startsWith('--') && !['--hover', '--max', '--trees', '--scale'].includes(words[i - 1]))
const [out, width, ...names] = plain
const isBand = words.includes('--band')
const all = JSON.parse(readFileSync(after('--trees') ?? 'tools/desktop-preview/out/trees.json', 'utf8'))
const trees = isBand ? all.filter(t => !t.name.startsWith('pane-') && t.surface === 'desktop').map(t => ({ ...t, name: `pane-${t.name}` })) : all.filter(t => t.name.startsWith('pane-'))
const wanted = [...new Set(trees.map(t => t.name.slice(5)))].filter(n => names.some(x => n === x || n.startsWith(`${x}-`)))
if (wanted.length === 0) throw new Error(`no drawing is named so; there are: ${[...new Set(trees.map(t => t.name.slice(5)))].join(' ')}`)

const folder = resolve('.build/wire')
mkdirSync(folder, { recursive: true })
mkdirSync(resolve(out), { recursive: true })
const listeners = []
let name = wanted[0]
const treeFor = columns => trees.filter(t => t.name === `pane-${name}`).sort((a, b) => Math.abs(a.columns - columns) - Math.abs(b.columns - columns))[0]
const panes = { panes: [{ id: PANE.instance_id, title: 'Control Room', plugin: 'project-sentinel', rows: 36, columns: 78 }], shown_id: PANE.instance_id, focused_id: null, focus_requested_id: null }
const w = {
  onPush: l => void listeners.push(l),
  ask: async request => {
    if (request.subtype === 'ui_panes') return { subtype: 'success', response: panes }
    if (request.subtype !== 'ui_render') return { subtype: 'success', response: {} }
    return { subtype: 'success', response: { tree: treeFor(request.props?.bodyColumns ?? 78).tree, props: request.props ?? {}, rewritten: false, hooked: true, drawn_by: ['project-sentinel'] } }
  },
}
const count = n => (n === null || typeof n !== 'object' ? 0 : (n.type === 'Svg' ? 1 : 0) + (n.children ?? []).reduce((s, c) => s + count(c), 0))
const max = Number(after('--max') ?? (isBand ? 460 : 4000))
const p = await openApp({ w, folder, width: Number(width), height: max, isLight: words.includes('--light'), isBand, scale: Number(after('--scale') ?? 1) })
try {
  await p.load()
  for (const n of wanted) {
    name = n
    for (const l of listeners) l({ subtype: 'ui_invalidate', instances: [isBand ? { component: 'AbovePrompt', instance_id: 'above-prompt' } : PANE] })
    await sleep(500)
    const tall = isBand ? max : Math.min(max, Math.ceil(await p.run(`(() => { const t = host.querySelector('[data-press-key="to-top"]'); return t ? t.getBoundingClientRect().bottom + 24 : 900 })()`)))
    const at = after('--hover') === null ? null : await p.place(after('--hover'))
    await p.move(at?.x ?? 2, at?.y ?? 2)
    await sleep(250)
    await p.shot('gallery', tall)
    copyFileSync(resolve(folder, 'gallery.png'), resolve(out, `${n}-${width}${words.includes('--light') ? '-light' : ''}.png`))
    console.log(`${n} at ${width}: ${tall} px tall, ${count(treeFor(Number(width) / 8.8).tree)} pictures, drawn for ${treeFor(Number(width) / 8.8).columns} columns`)
  }
  if (p.events.length > 0) console.log('page errors:', p.events.slice(0, 3))
} finally {
  p.close()
  process.exit(0)
}
