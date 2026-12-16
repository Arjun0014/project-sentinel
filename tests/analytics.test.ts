import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { STORE_ENTRIES } from '../hooks/constants'
import { incidentsOf } from '../hooks/features/incidents'
import { missWords } from '../hooks/ui/pane/cache'
import { blockRows, growthCells, growthScale, stretches, svgDays, svgGrowth } from '../hooks/ui/charts'
import { searchSettings, SETTINGS_INDEX } from '../hooks/ui/settingsIndex'
import { SECTIONS } from '../hooks/ui/nav'
import { bandProps } from './fixtures/band'
import { incidentList, projectRecord } from './fixtures/history'
import { go } from './fixtures/pane'
import { SESSION, world } from './fixtures/world'

// Context → Analytics, its charts, and an incident from the status bar to its evidence to "seen". The record drawn is
// synthetic (tests/fixtures/history.ts): no transcript is read, nothing is sent.

type Node = { type?: unknown; props?: Record<string, unknown>; children?: unknown[] }
const isNode = (n: unknown): n is Node => typeof n === 'object' && n !== null && !Array.isArray(n)
const textOf = (n: unknown): string => (typeof n === 'string' ? n : isNode(n) ? (n.type === 'Button' ? String(n.props?.label ?? '') : (n.children ?? []).map(textOf).join('')) : '')

const paneProps = (bodyColumns: number) => ({ title: 'Control Room', isFocused: true, bodyColumns, placement: 'dock' as const, scroll: { offset: 0, bodyRows: 80 }, view: {} })

async function boot($: Engine, w: ReturnType<typeof world>, options: { isRecorded?: boolean } = {}) {
  const now = Date.now()
  const { key, packed } = projectRecord(now, 'session-1')
  if (options.isRecorded !== false) {
    w.store[`${STORE_ENTRIES.historyPrefix}${key}`] = packed
    w.store[STORE_ENTRIES.incidents] = incidentList(now, key)
  }
  await $.session.start(SESSION)
  await w.clock.advance(400)
}

describe('charts', () => {
  test('block rows: the smallest value above nothing still shows, null leaves a gap, full reaches the top', () => {
    expect(blockRows([1, 0.5, 0.01, 0, null], 2)).toEqual(['█    ', '██▁  '])
  })

  test('each context gets room by its time, never less than a sliver, and the whole fills the width', () => {
    const line = (id: string, minutes: number) => ({ id, points: [[0, 10], [minutes, 20]] as [number, number][], isCurrent: false })
    const at = stretches([line('a', 600), line('b', 1), line('c', 300)], 100, 2)
    expect(at.map(s => s.line.id)).toEqual(['a', 'b', 'c'])
    expect(at[1]!.width).toBeGreaterThan(4)
    expect(Math.round((at[2]!.x + at[2]!.width) * 1000)).toBe(100_000)
    expect(at[0]!.width).toBeGreaterThan(at[2]!.width)
  })

  test('the handoff point is on the scale only when the context comes near it', () => {
    const line = (k: number) => [{ id: 'a', points: [[0, 10], [5, k]] as [number, number][], isCurrent: true }]
    expect(growthScale(line(400), 700).marker).toBe(700)
    expect(growthScale(line(60), 700).marker).toBeNull()
    expect(svgGrowth(line(400), { width: 300, height: 72, thresholdK: 700 })).toContain('stroke-dasharray')
    expect(svgGrowth(line(60), { width: 300, height: 72, thresholdK: 700 })).not.toContain('stroke-dasharray')
    expect(growthCells(line(400), 40, 700).values).toHaveLength(40)
  })

  test('a rebuild is told once: its cause as the title, then what happened and what to do, each a sentence', () => {
    const miss = { label: 'Model changed', detail: 'Model changed: a → b', certainty: 'proven' as const, advice: 'Switch later.', verdict: null }
    expect(missWords(miss)).toBe('Proven cause: a → b. Switch later.')
    const verdict = { level: 'confirmed', headline: 'Model changed: a → b', advice: null } as unknown as Parameters<typeof missWords>[0]['verdict']
    expect(missWords({ ...miss, verdict })).toBe('a → b. Switch later.')
    expect(missWords({ ...miss, label: 'Cause unknown', certainty: 'unknown', detail: 'Nothing here changed', advice: '' })).toBe('Nothing here changed.')
  })

  test('a day with nothing recorded draws no mark', () => {
    expect(svgDays([null, 0, 1], { width: 120, height: 56, color: '#338CED' }).match(/<path/g)).toHaveLength(1)
  })
})

