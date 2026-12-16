import { describe, expect, test } from 'claude-code/testing'

import { Runtime } from '../hooks/app/runtime'
import { classicSettings, type Settings } from '../hooks/core/settings'
import { SIGNAL_LIMITS, SignalWatch, sameWords } from '../hooks/features/signals'
import { fakeHost } from './fixtures/fake-host'

// Run supervision by rules: what is said, once, and what is not. Nothing here asks a model.

const MIN = 60_000
const fail = (w: SignalWatch, output: string, command = 'npm test') => w.ran({ command, isOk: false, output, isCheck: true, turn: 1 })
const ok = (w: SignalWatch, output: string, command = 'git status', turn = 1) => w.ran({ command, isOk: true, output, isCheck: false, turn })

describe('the rules', () => {
  test('the same failure three times, its times and durations aside, is said once', () => {
    const w = new SignalWatch()
    expect(fail(w, 'FAIL a.test.ts (12 ms) at 10:02:11\nExpected 1')).toBeNull()
    expect(fail(w, 'FAIL a.test.ts (340 ms) at 10:04:59\nExpected 1')).toBeNull()
    expect(fail(w, 'FAIL a.test.ts (9 ms) at 10:05:00\nExpected 1')).toMatchObject({ kind: 'repeat-fail', title: 'The same command failed 3 times the same way', note: expect.stringContaining('nothing changed in between') })
    expect(fail(w, 'FAIL a.test.ts (9 ms) at 10:06:00\nExpected 1')).toBeNull()
  })

  test('another failure, a pass in between, or a change that moved it starts the count again; with changes it takes four', () => {
    const w = new SignalWatch()
    for (const text of ['Expected 1', 'Expected 1', 'Expected 2', 'Expected 2']) expect(fail(w, text)).toBeNull()
    expect(ok(w, 'all good', 'npm test')).toBeNull()
    for (const _ of [1, 2]) expect(fail(w, 'Expected 2')).toBeNull()
    w.changed(['/work/a.ts'])
    expect(fail(w, 'Expected 2')).toBeNull()
    expect(fail(w, 'Expected 2')).toMatchObject({ note: expect.stringContaining('the changes in between did not move it') })
  })

  test('asking again and again is said at the sixth same answer of one turn; a change, another answer or another turn is work', () => {
    const w = new SignalWatch()
    for (let i = 1; i < SIGNAL_LIMITS.sameRuns; i++) expect(ok(w, 'building… 12 s')).toBeNull()
    expect(ok(w, 'building… 80 s')).toMatchObject({ kind: 'repeat-run', note: expect.stringContaining('mark the milestone waiting') })
    const v = new SignalWatch()
    for (let i = 0; i < 12; i++) expect(ok(v, `step ${i} of 40`)).toBeNull()
    for (let i = 0; i < 12; i++) {
      v.changed(['/work/a.ts'])
      expect(ok(v, 'same')).toBeNull()
    }
    for (let i = 0; i < 12; i++) expect(ok(v, 'same', 'git diff', i)).toBeNull()
  })

  test('a milestone finished over changed code with no check since is said, where the run has checks; documents need none', () => {
    const w = new SignalWatch()
    const done = { key: 'a', subject: 'Fix the cache' }
    w.changed(['/work/src/cache.ts'])
    expect(w.planned({ current: null, completed: [done], now: 0 })).toBeNull()
    fail(w, 'x')
    expect(w.planned({ current: null, completed: [{ key: 'b', subject: 'B' }], now: 0 })).toBeNull()
    w.changed(['/work/src/cache.ts', '/work/src/ttl.ts'])
    expect(w.planned({ current: null, completed: [done], now: 0 })).toMatchObject({ kind: 'unchecked', detail: '2 files changed since a check ran: cache.ts, ttl.ts', note: expect.stringContaining('if none does, go on') })
    expect(w.planned({ current: null, completed: [done], now: 0 })).toBeNull()
  })

  test('a step with no word for 45 minutes and 60 calls is said once; sending the milestones starts it anew', () => {
    const w = new SignalWatch()
    const step = { key: 's', subject: 'Port the renderer' }
    w.planned({ current: step, completed: [], now: 0 })
    for (let i = 1; i < SIGNAL_LIMITS.stalledCalls; i++) expect(w.called(60 * MIN)).toBeNull()
    expect(w.called(60 * MIN)).toMatchObject({ kind: 'stalled', title: expect.stringContaining('60 minutes') })
    expect(w.called(90 * MIN)).toBeNull()
    const v = new SignalWatch()
    v.planned({ current: step, completed: [], now: 0 })
    for (let i = 0; i < 200; i++) expect(v.called(10 * MIN)).toBeNull()
    v.planned({ current: step, completed: [], now: 44 * MIN })
    for (let i = 0; i < 200; i++) expect(v.called(60 * MIN)).toBeNull()
  })

  test('never more than eight in a context; a fresh one starts with none said', () => {
    const w = new SignalWatch()
    let said = 0
    for (let c = 0; c < 30; c++) for (let i = 0; i < 5; i++) if (fail(w, 'boom', `cmd ${c}`) !== null) said++
    expect(said).toBe(SIGNAL_LIMITS.perContext)
    w.freshContext()
    for (let i = 0; i < 2; i++) fail(w, 'boom', 'again')
    expect(fail(w, 'boom', 'again')).not.toBeNull()
    expect(sameWords('took 12 ms, pid 8812')).toBe(sameWords('took 4000 ms, pid 9'))
    expect(sameWords('3 failed')).not.toBe(sameWords('2 failed'))
  })
})

describe('in the run', () => {
  async function started(patch: (s: Settings) => void = () => undefined) {
    const f = fakeHost()
    const s = classicSettings()
    patch(s)
    f.kept.store['settings.v1'] = s
    const rt = new Runtime()
    rt.bind(f.host)
    await rt.onClassicSessionStart({ source: 'startup', sessionId: 'S1' })
    await rt.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
    await f.advance(200)
    await rt.onTurnStart({ turnId: 't1', text: 'Fix it.' })
    return { rt, f }
  }
  let n = 0
  const run = async (rt: Runtime, command: string, isError: boolean, text: string, agentId?: string) => {
    const id = `c${++n}`
    await rt.beforeTool('Bash', { command }, id, agentId)
    rt.afterTool('Bash', { command }, id, (isError ? { isError: true, result: text, text } : { result: { stdout: text }, text }) as never, agentId)
  }

  test('it goes with the next tool results and into the journal, once, and asks no model', async () => {
    const { rt, f } = await started()
    let asked = 0
    f.host.classify = async () => (asked++, null as never)
    for (let i = 0; i < 5; i++) await run(rt, 'npm test', true, 'Expected 1')
    const notes = rt.notesForBatch().filter(t => t.includes('watching the run'))
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('`npm test` failed 3 times with the same words')
    expect(rt.notesForBatch().join()).not.toContain('watching the run')
    expect(rt.journal.list().filter(e => e.title.startsWith('The same command failed'))).toHaveLength(1)
    expect(f.kept.submitted).toEqual([])
    expect(asked).toBe(0)
  })

  test('off, or an agent’s: nothing is said', async () => {
    const off = await started(s => void (s.supervisor.signals = false))
    for (let i = 0; i < 5; i++) await run(off.rt, 'npm test', true, 'Expected 1')
    expect(off.rt.notesForBatch().join()).not.toContain('watching the run')
    const { rt } = await started()
    for (let i = 0; i < 5; i++) await run(rt, 'npm test', true, 'Expected 1', 'ag1')
    expect(rt.notesForBatch().join()).not.toContain('watching the run')
  })
})
