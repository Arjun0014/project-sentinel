import { describe, expect, test } from 'claude-code/testing'

import { type ContextEntry, type Delta, type GrowthPoint, GROWTH_POINTS, addStats, applyDelta, dailySeries, dayOf, emptyStats, hitRatio, packProject, projectKey, trim, unpackProject, withGrowth } from '../hooks/features/history'
import { type Incident, INCIDENTS_KEPT, acknowledge, incidentId, incidentsOf, openOf, rebuildStatus, trailAround, trimIncidents, upsert, withTrail } from '../hooks/features/incidents'
import { judgeRebuild } from '../hooks/features/rebuild'

// Analytics & History, as data: synthetic counts only.

const NOW = new Date(2026, 11, 16, 13, 0, 0).getTime()
const DAY = 86_400_000

const stats = (over: Partial<ReturnType<typeof emptyStats>['c']>, causes: Record<string, { n: number; tokens: number }> = {}) => {
  const s = emptyStats()
  return { ...s, c: { ...s.c, ...over }, causes }
}

const entry = (id: string, over: Partial<ContextEntry> = {}): Omit<ContextEntry, 'stats'> => {
  const { stats: _s, ...rest } = { id, runId: 'run-1', run: 1, index: 1, startedAt: NOW, endedAt: null, start: 'startup', end: null, model: 'claude-opus-5-5', window: 1_000_000, baseline: 50_000, peak: 50_000, last: 50_000, growth: [[0, 50]] as GrowthPoint[], stats: emptyStats(), ...over }
  void _s
  return rest
}

let batches = 0
const delta = (at: number, s: ReturnType<typeof emptyStats>, ctx = entry('S1')): Delta => ({ id: `b${++batches}`, key: 'p1', label: 'game', at, days: { [dayOf(at)]: s }, contexts: [{ ...ctx, add: s }] })

describe('history', () => {
  test('batches add up whatever order they arrive in, in the total, the day and the context alike; a store round trip loses nothing', () => {
    const a = delta(NOW, stats({ requests: 3, read: 900_000, written: 4000, usd: 0.5, maxCpu: 40 }))
    const b = delta(NOW + 1000, stats({ requests: 2, read: 0, written: 844_503, rebuilds: 1, rebuiltTokens: 843_649, maxCpu: 70 }, { unexplained: { n: 1, tokens: 843_649 } }))
    const one = applyDelta(applyDelta(null, a), b)
    const two = applyDelta(applyDelta(null, b), a)
    for (const p of [one, two]) {
      expect(p.total.c).toMatchObject({ requests: 5, written: 848_503, rebuilds: 1, rebuiltTokens: 843_649, maxCpu: 70 })
      expect(p.days[dayOf(NOW)]?.c).toEqual(p.total.c)
      expect(p.contexts).toHaveLength(1)
      expect(p.contexts[0]?.stats.c).toEqual(p.total.c)
      expect(p.since).toBe(NOW)
    }
    const back = unpackProject(JSON.parse(JSON.stringify(packProject(one))))
    expect(back?.total).toEqual(one.total)
    expect(back?.contexts).toEqual(one.contexts)
    expect(hitRatio(one.total.c)).toBe(900_000 / 1_748_503)
    // Something else in the store is no record, and is never read as an empty one.
    expect(unpackProject({ v: 2, key: 'p1' })).toBeNull()
    expect(unpackProject('x')).toBeNull()
  })

  test('retention drops old days and contexts, and the total still counts them', () => {
    const old = delta(NOW - 100 * DAY, stats({ requests: 10 }), entry('OLD', { startedAt: NOW - 100 * DAY, endedAt: NOW - 100 * DAY }))
    const p = trim(applyDelta(applyDelta(null, old), delta(NOW, stats({ requests: 1 }))), { now: NOW, keepDays: 90 })
    expect(Object.keys(p.days)).toEqual([dayOf(NOW)])
    expect(p.contexts.map(c => c.id)).toEqual(['S1'])
    expect(p.total.c.requests).toBe(11)
    // Days before the record began are unavailable, not zero; quiet days after it are zero.
    const series = dailySeries(p.days, { now: NOW, days: 4, since: NOW - 2 * DAY, pick: c => c.requests })
    expect(series.map(s => s.value)).toEqual([null, 0, 0, 1])
  })

  test('a context’s growth stays bounded and keeps its first, last and largest reading; a runtime that loads mid-context goes on from it', () => {
    let g: GrowthPoint[] = []
    for (let i = 0; i < 200; i++) g = withGrowth(g, [i, i === 77 ? 900 : 100 + i])
    expect(g.length <= GROWTH_POINTS).toBe(true)
    expect(g[0]).toEqual([0, 100])
    expect(g.at(-1)).toEqual([199, 299])
    expect(g).toContainEqual([77, 900])
    const first = applyDelta(null, delta(NOW, stats({ requests: 1 }), entry('S1', { growth: [[0, 50], [5, 120]], peak: 120_000 })))
    const after = applyDelta(first, delta(NOW + 1000, stats({ requests: 1 }), entry('S1', { startedAt: NOW + 900, baseline: 130_000, growth: [[6, 130]], peak: 130_000 })))
    expect(after.contexts[0]).toMatchObject({ startedAt: NOW, baseline: 50_000, peak: 130_000, growth: [[0, 50], [5, 120], [6, 130]] })
  })

  test('a busy tally folds its smallest names into "other" without losing a count; two spellings of a Windows root are one project', () => {
    let s = emptyStats()
    for (let i = 0; i < 100; i++) s = addStats(s, { ...emptyStats(), extensions: { [`mcp:s${i}`]: { n: i + 1, tokens: 0 } } })
    expect(Object.keys(s.extensions).length <= 40).toBe(true)
    expect(Object.values(s.extensions).reduce((n, v) => n + v.n, 0)).toBe(5050)
    expect(projectKey('C:\\Game Dev\\button')).toBe(projectKey('c:/game dev/Button/'))
    expect(projectKey('/home/a')).not.toBe(projectKey('/home/A'))
  })
})

