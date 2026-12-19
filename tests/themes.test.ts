import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import { Runtime } from '../hooks/app/runtime'
import * as Views from '../hooks/app/views'
import { bringForward } from '../hooks/core/migrations'
import { policySections, policyText } from '../hooks/core/policy'
import { applyProfile, listProfiles } from '../hooks/core/profiles'
import { defaultSettings, normalizeSettings, systemsOf } from '../hooks/core/settings'
import type { Settings } from '../hooks/core/settings'
import { groundOf } from '../hooks/ui/desk/elements'
import { DEFAULT_FINISH, FINISHES, type FinishId, PALETTES, finishOf, setFinish } from '../hooks/ui/desk/finish'
import * as figures from '../hooks/ui/desk/figures'
import { PICKER_FACE } from '../hooks/ui/desk/parts'
import * as draw from '../hooks/ui/desk/ink'
import { SECTIONS } from '../hooks/ui/nav'
import { worldWith } from './fixtures/extensions'
import { drawsGlass } from './fixtures/engine'
import { fakeHost, flush } from './fixtures/fake-host'
import { go } from './fixtures/pane'
import { SESSION } from './fixtures/world'

/**
 * Claude Desktop's finishes (2.1): one setting under Settings → Display, Obsidian Glass by default (2.1.1) and for anything else,
 * outside every profile, never in a request; and under each finish the same page: the same words, controls, places and sizes,
 * only other colors. Sentinel Glass is drawn exactly as before.
 */

const IDS = FINISHES.map(f => f.id)

type Node = { type?: unknown; props?: Record<string, unknown>; children?: unknown[] }
const isNode = (n: unknown): n is Node => typeof n === 'object' && n !== null && !Array.isArray(n)
function each(n: unknown, visit: (n: Node) => void): void {
  if (!isNode(n)) return
  visit(n)
  for (const c of n.children ?? []) each(c, visit)
}
const all = (tree: unknown, type: string): Node[] => {
  const out: Node[] = []
  each(tree, n => void (n.type === type && out.push(n)))
  return out
}
const keyOf = (n: Node): string => (typeof n.props?.key === 'string' ? n.props.key : '')
const controls = (tree: unknown): string[] => [...all(tree, 'Button'), ...all(tree, 'Input'), ...all(tree, 'Select')].map(keyOf)
const sources = (tree: unknown): string[] => all(tree, 'Svg').map(n => String(n.props?.source ?? ''))
/** The drawing under a native field (ink.ts controlGround): the one drawing of another finish worked out from the app's words. */
const isControlGround = (source: string): boolean => source.includes(`rx="${draw.CONTROL_RADIUS + draw.CONTROL_OUTSET}"`) && source.includes('from currentColor') && !source.includes('<defs>')
/** A picker under another finish (desk/parts.tsx finishPicker): a Button whose face is keyed after it. */
const isOwnPicker = (n: unknown): boolean => isNode(n) && n.type === 'Button' && (n.children ?? []).some(c => isNode(c) && keyOf(c) === `${keyOf(n)}${PICKER_FACE}`)
/** The pickers of a page, the app's own or the finish's, by key. */
const pickers = (tree: unknown): string[] => {
  const out: string[] = []
  each(tree, n => void ((n.type === 'Select' || isOwnPicker(n)) && out.push(keyOf(n))))
  return out
}
/** Picks a value: from the app's own picker (Sentinel Glass), or the finish's (pressed open, then the option). */
async function choose(ui: { find: (q: { key: string }) => Promise<unknown>; select: (q: { key: string; value: string }) => Promise<unknown>; press: (q: { key: string }) => Promise<unknown> }, key: string, value: string, w: { clock: { advance: (ms: number) => Promise<unknown> } }): Promise<void> {
  const found = (await ui.find({ key })) as Node | undefined
  if (found?.type === 'Select') await ui.select({ key, value })
  else {
    await ui.press({ key })
    await w.clock.advance(300)
    await ui.press({ key: `${key}:${value}` })
  }
  await w.clock.advance(300)
}
/** Each native control (a picker, a field), and whether it stands on a ground of its own: its Box's ground, its drawing beside it. */
function natives(tree: unknown): { key: string; isGrounded: boolean }[] {
  const out: { key: string; isGrounded: boolean }[] = []
  const walk = (n: unknown, up: Node[]): void => {
    if (!isNode(n)) return
    if (n.type === 'Select' || n.type === 'Input') {
      const ground = up.at(-2)
      out.push({ key: keyOf(n), isGrounded: ground !== undefined && isGround(ground) && keyOf(ground) === `${keyOf(n)}-ground` && sources(ground).some(isControlGround) })
    }
    for (const c of n.children ?? []) walk(c, [...up, n])
  }
  walk(tree, [])
  return out
}
/** The control a ground holds. */
function controlIn(ground: Node): Node | undefined {
  let found: Node | undefined
  each(ground, n => void ((n.type === 'Select' || n.type === 'Input') && found === undefined && (found = n)))
  return found
}

