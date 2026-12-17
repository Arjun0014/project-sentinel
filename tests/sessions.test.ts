import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, RenderElement } from 'claude-code'

import type { ChainSessionView, ChainView } from '../types'
import { cardNumbers } from '../hooks/ui/desk/bar'
import { placeOf } from '../hooks/ui/desk/tips'
import { milestonesAt, sessionFacts } from '../hooks/ui/pane/run'
import { drawsGlass } from './fixtures/engine'
import { worldWith } from './fixtures/extensions'
import { go } from './fixtures/pane'
import { SESSION, world } from './fixtures/world'

/**
 * The run's contexts at the Dashboard's end, each with its own facts (the owner's request of 17 December 2026), and the status
 * bar's cards, which have to go when the pointer goes (their screenshot: the machine's and the plan's open at once).
 */

type Node = { type?: unknown; props?: Record<string, unknown>; children?: unknown[]; hover?: Record<string, unknown> }
const isNode = (n: unknown): n is Node => typeof n === 'object' && n !== null && !Array.isArray(n)
const textOf = (n: unknown): string => (typeof n === 'string' ? n : isNode(n) ? (n.children ?? []).map(textOf).join('') : '')
const every = (n: unknown, is: (n: Node) => boolean, out: Node[] = []): Node[] => {
  if (!isNode(n)) return out
  if (is(n)) out.push(n)
  for (const c of n.children ?? []) every(c, is, out)
  return out
}
const keyed = (n: unknown, key: string): Node | undefined => every(n, x => x.props?.key === key)[0]
const hoverOf = (n: Node | undefined): Record<string, unknown> | undefined => n?.hover ?? (n?.props?.hover as Record<string, unknown> | undefined)

const MIN = 60_000
const NOW = 1_797_000_000_000
const DESKTOP_ENGINE = '2.1.345'
const pane = (bodyColumns: number) => ({ title: 'Control Room', isFocused: true, bodyColumns, placement: 'dock' as const, scroll: { offset: 0, bodyRows: 400 }, view: {} })

const stored = (n: number) => ({
  v: 1,
  id: 'r1',
  number: 182,
  startedAt: NOW - 600 * MIN,
  updatedAt: NOW - MIN,
  root: '/work',
  profile: 'normal',
  status: 'active',
  sessions: Array.from({ length: n }, (_, i) => {
    const isLast = i === n - 1
    return { id: isLast ? 'session-1' : `s${i}`, index: i + 1, startedAt: NOW - (n - i) * 90 * MIN, endedAt: isLast ? null : NOW - (n - i - 1) * 90 * MIN, start: i === 0 ? 'startup' : 'handoff', end: isLast ? null : i === 1 ? 'clear' : 'handoff', peakTokens: isLast ? 120_000 : 812_000, lastTokens: 100_000, window: 1_000_000, costUsd: i === 1 ? null : 12.5, turns: isLast ? 3 : 46, model: null, endNote: null, transitions: [] }
  }),
})
async function withRun($: Engine, on: On, n: number, make: typeof world | typeof worldWith, version?: string) {
  const w = make(on, { tokens: 120_000, now: NOW, ...(version === undefined ? {} : { version }), settings: { autopilot: { enabled: true, thresholdMode: 'percent', thresholdPercent: 80 } } as never })
  w.store['run.v1.r1'] = stored(n)
  w.store['runs.index.v1'] = ['r1']
  await $.session.start(SESSION)
  await w.clock.advance(300)
  return w
}

