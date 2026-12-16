// The panel in a real Chromium, drawn by Claude Desktop's own pane: its code, its styles, from the app installed here, over a
// real Claude Code's answers. Nothing of the app is copied or changed, and the app itself is not touched: the files are read
// out of its package while this runs, and served to a browser of this lab's own.
//
//   const p = await openApp({ w, folder, width: 690, height: 800 })      w: wire.mjs's; the rest as chromium.mjs's page
//   openApp({ …, isBand: true })                                          the status bar's place above the prompt instead of the pane
//   p.log()         where the page stood at each frame and where its end was, how often the panel was drawn, and every move no wheel made, with who made it
//
// The names below are the minified ones of Claude Desktop 19.9903.1 (its exports, read from the bundle): another version has others.
// CLAUDE_APP names another package, CHROME the browser.

import { spawn } from 'node:child_process'
import { closeSync, openSync, readSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'

import { PANE, sleep } from './wire.mjs'

const PACKAGE = process.env.CLAUDE_APP ?? 'C:/Program Files/WindowsApps/Claude_19.9903.1.0_x64__pzs8sxrjxfjjc/app/resources/ion-dist.asar'
const CHUNK = { pane: 'c2719cf1b-CKJmFd9k.js', react: 'vendor-frame-WkS21xod.js', words: 'vendor-all-0-BTRmPJ_J.js' }
const PORT = 9456
const DEBUG = 9335
const SESSION = 'local_lab'

/** The files of the app's page, read where they lie. */
function files() {
  const fd = openSync(PACKAGE, 'r')
  const at = (from, size) => {
    const b = Buffer.alloc(size)
    readSync(fd, b, 0, size, from)
    return b
  }
  const head = at(0, 16)
  const tree = JSON.parse(at(16, head.readUInt32LE(12)).toString('utf8'))
  const base = 8 + head.readUInt32LE(4)
  return {
    read: path => {
      const f = path.split('/').filter(Boolean).reduce((n, k) => n?.files?.[k], tree)
      return f?.offset === undefined ? null : at(base + Number(f.offset), f.size)
    },
    close: () => closeSync(fd),
  }
}

const TYPES = { js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', svg: 'image/svg+xml', json: 'application/json' }

/** The page: the app's link to the engine, given to its own code; its pane in a frame of the asked size; a composer beside it. */
const page = ({ width, height, isLight, isBand, styles }) => `<!doctype html><html lang="en" data-theme="claude" data-mode="${isLight ? 'light' : 'dark'}" class="cds-root antialiased"><meta charset="utf-8">
${styles.map(s => `<link rel="stylesheet" href="${s}">`).join('')}
<body style="margin:0;background:var(--cds-surface-0)"><div style="display:flex">
${
  isBand
    ? `<div style="box-sizing:border-box;width:${width}px;height:${height}px;padding:0 24px 20px;display:flex;flex-direction:column;justify-content:flex-end;background:var(--cds-surface-1)"><div id="place" style="position:relative"></div>`
    : `<div id="place" class="dframe-pane" data-pane-root style="position:relative;width:${width}px;height:${height}px;background:var(--cds-surface-1);overflow:hidden"></div>`
}
<div data-chat-input-container style="${isBand ? 'margin-top:8px' : 'width:200px'}"><div id="composer" contenteditable="true" style="min-height:${isBand ? 72 : 40}px;border:1px solid ${isBand ? 'var(--cds-border-strong, rgba(128,128,128,.4));border-radius:14px' : 'gray'}"></div></div></div>${isBand ? '</div>' : ''}
<script>
const heard = { panes: [], scrolled: [], focused: [], event: [] }
const on = list => cb => { list.push(cb); return () => list.splice(list.indexOf(cb), 1) }
const ask = async request => (await window.wire(request)).response ?? null
const site = { surface: 'desktop' }
globalThis['claude.web'] = { LocalSessions: { onOnEvent: on(heard.event) } }
globalThis['claude.engineSurface'] = { EngineSurface: {
  uiRender: (id, r) => ask({ subtype: 'ui_render', ...site, ...r }),
  uiPress: (id, r) => ask({ subtype: 'ui_press', ...site, ...r }),
  uiInput: (id, r) => ask({ subtype: 'ui_input', ...site, ...r }),
  uiSelect: (id, r) => ask({ subtype: 'ui_select', ...site, ...r }),
  uiAttach: (id, r) => ask({ subtype: 'ui_attach', ...site, ...r }),
  uiDetach: async () => ({ detached: true, surfaces: [] }),
  uiPanes: () => ask({ subtype: 'ui_panes', ...site }),
  uiPaneShow: (id, r) => ask({ subtype: 'ui_pane_show', ...site, ...r }),
  uiPaneFocus: (id, r) => ask({ subtype: 'ui_pane_focus', ...site, ...r }),
  uiClose: (id, r) => ask({ subtype: 'ui_close', ...site, ...r }),
  uiScroll: (id, r) => (window.seen.reports.push([Math.round(performance.now()), r.offset, r.by]), ask({ subtype: 'ui_scroll', ...r })),
  uiFocus: (id, r) => (window.seen.focus.push([Math.round(performance.now()), r.is_held, r.element?.key ?? null, r.by]), ask({ subtype: 'ui_focus', ...r })),
  onUiPanesChanged: on(heard.panes), onUiScrolled: on(heard.scrolled), onUiFocused: on(heard.focused),
} }
window.pushed = p => {
  if (p.subtype === 'ui_panes') heard.panes.forEach(f => f('${SESSION}', p))
  if (p.subtype === 'ui_scroll') heard.scrolled.forEach(f => f('${SESSION}', p))
  if (p.subtype === 'ui_focus') heard.focused.forEach(f => f('${SESSION}', p))
  if (p.subtype === 'ui_invalidate') heard.event.forEach(f => f({ type: 'ui_invalidate', sessionId: '${SESSION}', ...(Array.isArray(p.instances) ? { instances: p.instances.map(i => ({ component: i.component, requestId: i.instance_id ?? i.requestId })) } : {}) }))
}
window.seen = { tops: [], moves: [], draws: 0, reports: [], focus: [] }
</script>
<script type="module">
const [M, R, W] = await Promise.all(['${CHUNK.pane}', '${CHUNK.react}', '${CHUNK.words}'].map(c => import('/assets/v1/' + c)))
const h = (type, props, child) => R.gl(type, child === undefined ? { ...props } : { ...props, children: child })
const words = { locale: 'en', defaultLocale: 'en', messages: {}, textComponent: 'span', formatMessage: (d, v) => String(d.defaultMessage ?? d.id).replace(/\\{(\\w+)\\}/g, (_, k) => v?.[k] ?? ''), formatNumber: String, formatDate: String, formatTime: String }
function Seat() {
  const body = window.bodyRef ??= { current: null }
  M.ps('${SESSION}')
  const roster = M.iq(s => s.rosters['${SESSION}'])
  const panes = roster?.panes ?? []
  const shown = panes.find(p => p.id === roster?.shownId) ?? panes[0]
  M.zg({ sessionId: '${SESSION}', seated: { show: () => {}, shown, roster, panes } }, body)
  return h('div', { ref: body, style: { height: '100%' } }, shown === undefined ? null : h(M.$O, { sessionId: '${SESSION}', pane: shown, placement: 'dock' }))
}
M.Iw.start()
const Band = () => (M.ps('${SESSION}'), h(M.NB, { sessionId: '${SESSION}', isWorking: true }))
R.yq(document.querySelector('#place')).render(h(W.ST, { value: words }, h(${isBand ? 'Band' : 'Seat'})))
window.M = M
// What the checks read: the scroller, what is drawn in it, and each move the code made.
const native = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')
const watch = new MutationObserver(list => { if (list.some(m => [...m.addedNodes].some(n => n.nodeType === 1))) window.seen.draws += 1 })
const seat = () => {
  const s = document.querySelector('[data-engine-site]')
  const root = s?.querySelector('[data-plugin-drawn]')?.shadowRoot ?? null
  if (s === null || root === null || root.querySelector('[data-engine-tree]') === null) return void requestAnimationFrame(seat)
  window.scroller = s
  window.host = root
  Object.defineProperty(s, 'scrollTop', { configurable: true, get() { return native.get.call(this) }, set(v) {
    window.seen.moves.push([Math.round(performance.now()), Math.round(native.get.call(this) * 10) / 10, Math.round(v * 10) / 10, (new Error().stack ?? '').split('\\n').slice(2, 6).map(l => /:(\\d+:\\d+)/.exec(l.replace(/^.*assets.v1./, ''))?.[1] ?? '').join(' ')])
    native.set.call(this, v)
  } })
  watch.observe(root, { childList: true, subtree: true })
  const sample = () => { window.seen.tops.push([Math.round(performance.now()), Math.round(native.get.call(s) * 10) / 10, s.scrollHeight - s.clientHeight]); requestAnimationFrame(sample) }
  sample()
  window.isReady = true
}
seat()
</script></body></html>`

export async function openApp({ w, folder, width = 690, height = 800, isLight = false, isBand = false, scale = 1 }) {
  const app = files()
  const styles = [...app.read('/index.html').toString('utf8').matchAll(/href="([^"]+\.css)"/g)].map(m => m[1])
  const server = createServer((q, r) => {
    const path = decodeURIComponent(q.url.split('?')[0])
    if (path === '/') return void r.writeHead(200, { 'content-type': 'text/html' }).end(page({ width, height, isLight, isBand, styles }))
    const body = path.startsWith('/assets/') ? app.read(path) : null
    if (body === null) return void r.writeHead(404).end()
    r.writeHead(200, { 'content-type': TYPES[path.split('.').pop()] ?? 'application/octet-stream' }).end(body)
  })
  await new Promise(done => server.listen(PORT, '127.0.0.1', done))
  const profile = join(folder, 'chrome-app')
  rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 150 })
  const chrome = spawn(process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profile}`, '--enable-smooth-scrolling', `--force-device-scale-factor=${scale}`, `--window-size=${width + 240},${height + 100}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' })
  let target
  for (let i = 0; i < 60 && target === undefined; i++) {
    await sleep(150)
    target = await fetch(`http://127.0.0.1:${DEBUG}/json`).then(r => r.json()).then(l => l.find(t => t.type === 'page'), () => undefined)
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
  const lab = { lag: () => 0 }
  let traced = null
  const run = expression => cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }).then(r => (r.exceptionDetails ? `threw ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}` : r.result?.value))
  socket.addEventListener('message', e => {
    const m = JSON.parse(e.data)
    if (m.id !== undefined) return void (waiting.get(m.id)?.(m), waiting.delete(m.id))
    if (m.method === 'Runtime.bindingCalled') {
      const { id, request } = JSON.parse(m.params.payload)
      void w.ask(request).then(async r => {
        const ms = lab.lag(request.subtype)
        if (ms > 0) await sleep(ms)
        return run(`window.answered(${id}, ${JSON.stringify(r)})`)
      })
    }
    if (m.method === 'Tracing.dataCollected') traced?.(m.params.value)
    if (m.method === 'Runtime.exceptionThrown') events.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') events.push(m.params.args.map(a => a.value ?? a.description).join(' '))
  })
  await cdp('Runtime.enable')
  await cdp('Page.enable')
  // As a window the person works in: without it the page never hears that the focus moved.
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await cdp('Runtime.addBinding', { name: 'bridge' })
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'let __n=0;const __w=new Map();window.wire=request=>new Promise(done=>{const id=++__n;__w.set(id,done);window.bridge(JSON.stringify({id,request}))});window.answered=(id,r)=>{__w.get(id)?.(r);__w.delete(id)}' })
  w.onPush(p => void run(`window.pushed?.(${JSON.stringify(p)})`))
  const mouse = (type, x, y, more = {}) => cdp('Input.dispatchMouseEvent', { type, x, y, ...more })
  /** Where a control is on the page, in pixels; null when it is not in the window. */
  const place = key => run(`(() => { const e = host.querySelector('[data-press-key="${key}"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
  return Object.assign(lab, {
    run,
    events,
    cdp,
    /** What the browser recorded, after `Tracing.start` and until `Tracing.end`. */
    onTrace: f => void (traced = f),
    load: async () => {
      await cdp('Page.navigate', { url: `http://127.0.0.1:${PORT}/` })
      for (let i = 0; i < 100 && (await run('window.isReady === true')) !== true; i++) await sleep(100)
      await sleep(700)
    },
    wheel: (deltaY, x = Math.round(width / 2), y = Math.round(height / 2)) => mouse('mouseWheel', x, y, { deltaX: 0, deltaY }),
    move: (x, y) => mouse('mouseMoved', x, y),
    /** A real click, so the browser moves the focus as it does for a person. */
    clickAt: async (x, y) => {
      await mouse('mouseMoved', x, y)
      await mouse('mousePressed', x, y, { button: 'left', clickCount: 1, buttons: 1 })
      await mouse('mouseReleased', x, y, { button: 'left', clickCount: 1 })
    },
    click: async key => {
      const at = await place(key)
      if (at !== null) await lab.clickAt(at.x, at.y)
      return at
    },
    press: key => run(`host.querySelector('[data-press-key="${key}"]')?.click() ?? 'none'`),
    place,
    log: async () => JSON.parse(await run('JSON.stringify({ ...seen, height: scroller.scrollHeight, view: scroller.clientHeight, held: (host.activeElement?.getAttribute("data-press-key")) ?? (document.activeElement === scroller ? "the pane" : document.activeElement?.id || document.activeElement?.tagName) })')),
    clear: () => run('for (const k of ["tops", "moves", "reports", "focus"]) seen[k].length = 0; seen.draws = 0; undefined'),
    /** A picture of the pane, or of its first `tall` pixels. */
    shot: async (name, tall = height) => writeFileSync(join(folder, `${name}.png`), Buffer.from((await cdp('Page.captureScreenshot', { clip: { x: 0, y: 0, width, height: tall, scale: 1 } })).data, 'base64')),
    close: () => {
      socket.close()
      chrome.kill()
      server.close()
      app.close()
    },
  })
}