/** What a color is: a finish may change it, nothing else. */
const PAINT = new Set(['color', 'backgroundColor', 'borderColor', 'dimColor', 'source'])
/**
 * A drawing without its colors: every element, its key and every other prop (sizes, places, spacing, text sizes, what a hover
 * does to the layout), its words. Two finishes of one page must be the same here.
 */
/** The ground another finish sets a native control on (ui/desk/elements.ts groundOf): the one thing it adds, which moves nothing. */
const isGround = (n: unknown): n is Node => isNode(n) && n.type === 'Box' && keyOf(n).endsWith('-ground') && n.props?.backgroundColor === undefined
function skeleton(n: unknown): unknown {
  // The status bar's spacers before its cards (ui/desk/bar.tsx CardNumbers) come and go with any change of the drawing.
  if (Array.isArray(n)) return n.filter(c => !(isNode(c) && /^blank-\d+$/.test(keyOf(c)))).map(c => (isGround(c) ? skeleton(controlIn(c)) : skeleton(c)))
  // Figures that move with the clock between two drawings (a call running for 3 s) are data, not the finish.
  if (typeof n === 'string') return n.replace(/\d+/g, '#')
  if (!isNode(n)) return n
  // A picker is one control, the app's own under Sentinel Glass or the finish's own under another: the same key, in the same place.
  if (n.type === 'Select' || isOwnPicker(n)) return { type: 'Picker', key: keyOf(n) }
  const props: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(n.props ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (PAINT.has(k) || typeof v === 'function') continue
    // A hover label is as wide as its words (desk/tips.tsx), and its words hold figures that move with the clock: ignored as they are.
    if (k === 'width' && keyOf(n).startsWith('tip-')) continue
    if (k === 'hover' && isNode(v)) {
      props.hover = Object.fromEntries(Object.entries(v).filter(([h]) => !PAINT.has(h)))
      continue
    }
    props[k] = v
  }
  return { type: n.type, props, children: skeleton(n.children ?? []) }
}

/** A drawing as JSON, the engine's handles for its presses aside (a new one at each drawing). */
const same = (tree: unknown): string => JSON.stringify(tree).replace(/"handle":\d+/g, '"handle":0')

const props = (bodyColumns: number) => ({ title: 'Control Room', isFocused: true, bodyColumns, placement: 'dock' as const, scroll: { offset: 0, bodyRows: 36 }, view: {} })
const mount = <S extends 'desktop' | 'vscode' | 'terminal'>($: Engine, surface: S, columns: number) =>
  $.ui.mount({ plugin: 'project-sentinel', surface, component: 'Pane', requestId: 'control-room', props: props(columns), viewport: { columns, rows: 60 } })