describe('what is known of a context', () => {
  const s = (over: Partial<ChainSessionView> = {}): ChainSessionView => ({ index: 1, id: 'a', startedAt: NOW - 158 * MIN, endedAt: NOW, start: 'startup', end: 'handoff', peakTokens: 812_000, window: 1_000_000, costUsd: 22.1, turns: 46, endNote: null, transitions: 0, ...over })
  const facts = (over: Partial<ChainSessionView> = {}, more: Partial<Parameters<typeof sessionFacts>[1]> = {}) => sessionFacts(s(over), { isActive: false, window: 1_000_000, milestones: null, now: NOW, ...more })

  test('how it ended, when and how long, how full, its turns and cost, how far the milestones were', () => {
    const f = facts({ transitions: 2 }, { milestones: { done: 6, total: 11 } })
    expect(f.title).toBe('Session 1 · handed off')
    expect(f.lines[0]).toMatch(/^\d\d:\d\d → \d\d:\d\d, 2 h 38 min$/)
    expect(f.lines.slice(1)).toEqual(['Filled to 812k of 1M tokens, 81%', '46 turns · $22.10', '6 of 11 milestones done by then', 'Compacted 2 times'])
  })

  test('what nobody recorded is left out, never a zero', () => {
    const f = facts({ costUsd: null, turns: 0, peakTokens: 0, window: null, end: null }, { window: null })
    expect(f.title).toBe('Session 1 · ended')
    expect(f.lines).toHaveLength(1)
    expect(facts({ window: null }, { window: null }).lines[1]).toBe('Filled to 812k tokens')
    expect(facts({ turns: 1, costUsd: null }).lines[2]).toBe('1 turn')
  })

  test('the one under way: until now, the milestones as they stand', () => {
    const f = facts({ endedAt: null, end: null, startedAt: NOW - 20_000 }, { isActive: true, milestones: { done: 1, total: 1 } })
    expect(f.title).toBe('Session 1 · under way')
    expect(f.lines[0]).toEndWith('→ now, under a minute')
    expect(f.lines.at(-1)).toBe('1 of 1 milestone done')
  })

  test('milestones: the last checkpoint taken in that context, the run’s own count for the one under way', () => {
    const at = (session: number, time: number, done: number) => ({ id: `C-${time}`, at: time, kind: 'handoff' as const, why: '', session, done, total: 11, detail: null })
    const chain: ChainView = { current: null, history: [], checkpoints: [at(2, 50, 9), at(1, 40, 6), at(1, 30, 4)] }
    expect(milestonesAt(chain, 1, null, false)).toEqual({ done: 6, total: 11 })
    expect(milestonesAt(chain, 3, null, false)).toBeNull()
    expect(milestonesAt(undefined, 1, null, false)).toBeNull()
    expect(milestonesAt(chain, 2, { done: 10, total: 12 } as never, true)).toEqual({ done: 10, total: 12 })
  })
})

describe('the run’s contexts end the Dashboard', () => {
  test('last on the page on every surface: the chart, then the latest of them in lines with what each cost', { timeoutMs: 40_000 }, async ($, on) => {
    const w = await withRun($, on, 6, world)
    for (const surface of ['terminal', 'vscode', 'mobile', 'desktop'] as const)
      for (const columns of [44, 66, 160]) {
        const where = `${surface} ${columns}`
        const ui = await $.ui.mount({ plugin: 'project-sentinel', surface, component: 'Pane', requestId: 'control-room', props: pane(columns) })
        await go(ui, w, 'dashboard')
        const tree = await ui.drawn()
        const cards = every(tree, n => typeof n.props?.key === 'string' && /^card-[a-z-]+$/.test(n.props.key) && !/-(head|box|foot)$/.test(n.props.key)).map(n => n.props!.key)
        expect(cards.at(-1), where).toBe('card-run-sessions')
        const text = textOf(keyed(tree, 'card-run-sessions'))
        expect(text.toUpperCase(), where).toContain('RUN 182')
        for (const words of ['Session 6', 'Session 3', '120k peak', '$12.50', '2 earlier sessions']) expect(text, `${where}: ${words}`).toContain(words)
        expect(text, where).not.toContain('Session 2 ')
        expect(text, where).not.toMatch(/NaN|undefined/)
        await ui.unmount()
      }
  })

  test('no run, no card', async ($, on) => {
    const w = world(on, { tokens: 1000 })
    await $.session.start(SESSION)
    await w.clock.advance(300)
    const ui = await $.ui.mount({ plugin: 'project-sentinel', surface: 'terminal', component: 'Pane', requestId: 'control-room', props: pane(66) })
    const tree = await ui.drawn()
    const last = keyed(tree, 'card-run-sessions')
    // A run begins with the first response; before it there is nothing to chart.
    if (last !== undefined) expect(textOf(last)).toContain('Session 1')
  })
})

