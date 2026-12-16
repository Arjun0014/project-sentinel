// Turns a real mouse wheel over the panel in a real Chromium, with a real Claude Code behind it, and looks at where the page goes.
//
//   node tools/desktop-wire/wheel.mjs [work folder] [plugin folder]
//
// page.js is the app's pane as far as scrolling goes. Reported for each way of scrolling: how far the page got, and every
// time it went back while the wheel went on. CHROME names the browser; COLUMNS, BODY the pane's size.

import { spawn } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { open, sleep } from './wire.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const folder = resolve(process.argv[2] ?? '.build/wire')
const plugin = resolve(process.argv[3] ?? 'plugins/project-sentinel')
const COLUMNS = Number(process.env.COLUMNS_ ?? 78)
const BODY = Number(process.env.BODY ?? 36)
const PORT = 9333

const html = join(folder, 'pane.html')
const w = await open({ folder, plugin })
writeFileSync(
  html,
  `<!doctype html><meta charset="utf-8"><style>
body{margin:0;background:#0b0b0b;color:rgba(255,255,255,.93);font:14px/20px ui-sans-serif,system-ui,"Segoe UI",sans-serif}
#pane{width:${COLUMNS}ch;padding:16px;background:#191919;box-sizing:content-box}
#scroller{max-height:${BODY * 20}px;overflow-x:hidden;overflow-y:auto;margin:0 -4px;padding:0 4px;outline:none;contain:paint;scrollbar-gutter:stable;isolation:isolate}
button{font:inherit;appearance:none;display:inline-flex;flex-shrink:0;align-items:center;justify-content:center;gap:6px;box-sizing:border-box;width:fit-content;max-width:100%;min-width:0;margin:0;border:0;padding:0;background:none;color:inherit;white-space:nowrap}
button.secondary,button.primary{height:28px;padding:4px 12px;border-radius:8px;background:rgba(255,255,255,.15)}button.plain{min-height:1lh;padding:0 6px}
button.card{display:flex;flex-shrink:1;align-items:stretch;width:auto;padding:0;text-align:start;white-space:normal}button.card>span{display:flex;flex:auto;flex-direction:column;min-width:0;overflow:hidden;white-space:pre-wrap}button.card>span>div:only-child{flex-grow:1}
[data-row]>span,[data-row]>button,[data-row]>form,[data-row]>img{align-self:center}
input,textarea{font:inherit;color:inherit;box-sizing:border-box;border:0;border-radius:8px;background:rgba(255,255,255,.05);height:28px;padding:0 12px;min-width:0}textarea{flex:1 1 auto;height:auto;padding:8px 12px;resize:none}
</style><div id="pane"><div id="scroller" tabindex="-1"><div><div id="host"></div></div></div></div><script>window.COLUMNS=${COLUMNS};window.BODY=${BODY}</script><script src="${pathToFileURL(join(HERE, 'page.js'))}"></script>`,
)

// ---------------------------------------------------------------------------
// Chromium over its own debugging protocol

const profile = join(folder, 'chrome')
rmSync(profile, { recursive: true, force: true })
const chrome = spawn(process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--enable-smooth-scrolling', '--force-device-scale-factor=1.25', '--window-size=900,900', '--no-first-run', 'about:blank'], { stdio: 'ignore' })
let target
for (let i = 0; i < 60 && target === undefined; i++) {
  await sleep(150)
  target = await fetch(`http://127.0.0.1:${PORT}/json`).then(r => r.json()).then(l => l.find(t => t.type === 'page'), () => undefined)
}
const socket = new WebSocket(target.webSocketDebuggerUrl)
await new Promise(done => socket.addEventListener('open', done))
let n = 0
const waiting = new Map()
const events = []
const cdp = (method, params = {}) => new Promise((done, fail) => {
  const id = ++n
  waiting.set(id, m => (m.error ? fail(new Error(`${method}: ${m.error.message}`)) : done(m.result)))
  socket.send(JSON.stringify({ id, method, params }))
})
socket.addEventListener('message', e => {
  const m = JSON.parse(e.data)
  if (m.id !== undefined) return void (waiting.get(m.id)?.(m), waiting.delete(m.id))
  if (m.method === 'Runtime.bindingCalled') {
    const { id, request } = JSON.parse(m.params.payload)
    void delayed(request).then(r => run(`window.answered(${id}, ${JSON.stringify(r)})`))
  }
  if (m.method === 'Runtime.exceptionThrown') events.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
})
/** How long an answer takes besides the engine's own time: a busy machine, a busy app. */
let lag = () => 0
const delayed = async request => {
  const r = await w.ask(request)
  const ms = lag(request.subtype)
  if (ms > 0) await sleep(ms)
  return r
}
const run = expression => cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }).then(r => r.result?.value)

await cdp('Runtime.enable')
await cdp('Page.enable')
await cdp('Runtime.addBinding', { name: 'bridge' })
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'let __n=0;const __w=new Map();window.wire=request=>new Promise(done=>{const id=++__n;__w.set(id,done);window.bridge(JSON.stringify({id,request}))});window.answered=(id,r)=>{__w.get(id)?.(r);__w.delete(id)}' })
w.onPush(p => void run(`window.pushed?.(${JSON.stringify(p)})`))

const wheel = (deltaY, x = 300, y = 400) => cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY })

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
  await cdp('Page.navigate', { url: pathToFileURL(html).href })
  await sleep(600)
  await run('window.redraw()')
  await sleep(500)
  const size = await run('`${scroller.scrollHeight} px of page in ${scroller.clientHeight}, ${host.querySelectorAll("*").length} elements`')
  console.log('the panel:', size)
  const shot = async name => writeFileSync(join(folder, `${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64'))
  await shot('wheel-top')

  const press = key => run(`host.querySelector('[data-press-key="${key}"]')?.click() ?? 'none'`)
  await turn('plain')
  await turn('with no redraws', { before: () => run('window.REDRAWS = false'), during: () => undefined })
  await run('window.REDRAWS = true')
  lag = () => 60
  await turn('answers 60 ms late')
  lag = () => 250
  await turn('answers 250 ms late')
  lag = kind => (kind === 'ui_render' ? 40 : Math.random() * 400)
  await turn('answers late by chance, up to 400 ms')
  lag = () => 0
  await turn('figures change meanwhile', { during: async () => { for (let i = 0; i < 8; i++) { await w.say(`/cr queue item ${i}`); await sleep(50) } } })
  await press('tab-run')
  await sleep(400)
  await press('view:ops')
  await sleep(600)
  console.log('Operations:', await run('`${scroller.scrollHeight} px of page in ${scroller.clientHeight}`'))
  await shot('wheel-ops')
  await turn('Operations, plain')
  lag = () => 120
  await turn('Operations, answers 120 ms late')
  lag = () => 0
  await turn('Operations, small steps (a trackpad)', { ticks: 60, every: 16, by: 18 })
  if (events.length > 0) console.log('page errors:', events.slice(0, 3))
} finally {
  socket.close()
  chrome.kill()
  await w.close()
  process.exit(0)
}