const mountBar = ($: Engine, surface: 'desktop' | 'terminal', columns: number) =>
  $.ui.mount({ plugin: 'project-sentinel', surface, component: 'AbovePrompt', props: { hasSurvey: false, isWorking: true, maxRows: 12, bodyColumns: columns, scroll: { offset: 0, bodyRows: 12 }, view: {} } as never, viewport: { columns, rows: 60 } })
const cmd = (args: string) => ({ command: 'cr', args, origin: { kind: 'composer' as const }, presentation: { isFullscreen: true, columns: 120 } })

/** Every view of every section; a section of one view has no view to press. */
const PAGES = SECTIONS.flatMap(s => s.views.map(v => ({ tab: s.id, view: s.views.length > 1 ? v.id : undefined })))

function scene(on: On, patch: (s: Settings) => void = () => undefined, version = '2.1.345') {
  on('tool.call', { tool: 'Bash' }, ($, e) => (e.command === 'npm test' ? { isError: true as const, result: 'Exit code 1', text: 'Exit code 1\nFAIL a.test.ts' } : { result: { stdout: 'ok', stderr: '', interrupted: false } }))
  on('turn.start', ($, e) => ({ turnId: e.turnId }))
  on('turn.complete', ($, e) => ({ text: e.answer }))
  const s = defaultSettings()
  patch(s)
  return worldWith(on, { version, tokens: 240_000, now: 1_797_000_000_000, settings: s as never })
}

async function underway($: Engine, w: ReturnType<typeof scene>): Promise<void> {
  await $.session.start(SESSION)
  await w.clock.advance(300)
  await $.turn.start({ text: 'Build the parser and cover it with tests.', turnId: 't1' })
  await $.tool.call({ tool: 'mcp__project-sentinel__milestones', milestones: [{ title: 'Understand the code', status: 'completed', evidence: 'read' }, { title: 'Build the parser', status: 'in_progress', doing: 'Writing the lexer' }, { title: 'Cover it with tests', status: 'pending' }] } as never)
  await $.tool.call({ tool: 'Bash', command: 'npm test' })
  await $.command.run(cmd('budget $30'))
  await w.clock.advance(300)
}

describe('the setting', () => {
  test('Obsidian Glass by default, for a value it does not know, and where none was ever saved; the others kept as chosen, Sentinel Glass too', () => {
    expect(DEFAULT_FINISH).toBe('obsidian')
    expect(defaultSettings().ui.desktopTheme).toBe('obsidian')
    expect(normalizeSettings({}).ui.desktopTheme).toBe('obsidian')
    expect(normalizeSettings({ ui: { hud: 'band' } }).ui.desktopTheme).toBe('obsidian')
    expect(normalizeSettings({ ui: { desktopTheme: 'neon' } }).ui.desktopTheme).toBe('obsidian')
    expect(normalizeSettings({ ui: { desktopTheme: 7 } }).ui.desktopTheme).toBe('obsidian')
    for (const id of IDS) expect(normalizeSettings({ ui: { desktopTheme: id } }).ui.desktopTheme).toBe(id)
    expect(finishOf(undefined)).toBe('obsidian')
    expect(finishOf('darkFrost')).toBe('darkFrost')
    expect(finishOf('glass')).toBe('glass')
    // The default is offered first.
    expect(FINISHES.map(f => f.label)).toEqual(['Obsidian Glass', 'Sentinel Glass', 'Frosted Glass', 'Graphite', 'Dark Frosted Glass'])
  })

  test('an install that never chose moves to Obsidian Glass once: 2.1.0 stored Sentinel Glass as its default; a finish chosen stays; nothing is announced', () => {
    const at2_1_0 = (theme: string) => {
      const raw = { ...defaultSettings(), defaults: 4, ui: { ...defaultSettings().ui, desktopTheme: theme } }
      return bringForward(normalizeSettings(raw), raw)
    }
    const moved = at2_1_0('glass')
    expect(moved.settings.ui.desktopTheme).toBe('obsidian')
    expect(moved.settings.defaults).toBe(5)
    expect(moved.steps.find(s => s.id === 'obsidian-default')).toMatchObject({ hasChanged: true, announce: null })
    for (const id of ['frosted', 'graphite', 'darkFrost', 'obsidian'] as const) expect(at2_1_0(id).settings.ui.desktopTheme, id).toBe(id)
    // From now on a stored Sentinel Glass was chosen: it is kept, and nothing runs again.
    const chosen = normalizeSettings({ ...defaultSettings(), ui: { ...defaultSettings().ui, desktopTheme: 'glass' } })
    expect(bringForward(chosen, chosen)).toMatchObject({ steps: [], settings: { ui: { desktopTheme: 'glass' } } })
    // A store from before 2.1 holds no theme: it reads as the default already, and only the rest of its own steps run.
    const old = { profile: 'classic', defaults: 3, ui: { hud: 'band' } }
    expect(bringForward(normalizeSettings(old), old).settings.ui.desktopTheme).toBe('obsidian')
  })

  test('outside every profile: applying one keeps the finish, and a finish is no change to a profile', () => {
    const s = normalizeSettings({ ui: { desktopTheme: 'frosted' } })
    for (const p of listProfiles(s)) expect(applyProfile(s, p).ui.desktopTheme).toBe('frosted')
    expect(JSON.stringify(systemsOf(s))).not.toContain('desktopTheme')
    expect(systemsOf(s)).toEqual(systemsOf(normalizeSettings({ ui: { desktopTheme: 'glass' } })))
  })

  test('never in a request: the system prompt’s section is the same under every finish', () => {
    const texts = IDS.map(id => {
      const s = defaultSettings()
      s.ui.desktopTheme = id
      s.frontier.enabled = true
      return policyText(policySections(s, 640_000, { milestonesTool: 'mcp__project-sentinel__milestones' }))
    })
    expect(new Set(texts).size).toBe(1)
  })
})