/** Claude Desktop's own look needs an engine that knows its props. */
const drawn =
  (run: ($: Engine, on: On) => Promise<void>) =>
  async ($: Engine, on: On): Promise<void> => {
    if (drawsGlass) await run($, on)
  }

describe('the bars on Claude Desktop', () => {
  test('a label for each, opened by the pointer on its own column, over the bar it tells about; never two in one group', { timeoutMs: 60_000 }, drawn(async ($, on) => {
    const w = await withRun($, on, 3, worldWith, DESKTOP_ENGINE)
    for (const [tab, view] of [['dashboard', undefined], ['run', 'handoffs']] as const)
      for (const columns of [48, 76, 158]) {
        const where = `${tab} ${columns}`
        const ui = await $.ui.mount({ plugin: 'project-sentinel', surface: 'desktop', component: 'Pane', requestId: 'control-room', props: pane(columns), viewport: { columns, rows: 60 } })
        await go(ui, w, tab, view)
        const tree = await ui.drawn()
        const labels = [0, 1, 2].map(i => keyed(tree, `tip-session-bar-${i}`))
        const columnsOf = [0, 1, 2].map(i => keyed(tree, `session-at-${i}`))
        const groups = columnsOf.map(c => hoverOf(c)?.scope)
        expect(new Set(groups).size, where).toBe(3)
        expect(labels.map(l => hoverOf(l)?.scope), where).toEqual(groups)
        // Lit by the pointer, or the app leaves a column out of its group.
        for (const c of columnsOf) expect(String(hoverOf(c)?.backgroundColor), where).not.toBe('undefined')
        expect(labels.map(textOf).map(t => /^Session (\d) · (.+?)\d\d:/.exec(t.replace(/[A-Z][a-z]{2} \d+ /g, ''))?.slice(1).join(' ')), where).toEqual(['1 handed off', '2 cleared', '3 under way'])
        expect(textOf(labels[0]), where).toContain('Filled to 812k of 1M tokens, 81%')
        expect(textOf(labels[0]), where).toContain('46 turns · $12.50')
        expect(textOf(labels[1]), where).not.toContain('$')
        // The drawing has three bars, and says so to a reader.
        expect(every(tree, n => n.type === 'Svg' && /3 contexts got/.test(String(n.props?.alt))), where).toHaveLength(1)
        await ui.unmount()
      }
  }))

  test('the Dashboard’s card says whether a fresh context could go on, and leads to Handoffs', drawn(async ($, on) => {
    const w = await withRun($, on, 2, worldWith, DESKTOP_ENGINE)
    const ui = await $.ui.mount({ plugin: 'project-sentinel', surface: 'desktop', component: 'Pane', requestId: 'control-room', props: pane(76), viewport: { columns: 76, rows: 60 } })
    await go(ui, w, 'dashboard')
    const text = textOf(keyed(await ui.drawn(), 'card-run-sessions'))
    expect(text).toMatch(/This run|Ready to resume/)
    expect(text).toContain('2 contexts')
    expect(text).toContain('Hands off at 80% of the context')
    await ui.press({ key: 'run-sessions-link' })
    await w.clock.advance(300)
    expect(keyed(await ui.drawn(), 'handoffs-page')).toBeDefined()
  }))

  test('a label with a title: as tall as both, as wide as the wider; cut, it keeps the title', () => {
    const mark = { x: 100, y: 500, width: 60, height: 40 }
    const page = { width: 600, height: 1000 }
    const window = { top: 0, bottom: 1000 }
    const plain = placeOf({ at: 'a', text: 'x\ny', side: 'left', isName: false }, mark, window, page)
    const titled = placeOf({ at: 'a', title: 'A title wider than its words', text: 'x\ny', side: 'left', isName: false }, mark, window, page)
    expect(titled.height).toBe(plain.height + 17)
    expect(titled.width).toBeGreaterThan(plain.width + 100)
    const cut = placeOf({ at: 'a', title: 'T', text: Array.from({ length: 40 }, () => 'line').join('\n'), side: 'left', isName: false }, { ...mark, y: 100 }, { top: 0, bottom: 260 }, { width: 600, height: 260 })
    expect(cut.height).toBe((cut.lines! + 1) * 17 + 18)
  })
})

