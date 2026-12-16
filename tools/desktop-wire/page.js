// The panel's place in Claude Desktop, in a plain page: what its renderer does with a drawing and with the wheel, written
// again from its bundle (Claude Desktop 19.9903.1), as far as scrolling goes. `window.wire(request)` is the engine's side.
//
// Three things matter here and are the app's: a redraw is asked for at each new row; a redraw replaces the panel's whole
// tree (its pictures are kept by their source); a report's answer that names another row moves the page there.

const ROW = 20
const GAP = { xs: 8, sm: 12, md: 16, lg: 28, xl: 40 }
const PAD = { xs: 6, sm: 8, md: 12, lg: 16, xl: 24 }
const TYPE = { caption: [12, 17], footnote: [13, 17], body: [14, 20], heading: [15, 20], title: [22, 28] }
const KEYS = { text: 'rgba(255,255,255,.93)', inactive: 'rgba(255,255,255,.57)', subtle: 'rgba(255,255,255,.57)', error: '#f49090', success: '#53c556', warning: '#e49c06', claude: '#ba5b3c', suggestion: '#6aabf1', ide: '#6aabf1', remember: '#6aabf1', permission: '#6aabf1', autoAccept: '#a89af0', planMode: '#53c556' }
const isNumber = v => typeof v === 'number' && Number.isFinite(v)
const colorOf = v => KEYS[v] ?? v
const down = (v, steps) => (typeof v === 'string' ? (steps[v] === undefined ? undefined : `${steps[v]}px`) : isNumber(v) ? `calc(${v} * .5lh)` : undefined)
const across = (v, steps) => (typeof v === 'string' ? (steps[v] === undefined ? undefined : `${steps[v]}px`) : isNumber(v) ? `${v}ch` : undefined)
const size = (v, unit) => (isNumber(v) ? `${v}${unit}` : typeof v === 'string' && v.endsWith('%') ? v : undefined)

function boxStyle(p, holdsAbsolute) {
  const s = ['display:flex', 'box-sizing:border-box', `flex-direction:${p.flexDirection ?? 'row'}`]
  const put = (name, value) => value !== undefined && s.push(`${name}:${value}`)
  if (p.position === 'absolute') {
    s.push('position:absolute')
    for (const [side, unit] of [['top', 'lh'], ['bottom', 'lh'], ['left', 'ch'], ['right', 'ch']]) put(side, isNumber(p[side]) ? `${p[side]}${unit}` : undefined)
  } else if (holdsAbsolute) s.push('position:relative')
  for (const [k, css] of [['flexGrow', 'flex-grow'], ['flexShrink', 'flex-shrink'], ['flexWrap', 'flex-wrap'], ['alignItems', 'align-items'], ['alignSelf', 'align-self'], ['justifyContent', 'justify-content']]) put(css, p[k])
  if (p.gap !== undefined) put('gap', `${down(p.gap, GAP)} ${across(p.gap, GAP)}`)
  put('column-gap', across(p.columnGap, GAP))
  put('row-gap', down(p.rowGap, GAP))
  for (const [k, css, unit] of [['width', 'width', 'ch'], ['height', 'height', 'lh'], ['minWidth', 'min-width', 'ch'], ['minHeight', 'min-height', 'lh']]) put(css, size(p[k], unit))
  if (p.borderStyle) s.push(`padding:${PAD.md}px ${PAD.lg}px`)
  for (const [name, steps] of [['margin', GAP], ['padding', PAD]]) {
    if (p[name] !== undefined) put(name, `${down(p[name], steps)} ${across(p[name], steps)}`)
    for (const [side, axis, of] of [['Top', 'Y', down], ['Bottom', 'Y', down], ['Left', 'X', across], ['Right', 'X', across]]) put(`${name}-${side.toLowerCase()}`, of(p[name + side] ?? p[name + axis], steps))
  }
  if (p.borderStyle) s.push(`border:1px solid ${p.borderColor === undefined ? 'rgba(255,255,255,.04)' : colorOf(p.borderColor)}`, 'border-radius:12px')
  if (p.backgroundColor !== undefined) put('background-color', colorOf(p.backgroundColor))
  put('overflow', p.overflow)
  if (p.display === 'none') s.push('display:none')
  return s.join(';')
}