describe('in the runtime', () => {
  test('a change is drawn at once, says nothing to Claude, touches no cache, and is there after a reload', async () => {
    const f = fakeHost()
    f.kept.store['settings.v1'] = defaultSettings()
    const rt = new Runtime()
    rt.bind(f.host)
    await rt.onSessionStart({ cwd: '/work', surface: 'desktop', isInteractive: true })
    await f.advance(200)
    const policy = rt.cache.deliveredPolicy()
    for (const id of IDS) {
      rt.update(s => void (s.ui.desktopTheme = id))
      expect(Views.hudOf(rt).finish).toBe(id)
      expect(Views.paneOf(rt).settings.ui.desktopTheme).toBe(id)
    }
    rt.update(s => void (s.ui.desktopTheme = 'darkFrost'))
    await flush()
    expect(rt.notesBox.count()).toBe(0)
    expect(rt.notesBox.kinds()).toEqual([])
    expect(rt.cache.state.pending).toEqual([])
    expect(rt.cache.deliveredPolicy()).toBe(policy)
    await f.advance(2000)
    const again = new Runtime()
    again.bind(f.host)
    await again.onSessionStart({ cwd: '/work', surface: 'desktop', isInteractive: true })
    expect(again.settings.ui.desktopTheme).toBe('darkFrost')
  })
})