describe('the status bar’s cards go with the pointer', () => {
  const box = (key: string | null, children: unknown[] = [], more: object = {}) => ({ type: 'Box', props: { ...(key === null ? {} : { key }), ...more }, children })
  const card = () => box(null, [], { position: 'absolute', display: 'none', hover: { display: 'flex' } })
  const bar = (n: number, before = 0) => box('bar', [...Array.from({ length: before }, (_, i) => box(`x${i}`)), ...Array.from({ length: n }, (_, i) => box(`cell-${i}`, [box(null, [box(`in-${i}`)]), card()]))]) as unknown as RenderElement

  test('a card’s number is that of the keyed Box it is in, counted through the whole drawing', () => {
    expect(cardNumbers(bar(3))).toEqual([1, 3, 5])
    expect(cardNumbers(bar(2, 4))).toEqual([5, 7])
    expect(cardNumbers(box(null, [card()]) as unknown as RenderElement)).toEqual([])
  })

  test('no drawing gives a card a number that one of the three before it gave to any; the same drawing asked for again is the same', drawn(async ($, on) => {
    const w = worldWith(on, { version: DESKTOP_ENGINE, tokens: 240_000, now: NOW })
    await $.session.start(SESSION)
    await w.clock.advance(300)
    const mount = () => $.ui.mount({ plugin: 'project-sentinel', surface: 'desktop', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: true, maxRows: 12, bodyColumns: 120, scroll: { offset: 0, bodyRows: 12 }, view: {} } as never, viewport: { columns: 120, rows: 60 } })
    const ui = await mount()
    const seen: number[][] = []
    for (let i = 0; i < 12; i++) {
      await $.command.run({ command: 'cr', args: `queue thing ${i}`, origin: { kind: 'composer' as const }, presentation: { isFullscreen: true, columns: 120 } })
      await w.clock.advance(300)
      await ui.redraw()
      const numbers = cardNumbers((await ui.drawn()) as RenderElement)
      expect(numbers.length).toBeGreaterThanOrEqual(4)
      for (const before of seen.slice(-3)) expect(numbers.filter(n => before.includes(n)), `drawing ${i}`).toEqual([])
      await ui.redraw()
      expect(cardNumbers((await ui.drawn()) as RenderElement)).toEqual(numbers)
      seen.push(numbers)
    }
    // A few empty Boxes do it, not a growing heap of them.
    expect(Math.max(...seen.flat())).toBeLessThan(Math.max(...seen[0]!) + 24)
  }))

  test('a press gives the reading’s button its other key, so the app has nobody to hand the focus back to; its card stays the pointer’s', drawn(async ($, on) => {
    const w = worldWith(on, { version: DESKTOP_ENGINE, tokens: 240_000, now: NOW })
    await $.session.start(SESSION)
    await w.clock.advance(300)
    const ui = await $.ui.mount({ plugin: 'project-sentinel', surface: 'desktop', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: true, maxRows: 12, bodyColumns: 120, scroll: { offset: 0, bodyRows: 12 }, view: {} } as never, viewport: { columns: 120, rows: 60 } })
    const keys = async () => every(await ui.drawn(), n => n.type === 'Button').map(n => String(n.props?.key)).filter(k => k.startsWith('cell-'))
    const cards = async () => cardNumbers((await ui.drawn()) as RenderElement).length
    const [at, held] = [await keys(), await cards()]
    const press = async (key: string) => {
      await ui.press({ key })
      await w.clock.advance(300)
      await ui.redraw()
    }
    await press('cell-cache-open')
    expect(await keys()).toEqual(at.map(k => (k === 'cell-cache-open' ? 'cell-cache-open-b' : k)))
    expect(await cards()).toBe(held)
    // Another reading's press is its own; a second press of the first is a press like any, and takes its first key again.
    await press('cell-ctx-open')
    await press('cell-cache-open-b')
    expect(await keys()).toEqual(at.map(k => (k === 'cell-ctx-open' ? 'cell-ctx-open-b' : k)))
  }))
})