function textStyle(p) {
  const s = []
  if (p.dimColor) s.push('color:rgba(255,255,255,.57)')
  else if (p.color) s.push(`color:${colorOf(p.color)}`)
  if (TYPE[p.size]) s.push(`font-size:${TYPE[p.size][0]}px;line-height:${TYPE[p.size][1]}px`)
  const weight = { regular: 400, medium: 500, semibold: 580, bold: 600 }[p.weight ?? (p.bold ? 'semibold' : '')]
  if (weight) s.push(`font-weight:${weight}`)
  if (p.wrap === undefined || p.wrap === 'wrap') {
    s.push('white-space:pre-wrap;overflow-wrap:anywhere')
    if (p.maxLines) s.push(`display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${p.maxLines};overflow:hidden`)
  } else s.push('display:inline-block;max-width:100%;white-space:pre;overflow:hidden;text-overflow:ellipsis;min-width:0')
  return s.join(';')
}

const INK = ' font-family="ui-sans-serif, system-ui, Segoe UI, sans-serif" color="rgba(255, 255, 255, 0.93)"'
const el = (tag, style, kids = []) => {
  const e = document.createElement(tag)
  if (style) e.setAttribute('style', style)
  e.append(...kids)
  return e
}

function build(n) {
  if (typeof n === 'string') return document.createTextNode(n)
  const p = n.props ?? {}
  const kids = () => (n.children ?? []).map(build).filter(Boolean)
  if (n.type === 'Box') {
    const e = el('div', boxStyle(p, (n.children ?? []).some(c => c?.type === 'Box' && c.props?.position === 'absolute')), kids())
    if (!String(p.flexDirection ?? 'row').startsWith('column') && p.alignItems === undefined) e.toggleAttribute('data-row', true)
    return e
  }
  if (n.type === 'Text') return el('span', textStyle(p), kids())
  if (n.type === 'Svg') {
    const e = document.createElement('img')
    const at = p.source.indexOf('>')
    e.setAttribute('alt', p.alt ?? '')
    e.setAttribute('style', `display:block;max-width:100%;border:0${p.width ? `;width:${p.width}px` : ''}${p.height ? `;height:${p.height}px` : ''}`)
    e.dataset.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(p.source.slice(0, at) + INK + p.source.slice(at))}`
    return e
  }
  if (n.type === 'Button') {
    const isCard = (n.children ?? []).some(c => typeof c === 'object' && ['Box', 'Svg'].includes(c.type))
    const e = el('button', '', isCard ? [el('span', '', kids())] : (n.children ?? []).length > 0 ? kids() : [p.label ?? ''])
    e.className = `${isCard ? 'card ' : ''}${p.plain ? 'plain' : p.variant === 'primary' ? 'primary' : 'secondary'}`
    e.dataset.pressKey = p.key ?? p.label
    e.dataset.handle = String(n.press?.handle)
    e.dataset.plugin = n.press?.plugin ?? ''
    e.setAttribute('aria-label', p.label ?? '')
    e.addEventListener('click', () => void press(e))
    return e
  }
  if (n.type === 'Input') {
    const f = el('form', 'display:inline-flex;gap:8px;min-width:0;max-width:100%;margin:0')
    const field = document.createElement(p.rows > 1 ? 'textarea' : 'input')
    if (p.rows > 1) field.rows = p.rows
    field.placeholder = p.placeholder ?? ''
    field.value = p.value ?? ''
    f.append(...(p.label ? [el('span', 'color:rgba(255,255,255,.57);white-space:nowrap', [p.label])] : []), field)
    if (p.submitLabel) f.append(Object.assign(el('button', '', [p.submitLabel]), { className: 'secondary', type: 'button' }))
    return f
  }
  if (n.type === 'Select') return el('button', '', [p.options?.find(o => o.value === p.value)?.label ?? ''])
  return el('div', 'display:contents', kids())
}

// ---------------------------------------------------------------------------
// The pane

const scroller = document.querySelector('#scroller')
const host = document.querySelector('#host')
let tree = null
const log = { tops: [], swaps: 0, set: [], slowest: 0 }
window.log = log

/** The app's swap: pictures kept by source, everything else made anew, the focus given back to the control of the same key. */
function swap(next) {
  const at = performance.now()
  const made = build(next)
  const old = tree === null ? [] : [...tree.querySelectorAll('img')]
  for (const img of made.querySelectorAll('img')) {
    const i = old.findIndex(o => o.dataset.src === img.dataset.src && o.getAttribute('style') === img.getAttribute('style'))
    if (i === -1) img.src = img.dataset.src
    else img.replaceWith(old.splice(i, 1)[0])
  }
  const focused = document.activeElement?.dataset?.pressKey
  if (tree === null) host.append(made)
  else tree.replaceWith(made)
  tree = made
  if (focused !== undefined) host.querySelector(`[data-press-key="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true })
  log.swaps += 1
  log.slowest = Math.max(log.slowest, performance.now() - at)
}

const state = { told: 0, count: 0, own: null, frame: 0, busy: false, waiting: null, redraw: null, pressed: false, held: null }
/** Where each control lies, in rows: the only places the app tells the engine, so the only ones `$.ui.scroll` finds by key. */
function keyed() {
  const base = scroller.getBoundingClientRect().top - scroller.scrollTop
  const out = []
  for (const e of host.querySelectorAll('[data-press-key]')) {
    const at = e.getBoundingClientRect()
    if (!e.dataset.plugin || !e.dataset.pressKey || (at.width === 0 && at.height === 0)) continue
    const top = Math.max(0, Math.floor((at.top - base) / ROW))
    out.push({ plugin: e.dataset.plugin, key: e.dataset.pressKey, top, bottom: Math.max(top + 1, Math.ceil((at.bottom - base) / ROW)) })
    if (out.length === 512) break
  }
  return out
}
const measure = () => ({ offset: Math.max(0, Math.round(scroller.scrollTop / ROW)), contentRows: Math.max(0, Math.ceil((scroller.scrollHeight - 1) / ROW)), bodyRows: window.BODY, keyed: keyed() })

function setTop(px) {
  const to = Math.min(Math.max(0, px), scroller.scrollHeight - scroller.clientHeight)
  state.own = to
  state.told = Math.round(to / ROW)
  log.set.push([Math.round(performance.now()), Math.round(scroller.scrollTop), Math.round(to)])
  scroller.scrollTop = to
}

async function draw(offset) {
  if (state.redraw !== null) return void (state.redraw.next = offset)
  state.redraw = { next: null }
  const m = measure()
  const r = await window.wire({ subtype: 'ui_render', surface: 'desktop', component: 'Pane', instance_id: 'control-room', props: { title: 'Control Room', isFocused: false, bodyColumns: window.COLUMNS, placement: 'dock', scroll: { offset, bodyRows: window.BODY }, view: {} }, viewport: { columns: 170, rows: 50, isFullscreen: true }, content_rows: m.contentRows, keyed: m.keyed })
  const next = state.redraw.next
  state.redraw = null
  if (r.response?.tree) {
    // While a pointer is down in the pane the app holds its redraws.
    if (state.pressed) state.held = r.response.tree
    else swap(r.response.tree)
  }
  // Laid out otherwise than it was asked for with: the app asks again, which is how the engine learns where things are now.
  const now = measure()
  const isMoved = now.contentRows !== m.contentRows || JSON.stringify(now.keyed) !== JSON.stringify(m.keyed)
  if (next !== null || isMoved) void draw(next ?? now.offset)
}
window.redraw = () => draw(measure().offset)

async function send(report) {
  state.busy = true
  const r = await window.wire({ subtype: 'ui_scroll', component: 'Pane', instance_id: 'control-room', offset: report.offset, by: report.by, body_rows: window.BODY, content_rows: report.contentRows, keyed: report.keyed })
  state.busy = false
  const next = state.waiting
  state.waiting = null
  if (next !== null) void send(next)
  const named = r.response?.offset
  if (report.n === state.count && named !== undefined && named !== report.offset) setTop(named * ROW)
}

function look() {
  state.frame = 0
  const m = measure()
  if (m.offset === state.told) return
  const report = { offset: m.offset, by: m.offset - state.told, contentRows: m.contentRows, keyed: m.keyed, n: ++state.count }
  state.told = m.offset
  if (state.busy) state.waiting = state.waiting === null ? report : { ...report, by: state.waiting.by + report.by }
  else void send(report)
  if (window.REDRAWS !== false) void draw(m.offset)
}

scroller.addEventListener('scroll', () => {
  const own = state.own
  state.own = null
  if (own !== null && Math.abs(scroller.scrollTop - own) < 1) return
  if (state.frame === 0) state.frame = requestAnimationFrame(look)
}, { passive: true })
scroller.addEventListener('pointerdown', () => (state.pressed = true), { capture: true })
addEventListener('pointerup', () => {
  state.pressed = false
  if (state.held !== null) swap(state.held), (state.held = null)
}, { capture: true })

async function press(button) {
  await window.wire({ subtype: 'ui_press', plugin: button.dataset.plugin, handle: Number(button.dataset.handle), key: button.dataset.pressKey, surface: 'desktop' })
}
/** What the engine sends by itself. */
window.pushed = p => {
  if (p.subtype === 'ui_scroll') setTop(p.offset * ROW)
  if (p.subtype === 'ui_invalidate') void draw(measure().offset)
}

const sample = () => {
  log.tops.push([Math.round(performance.now()), Math.round(scroller.scrollTop * 10) / 10])
  requestAnimationFrame(sample)
}
requestAnimationFrame(sample)