describe('incidents', () => {
  const verdict = judgeRebuild({ at: NOW, gapMs: 14_000, ttlMs: 3_600_000, own: { cause: 'unexplained', certainty: 'unknown', detail: 'x' }, native: null, read: 0, prefix: 843_649, pair: null, toolsLoaded: null, pairMissing: 'it was not read', signInAt: null, isRefresh: false })
  const incident = (at: number, over: Partial<Incident> = {}): Incident => ({
    id: incidentId('cache', 'S1', at),
    kind: 'cache',
    at,
    severity: 'warn',
    title: '844k-token cache rebuild',
    status: 'open',
    ackAt: null,
    where: { project: 'p1', projectLabel: 'game', runId: 'run-1', run: 171, session: 13, sessionId: 'S1' },
    verdict,
    timeline: [],
    cache: { model: 'claude-opus-5-5', effort: 'xhigh', ttl: '1h', gapMs: 14_000, prefix: 843_649, read: 0, written: 844_503, rebuilt: 843_649, usd: null, cause: 'unexplained' },
    detail: null,
    ...over,
  })

  test('the same moment reported twice is one incident; one the person saw to stays seen to; an open one outlives its retention', () => {
    let list = upsert(upsert([], incident(NOW)), incident(NOW))
    expect(list).toHaveLength(1)
    list = acknowledge(list, incidentId('cache', 'S1', NOW), NOW + 1)
    list = upsert(list, incident(NOW, { timeline: [{ at: NOW, text: 'more' }] }))
    expect(list[0]).toMatchObject({ status: 'acknowledged', ackAt: NOW + 1, timeline: [{ text: 'more' }] })
    list = upsert(list, incident(NOW - 200 * DAY))
    list = upsert(list, incident(NOW - 201 * DAY, { status: 'noted' }))
    expect(openOf(list)).toHaveLength(1)
    expect(trimIncidents(list, NOW, 90).map(i => i.status)).toEqual(['acknowledged', 'open'])
    let many: Incident[] = []
    for (let i = 0; i < INCIDENTS_KEPT + 20; i++) many = upsert(many, incident(NOW + i * 1000))
    expect(many).toHaveLength(INCIDENTS_KEPT)
    // A store round trip keeps it whole; garbage is skipped.
    expect(incidentsOf(JSON.parse(JSON.stringify([...list, { kind: 'cache' }, 7])))).toEqual(list)
  })

  test('only a large rebuild nobody chose asks for a look', () => {
    const status = (cause: string, rebuilt: number, by?: string) => rebuildStatus({ cause, verdict, rebuilt, by })
    expect(status('unexplained', 843_649)).toBe('open')
    expect(status('unexplained', 12_000)).toBe('noted')
    expect(status('model', 500_000, 'person')).toBe('noted')
    expect(status('model', 500_000, 'engine')).toBe('open')
    expect(status('expired', 500_000)).toBe('noted')
  })

  test('the trail keeps the moments around an incident, oldest first, and one of a repeated line', () => {
    let trail = withTrail([], { at: NOW - 300_000, text: 'long before' })
    trail = withTrail(trail, { at: NOW - 60_000, text: 'a tool was loaded' })
    trail = withTrail(trail, { at: NOW - 59_000, text: 'a tool was loaded' })
    trail = withTrail(trail, { at: NOW + 5_000, text: 'a background task ended' })
    expect(trailAround(trail, NOW).map(t => t.text)).toEqual(['a tool was loaded', 'a background task ended'])
  })
})