describe('Analytics', () => {
  test('a run, a project and all time: the figures, the saw of contexts, the days, the causes; never a guess for what was not recorded', { timeoutMs: 30_000 }, async ($, on) => {
    const w = world(on, { tokens: 412_000, now: Date.now() })
    await boot($, w)
    for (const surface of ['terminal', 'desktop'] as const) {
      for (const columns of [66, 160]) {
        const where = `${surface} ${columns}`
        const ui = await $.ui.mount({ plugin: 'project-sentinel', surface, component: 'Pane', requestId: 'control-room', props: paneProps(columns) })
        await go(ui, w, 'context', 'analytics')
        await ui.press({ key: 'an-scope:project' })
        await w.clock.advance(300)
        let text = textOf(await ui.drawn())
        for (const expected of ['INCIDENTS', '844k-token cache rebuild', 'IN NUMBERS', 'From the cache', 'DAY BY DAY', 'Cost', 'Tokens written to the cache again', 'WHY THE CACHE WAS REBUILT', 'No cause found', 'Lapsed while idle', 'PROJECT SENTINEL ITSELF', 'CONTEXTS', 'Run 175, session 1', 'days before recording began']) expect(text, `${where}: ${expected}`).toContain(expected)
        expect(text, where).not.toMatch(/NaN|undefined|Infinity/)
        // Fewer days: the same record, a shorter window.
        await ui.press({ key: 'an-days:7' })
        await w.clock.advance(300)
        expect(textOf(await ui.drawn()), where).toContain('last 7 days')
        await ui.press({ key: 'an-days:30' })
        await w.clock.advance(300)
        await ui.press({ key: 'an-scope:all' })
        await w.clock.advance(300)
        text = textOf(await ui.drawn())
        expect(text, where).toContain('PROJECTS')
        expect(text, where).toContain('Export everything')
        await ui.press({ key: 'an-scope:context' })
        await w.clock.advance(300)
        text = textOf(await ui.drawn())
        expect(text, where).toContain('CONTEXT OVER TIME')
        if (surface === 'desktop') expect((await ui.find({ key: 'chart-growth' }))?.children?.length, where).toBe(2)
        await ui.press({ key: 'an-scope:run' })
        await w.clock.advance(300)
        await ui.unmount()
      }
    }
  })

  test('nothing recorded yet is said so, with no zero in sight', { timeoutMs: 20_000 }, async ($, on) => {
    const w = world(on)
    await boot($, w, { isRecorded: false })
    const ui = await $.ui.mount({ plugin: 'project-sentinel', surface: 'desktop', component: 'Pane', requestId: 'control-room', props: paneProps(66) })
    await go(ui, w, 'context', 'analytics')
    const text = textOf(await ui.drawn())
    expect(text).toContain('NOTHING RECORDED YET')
    expect(text).toContain('not available, and is never guessed')
    expect(text).not.toContain('IN NUMBERS')
    expect(text).toContain('None recorded for this run')
  })

  test('an incident of an earlier context: on the status bar and the Dashboard until it is seen, its evidence one press away', { timeoutMs: 30_000 }, async ($, on) => {
    const w = world(on, { tokens: 412_000, now: Date.now() })
    on('ui.render', { component: 'AbovePrompt' }, () => ({ type: 'engine' as const, ref: 0 }))
    await boot($, w)
    const band = await $.ui.mount({ plugin: 'project-sentinel', surface: 'terminal', component: 'AbovePrompt', props: bandProps(140) })
    expect((await band.find({ type: 'Button', key: 'chip-incident' }))?.props.label).toBe('844k-token cache rebuild')
    const ui = await $.ui.mount({ plugin: 'project-sentinel', surface: 'desktop', component: 'Pane', requestId: 'control-room', props: paneProps(90) })
    await go(ui, w, 'dashboard')
    expect(textOf(await ui.find({ key: 'callout-incident' }))).toContain('a new sign-in minutes before it is the likeliest cause')
    // The section it belongs to counts it.
    expect((await ui.find({ type: 'Button', key: 'tab-context' }))?.props.label).toBe('Context 1')
    await band.press({ key: 'chip-incident' })
    await w.clock.advance(400)
    const evidence = textOf(await ui.drawn())
    for (const expected of ['Suspected', 'Ruled out', 'Not observable from here', 'Around it', 'The cache had 52 minutes left', 'wrote 844k again: about $8.44']) expect(evidence, expected).toContain(expected)
    await ui.press({ key: 'incident-cache-c3-1-seen' })
    await w.clock.advance(400)
    expect(incidentsOf(w.store[STORE_ENTRIES.incidents]).map(i => i.status)).toEqual(['acknowledged', 'acknowledged'])
    await band.redraw()
    expect(await band.find({ key: 'chip-incident' })).toBeUndefined()
    await go(ui, w, 'dashboard')
    expect(await ui.find({ key: 'callout-incident' })).toBeUndefined()
    expect((await ui.find({ type: 'Button', key: 'tab-context' }))?.props.label).toBe('Context')
  })

  test('deleting asks first, keeps settings, and leaves nothing recorded', { timeoutMs: 20_000 }, async ($, on) => {
    const w = world(on, { tokens: 412_000, now: Date.now() })
    await boot($, w)
    const key = Object.keys(w.store).find(k => k.startsWith(STORE_ENTRIES.historyPrefix))!
    const ui = await $.ui.mount({ plugin: 'project-sentinel', surface: 'terminal', component: 'Pane', requestId: 'control-room', props: paneProps(66) })
    await go(ui, w, 'context', 'analytics')
    await ui.press({ key: 'an-forget' })
    await w.clock.advance(300)
    expect(w.store[key]).toBeDefined()
    await ui.press({ key: 'an-forget-no' })
    await w.clock.advance(300)
    expect(w.store[key]).toBeDefined()
    await ui.press({ key: 'an-forget' })
    await w.clock.advance(300)
    await ui.press({ key: 'an-forget-yes' })
    await w.clock.advance(600)
    expect(w.store[key]).toBeUndefined()
    expect(incidentsOf(w.store[STORE_ENTRIES.incidents])).toEqual([])
    expect(w.store['settings.v1']).toBeDefined()
  })
})

describe('the settings index', () => {
  test('every entry names a place that exists, and a search needs every word', () => {
    for (const e of SETTINGS_INDEX) expect(SECTIONS.find(s => s.id === e.tab)?.views.some(v => v.id === e.view), e.label).toBe(true)
    expect(searchSettings('keep warm').map(e => e.label)[0]).toBe('Keep warm')
    expect(searchSettings('keep zebra')).toEqual([])
    expect(searchSettings('  ')).toEqual([])
  })
})