describe('every page in every finish', () => {
  test('Settings → Display offers it on Claude Desktop only; choosing one draws the page again at once, and Sentinel Glass again is the page as it was', { timeoutMs: 40_000 }, async ($, on) => {
    if (!drawsGlass) return
    const w = scene(on, s => void (s.ui.desktopTheme = 'glass'))
    await underway($, w)
    const ui = await mount($, 'desktop', 120)
    await go(ui, w, 'settings', 'display')
    const before = same(await ui.drawn())
    expect(controls(await ui.drawn())).toContain('ui-theme')
    // Sentinel Glass: the app's own picker.
    expect(((await ui.find({ key: 'ui-theme' })) as Node | undefined)?.type).toBe('Select')
    await choose(ui, 'ui-theme', 'obsidian', w)
    const dark = await ui.drawn()
    // Every drawing in the finish's own colors, but the grounds of the app's own fields, which follow the app's words.
    expect(sources(dark).some(s => s.includes('from currentColor') && !isControlGround(s))).toBe(false)
    expect(sources(dark).some(isControlGround)).toBe(true)
    expect(all(dark, 'Text').every(t => typeof t.props?.color === 'string' && t.props.color !== '')).toBe(true)
    expect(JSON.stringify(dark)).toContain(PALETTES.obsidian.ink)
    // Another finish: no picker of the app's, which would keep the app's colors; the finish's own, its options under it once pressed.
    expect(all(dark, 'Select')).toEqual([])
    expect(isOwnPicker(await ui.find({ key: 'ui-theme' }))).toBe(true)
    expect(await ui.find({ key: 'ui-theme:frosted' })).toBeUndefined()
    await ui.press({ key: 'ui-theme' })
    await w.clock.advance(300)
    for (const f of FINISHES) expect((await ui.find({ key: `ui-theme:${f.id}` })) as Node | undefined, f.id).toMatchObject({ type: 'Button' })
    // Pressed again, it closes, nothing chosen.
    await ui.press({ key: 'ui-theme' })
    await w.clock.advance(300)
    expect(await ui.find({ key: 'ui-theme:frosted' })).toBeUndefined()
    await choose(ui, 'ui-theme', 'glass', w)
    expect(same(await ui.drawn())).toBe(before)
    await ui.unmount()
    for (const surface of ['terminal', 'vscode'] as const) {
      const other = await mount($, surface, 120)
      await go(other, w, 'settings', 'display')
      expect(controls(await other.drawn()), surface).not.toContain('ui-theme')
      await other.unmount()
    }
  })

  test('an older engine’s Desktop keeps the plain look, finish or not, and offers no Theme there', { timeoutMs: 40_000 }, async ($, on) => {
    if (!drawsGlass) return
    const w = scene(on, s => void (s.ui.desktopTheme = 'obsidian'), '2.1.336')
    await underway($, w)
    const ui = await mount($, 'desktop', 120)
    await go(ui, w, 'settings', 'display')
    const tree = await ui.drawn()
    expect(controls(tree)).not.toContain('ui-theme')
    const drawn = JSON.stringify(tree).toLowerCase()
    for (const c of [PALETTES.obsidian.ink, PALETTES.obsidian.accent, PALETTES.obsidian.surface, PALETTES.obsidian.tip.ground]) expect(drawn).not.toContain(c)
    await ui.unmount()
  })

  test('the same words, controls, places and sizes as Sentinel Glass: every page at two widths, the status bar at three', { timeoutMs: 240_000 }, async ($, on) => {
    if (!drawsGlass) return
    const w = scene(on)
    await underway($, w)
    const drawn: Record<FinishId, Record<string, string>> = { glass: {}, obsidian: {}, frosted: {}, graphite: {}, darkFrost: {} }
    // The icons a page shows, by name: a finish recolors them, never trades one for another.
    const icons: Record<FinishId, Record<string, string>> = { glass: {}, obsidian: {}, frosted: {}, graphite: {}, darkFrost: {} }
    const met: Record<FinishId, number> = { glass: 0, obsidian: 0, frosted: 0, graphite: 0, darkFrost: 0 }
    // How many times each icon is drawn: the navigation holds every section's, so being there is not enough.
    const iconsOf = (tree: unknown): string => {
      const all = sources(tree).join('')
      return Object.entries(draw.ICONS)
        .map(([name, d]) => `${name}×${all.split(d).length - 1}`)
        .filter(x => !x.endsWith('×0'))
        .sort()
        .join(',')
    }
    for (const id of IDS) {
      const control = await mount($, 'desktop', 120)
      await go(control, w, 'settings', 'display')
      await choose(control, 'ui-theme', id, w)
      await control.unmount()
      for (const columns of [78, 158]) {
        const pane = await mount($, 'desktop', columns)
        for (const p of PAGES) {
          await go(pane, w, p.tab, p.view)
          const tree = await pane.drawn()
          drawn[id][`${p.tab}/${p.view}@${columns}`] = JSON.stringify(skeleton(tree))
          icons[id][`${p.tab}/${p.view}@${columns}`] = iconsOf(tree)
          // A field is drawn by the app in its own theme: under another finish it stands on a ground of its own, worked out from the
          // app's words. A picker is the app's own under Sentinel Glass and the finish's own under the others, the same pickers.
          for (const c of natives(tree)) expect(c.isGrounded, `${id} ${p.tab}/${p.view} ${c.key}`).toBe(id !== 'glass')
          if (id !== 'glass') expect(all(tree, 'Select'), `${id} ${p.tab}/${p.view}: a picker of the app's`).toEqual([])
          met[id] += all(tree, 'Input').length + pickers(tree).length
          if (id !== 'glass') {
            // Every color is the finish's own: nothing worked out from the text's but those grounds, every text in a color it names.
            expect(sources(tree).filter(s => s.includes('currentColor') && !isControlGround(s)), `${id} ${p.tab}/${p.view}`).toEqual([])
            expect(all(tree, 'Text').filter(t => typeof t.props?.color !== 'string').length, `${id} ${p.tab}/${p.view}`).toBe(0)
          }
        }
        await pane.unmount()
      }
    }
    for (const id of IDS.filter(x => x !== 'glass')) {
      // Settings → Display names the finish chosen, in its Theme row: the one page that says which it is.
      for (const [page, skel] of Object.entries(drawn.glass)) if (!page.startsWith('settings/display')) expect(drawn[id][page], `${id} ${page}`).toBe(skel)
      for (const [page, names] of Object.entries(icons.glass)) expect(icons[id][page], `${id} ${page} icons`).toBe(names)
      expect(met[id], `${id} fields and pickers`).toBe(met.glass)
    }
    expect(met.glass).toBeGreaterThan(5)
  })

  test('the status bar: the same cells under every finish, drawn again the moment it changes; the terminal’s never changes', { timeoutMs: 40_000 }, async ($, on) => {
    if (!drawsGlass) return
    const w = scene(on)
    await underway($, w)
    const pane = await mount($, 'desktop', 120)
    const terminal = await mountBar($, 'terminal', 140)
    const terminalBefore = JSON.stringify(await terminal.drawn())
    const shapes: string[] = []
    for (const columns of [64, 96, 140]) {
      const bar = await mountBar($, 'desktop', columns)
      const per: string[] = []
      for (const id of IDS) {
        await go(pane, w, 'settings', 'display')
        await choose(pane, 'ui-theme', id, w)
        const tree = await bar.drawn()
        per.push(JSON.stringify(skeleton(tree)))
        const glass = sources(tree).some(s => s.includes('from currentColor') && !isControlGround(s))
        expect(glass, `${id} at ${columns}`).toBe(id === 'glass')
        // A reading's card is lifted by the app onto a ground of its own, in its theme: its words keep the app's colors.
        const cards = all(tree, 'Box').filter(b => b.props?.display === 'none' && b.props?.position === 'absolute')
        expect(cards.length, `${id} at ${columns}: cards`).toBeGreaterThan(0)
        for (const c of cards) for (const t of all(c, 'Text')) expect(t.props?.color, `${id} at ${columns}: a card's words`).toBeUndefined()
        expect(JSON.stringify(await terminal.drawn())).toBe(terminalBefore)
      }
      expect(new Set(per).size, `at ${columns}`).toBe(1)
      shapes.push(per[0]!)
      await bar.unmount()
    }
    await pane.unmount()
    await terminal.unmount()
    expect(shapes.length).toBe(3)
  })
})

