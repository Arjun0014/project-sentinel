// The panel in a real Chromium, drawn by page.js from a real Claude Code's answers: what wheel.mjs and cards.mjs look at.
//
//   const p = await openPage({ w, folder })      w: wire.mjs's
//   await p.run('scroller.scrollTop')            an expression in the page
//   await p.wheel(100)                           one real turn of the wheel
//   p.lag = kind => 250                          how much later than the engine an answer comes, by the request's kind
//
// CHROME names the browser; COLUMNS_, BODY the pane's size.

import { spawn } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { sleep } from './wire.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const COLUMNS = Number(process.env.COLUMNS_ ?? 78)
const BODY = Number(process.env.BODY ?? 36)
const PORT = 9333

export async function openPage({ w, folder }) {
  const html = join(folder, 'pane.html')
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

  // Chromium over its own debugging protocol
  const profile = join(folder, 'chrome')
  rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 })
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
  const page = { lag: () => 0 }
  const delayed = async request => {
    const r = await w.ask(request)
    const ms = page.lag(request.subtype)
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
  return Object.assign(page, {
    run,
    wheel,
    events,
    /** Loads the panel as it stands and waits until it is laid out. */
    load: async () => {
      await cdp('Page.navigate', { url: pathToFileURL(html).href })
      await sleep(600)
      await run('window.redraw()')
      await sleep(500)
    },
    shot: async name => writeFileSync(join(folder, `${name}.png`), Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64')),
    press: key => run(`host.querySelector('[data-press-key="${key}"]')?.click() ?? 'none'`),
    close: () => {
      socket.close()
      chrome.kill()
    },
  })
}