describe('the palettes', () => {
  test('each finish draws its own drawings, and Sentinel Glass’s are the ones it always drew', () => {
    setFinish('glass')
    const glass = draw.cardGlass('violet')
    expect(glass).toContain('from currentColor')
    for (const id of IDS.filter(x => x !== 'glass')) {
      setFinish(id)
      const own = draw.cardGlass('violet')
      expect(own, id).not.toContain('currentColor')
      expect(draw.ground('violet'), id).not.toContain('currentColor')
      expect(draw.flat('mint', 1), id).toBe(PALETTES[id as Exclude<FinishId, 'glass'>].hues.mint)
    }
    setFinish('glass')
    expect(draw.cardGlass('violet')).toBe(glass)
    expect(draw.flat('mint', 1)).toBe('#3fcf9fff')
  })

  test('one light per finish: a card that leads a page is the finish’s own glass and light, a state in amber or red keeps a trace, a section its color never', () => {
    for (const id of IDS.filter(x => x !== 'glass')) {
      const p = PALETTES[id as Exclude<FinishId, 'glass'>]
      setFinish(id)
      for (const section of ['run', 'context', 'agents', 'runtime', 'security', 'extensions', 'settings'] as const) {
        const own = figures.leadGlass(section, 'accent', 0.5, 1)
        expect(own, `${id} ${section}`).not.toContain('currentColor')
        expect(own, `${id} ${section}`).toContain(p.accent)
        for (const hue of ['mint', 'amber', 'red', 'pink'] as const) if (p.hues[hue] !== p.accent) expect(own, `${id} ${section} ${hue}`).not.toContain(p.hues[hue])
      }
      expect(figures.leadGlass('context', 'amber', 0.5, 1), id).toContain(p.hues.amber)
      expect(figures.leadGlass('agents', 'red', 0.5, 1), id).toContain(p.hues.red)
      // A chart in its place (no sign): plain glass, no light behind it.
      if (p.lead.glow !== null) expect(figures.leadGlass('run', 'accent', 0.72, 0), id).not.toContain(p.lead.glow)
      // What is on or under way is the studies' blue, as their dots are.
      expect(p.hues.violet, id).toBe(p.hues.sky)
    }
    setFinish('glass')
    expect(figures.leadGlass('run', 'coral', 0.5, 1)).toContain('from currentColor')
  })

  test('a native control’s ground is placed as the app places the control, so nothing moves: centered in a row; in a column a field of several lines across it, one of one line as wide as itself and its button', () => {
    for (const kind of ['select', 'line', 'lines'] as const) {
      const row = groundOf(kind, 'k', true, undefined)
      expect(row.alignSelf, kind).toBe('center')
      expect(groundOf(kind, 'k', true, 'flex-start').alignSelf, kind).toBe('center')
      expect(groundOf(kind, 'k', false, 'center').alignSelf, kind).toBeUndefined()
      // No flat square of the app's surface: the drawing inside it is the ground, its hairline inside the place.
      expect(row.backgroundColor).toBeUndefined()
      expect(row.borderStyle, 'a border would make it larger').toBeUndefined()
      expect(row.key).toBe('k-ground')
    }
    expect(groundOf('select', 'k', false, undefined).alignSelf).toBe('flex-start')
    expect(groundOf('select', 'k', false, undefined).flexShrink).toBe(0)
    // A field of one line keeps its width, then its button: the ground stops there, never running on empty to the column's edge.
    expect(groundOf('line', 'k', false, undefined).alignSelf).toBe('flex-start')
    expect(groundOf('lines', 'k', false, undefined).alignSelf).toBeUndefined()
    expect(groundOf('line', 'k', true, undefined).minWidth).toBe(0)
  })

  test('the ground of the app’s own fields: nothing under the app theme the finish was made for; under the other, a well their words read on', () => {
    // The app's words are near white under its dark theme (l = 1) and near black under its light one (l = 0): the ground's
    // lightness, read at either end, keeps them at 4.5:1 and more where it is drawn at all.
    const at = (source: string, l: number): { light: number; alpha: number } => {
      const m = /fill="oklch\(from currentColor (?:calc\(([-.\d]+) \+ ([-.\d]+)\*l\)|([-.\d]+)) [-.\d]+ \d+\/(?:calc\(([-.\d]+) \+ ([-.\d]+)\*l\)|([-.\d]+))\)"/.exec(source)
      expect(m, source).not.toBeNull()
      const value = (a?: string, b?: string, c?: string) => (c !== undefined ? Number(c) : Number(a) + Number(b) * l)
      return { light: value(m![1], m![2], m![3]), alpha: value(m![4], m![5], m![6]) }
    }
    for (const id of IDS.filter(x => x !== 'glass')) {
      setFinish(id)
      const source = draw.controlGround()
      expect(isControlGround(source), id).toBe(true)
      expect(source, id).toContain(` ${PALETTES[id as Exclude<FinishId, 'glass'>].field.h}/`)
      const night = at(source, 1)
      const day = at(source, 0)
      expect(night.light, `${id} under the app's dark theme`).toBeLessThanOrEqual(0.35)
      expect(day.light, `${id} under the app's light theme`).toBeGreaterThanOrEqual(0.95)
      // Under the theme the finish was made for, nothing at all: no ground, no hairline, the field on the glass as under Sentinel
      // Glass. Under the other, a near solid well.
      const own = PALETTES[id as Exclude<FinishId, 'glass'>].isLight ? day : night
      const other = PALETTES[id as Exclude<FinishId, 'glass'>].isLight ? night : day
      expect(own.alpha, `${id}: its own theme`).toBe(0)
      expect(other.alpha, `${id}: the other theme's words need a near solid ground`).toBeGreaterThanOrEqual(0.9)
      const rim = /stroke="oklch\(from currentColor l c h\/(?:calc\(([-.\d]+) \+ ([-.\d]+)\*l\)|([-.\d]+))\)"/.exec(source)
      const rimAt = (l: number) => (rim![3] !== undefined ? Number(rim![3]) : Number(rim![1]) + Number(rim![2]) * l)
      expect(Math.abs(rimAt(PALETTES[id as Exclude<FinishId, 'glass'>].isLight ? 0 : 1)) < 1e-6, `${id}: no hairline under its own theme`).toBe(true)
      expect(rimAt(PALETTES[id as Exclude<FinishId, 'glass'>].isLight ? 1 : 0), `${id}: a hairline under the other`).toBeGreaterThan(0.1)
      // A little larger than the field, so its button stands inside the well, never on its edge.
      expect(source, id).toContain(`rx="${draw.CONTROL_RADIUS + draw.CONTROL_OUTSET}"`)
    }
    setFinish('glass')
    expect(draw.controlGround()).toBe('')
  })

  test('text keeps its contrast on the finish’s own glass: 4.5:1 and more for words, 3:1 for the secondary', () => {
    const lum = (hex: string): number => {
      const [r, g, b] = [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number]
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const ratio = (a: string, b: string): number => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)
    // The ground each is read against: its card over its page, as flat as a card's body ever is.
    const under: Record<string, string> = { obsidian: '#1b1c20', frosted: '#eef3fd', graphite: '#222326', darkFrost: '#0e1730' }
    for (const p of Object.values(PALETTES)) {
      expect(ratio(p.ink, under[p.id]!), `${p.id} ink`).toBeGreaterThanOrEqual(4.5)
      expect(ratio(p.sub, under[p.id]!), `${p.id} sub`).toBeGreaterThanOrEqual(4.5)
      for (const hue of ['mint', 'amber', 'red', 'sky'] as const) expect(ratio(p.hues[hue], under[p.id]!), `${p.id} ${hue}`).toBeGreaterThanOrEqual(3)
      expect(ratio(p.onPrimary, p.primary[1]), `${p.id} on the loud button`).toBeGreaterThanOrEqual(4.5)
    }
  })
})
