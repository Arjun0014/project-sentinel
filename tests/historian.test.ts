import { describe, expect, test } from 'claude-code/testing'

import { STORE_ENTRIES } from '../hooks/constants'
import { Runtime } from '../hooks/app/runtime'
import { updateStore } from '../hooks/app/persist'
import * as Views from '../hooks/app/views'
import { classicSettings, type Settings } from '../hooks/core/settings'
import { projectKey, unpackProject } from '../hooks/features/history'
import { incidentsOf } from '../hooks/features/incidents'
import { fakeHost, flush } from './fixtures/fake-host'
import { record } from './fixtures/records'

// Analytics & History through the whole Runtime, with synthetic requests: nothing here reads a real transcript or
// sends anything. The first case is the 844k rebuild of 16 December 2026, with its hashes replaced.

const OPUS = 'claude-opus-5-5'
const TRANSCRIPT = '/cfg/projects/-work/S1.jsonl'
const ONE_HOUR = { v: 1, ttl: '1h', ttlSource: 'engine', verified: 'unknown', verifiedAt: null }
const HISTORY = `${STORE_ENTRIES.historyPrefix}${projectKey('/work')}`

type Fake = ReturnType<typeof fakeHost>

/** A session starts as Claude Code starts one; with a `f` that already ran one, the plugin is loaded again in it (a reload). */
async function started(patch: (s: Settings) => void = () => undefined, options: Parameters<typeof fakeHost>[0] = {}, f: Fake = fakeHost(options)) {
  const isReload = f.kept.store['settings.v1'] !== undefined
  if (!isReload) {
    const s = classicSettings()
    patch(s)
    f.kept.store['settings.v1'] = s
    f.kept.store['cache.v1'] = ONE_HOUR
  }
  const rt = new Runtime()
  rt.bind(f.host)
  if (!isReload) await rt.onClassicSessionStart({ source: 'startup', sessionId: f.live.sessionId })
  await rt.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
  await f.advance(200)
  return { rt, f }
}

let turns = 0

type Req = { prompt: number; read: number; output?: number }

/** One main turn of requests two seconds apart; the usage reading after it says what the session cost so far. */
async function turn(f: Fake, rt: Runtime, requests: readonly Req[], input: { usd?: number; between?: (i: number) => void } = {}): Promise<string> {
  const turnId = `h${++turns}`
  await rt.onTurnStart({ turnId, text: 'Carry on.' })
  for (const [index, r] of requests.entries()) {
    const e = { turnId, index, model: OPUS, effort: 'xhigh' as const, messageCount: 3 + index }
    rt.stepRequest(e)
    await f.advance(2000)
    rt.stepResponse(e, { turnId, index, answer: '', toolUses: [], stopReason: index === requests.length - 1 ? 'end_turn' : 'tool_use', usage: { input_tokens: 10, output_tokens: r.output ?? 50, cache_read_input_tokens: r.read, cache_creation_input_tokens: Math.max(0, r.prompt - r.read - 10), model: OPUS } })
    input.between?.(index)
  }
  if (input.usd !== undefined) f.live.usage = { ...f.live.usage, cost: { usd: input.usd } }
  await rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: 'done' })
  await f.advance(10)
  return turnId
}

const stored = (f: Fake) => unpackProject(f.kept.store[HISTORY])
const incidents = (f: Fake) => incidentsOf(f.kept.store[STORE_ENTRIES.incidents])

/** The person clears: Claude Code starts a fresh session. */
async function clear(f: Fake, rt: Runtime, id: string): Promise<void> {
  await rt.onSessionEnd({ reason: 'clear' } as never)
  f.live.sessionId = id
  await rt.onClassicSessionStart({ source: 'clear', sessionId: id, transcriptPath: `/cfg/projects/-work/${id}.jsonl` })
  await f.advance(200)
}

describe('incidents', () => {
  test('16 December: an 844k rebuild mid-turn is explained from the records on the machine, and outlives the automatic /clear until it is acknowledged', async () => {
    const files: Record<string, string> = { [TRANSCRIPT]: '', '/cfg/.credentials.json': 'never read' }
    const times: Record<string, number> = {}
    const { rt, f } = await started(() => undefined, { files, fileTimes: times, configEnv: { claudeConfigDir: '/cfg', userProfile: undefined, home: undefined } })
    f.live.transcriptPath = TRANSCRIPT
    // Two requests that read the cache, then the one that found none of it, sent twice with the same content.
    const t0 = f.now()
    const pad = `{"type":"user","message":{"role":"user","content":"${'x'.repeat(2000)}"}}\n`.repeat(400)
    await turn(f, rt, [{ prompt: 839_000, read: 0 }, { prompt: 843_649, read: 839_000 }, { prompt: 844_513, read: 0 }], {
      between: i => {
        if (i !== 1) return
        const at = f.now()
        files[TRANSCRIPT] = `${pad}${[
          record({ id: 'r1', base: 'r0', at: t0 + 2000, keep: 232, thread: 'continue' }),
          record({ id: 'r2', base: 'r1', at, keep: 234, digest: 'same', thread: 'continue' }),
          record({ id: 'r3', base: 'r2', at: at + 611, keep: 236, added: 0, digest: 'same', thread: 'create' }),
        ].join('\n')}\n`
        times['/cfg/.credentials.json'] = at - 1000
      },
    })
    await f.advance(3000)
    const [incident] = incidents(f)
    expect(incident).toMatchObject({
      kind: 'cache',
      status: 'open',
      severity: 'critical',
      title: '844k-token cache rebuild',
      where: { projectLabel: 'work', run: 1, session: 1, sessionId: 'S1' },
      cache: { model: OPUS, effort: 'xhigh', ttl: '1h', prefix: 843_649, read: 0, rebuilt: 843_649, cause: 'unexplained' },
      verdict: { level: 'suspected', causes: [{ id: 'sign-in' }, { id: 'resend' }] },
    })
    expect(incident?.verdict?.headline).toContain('The prompt did not change.')
    expect(f.kept.toasts.some(t => t.startsWith('844k-token cache rebuild. The prompt did not change.'))).toBe(true)
    // Only the transcript's end was read, and the sign-in file never was.
    expect(f.kept.ranges.map(r => [r.path, r.length])).toEqual([[TRANSCRIPT, 512 * 1024]])
    expect(JSON.stringify(f.kept.store)).not.toContain('never read')
    // The panel's own list of rebuilds carries the verdict too.
    expect(Views.paneOf(rt).cache.misses[0]).toMatchObject({ cause: 'unexplained', verdict: { level: 'suspected' } })

    await clear(f, rt, 'S2')
    expect(Views.paneOf(rt).cache.misses).toEqual([])
    expect(Views.hudOf(rt).incidents).toMatchObject({ open: 1, latest: { title: '844k-token cache rebuild', severity: 'critical' } })
    rt.ui.history = { ...rt.ui.history, scope: 'run' }
    expect(Views.historyOf(rt).incidents).toMatchObject({ total: 1, open: 1 })
    // It survives a restart (a new runtime over the same store), and stays seen to once seen to.
    const again = await started(() => undefined, {}, f)
    expect(Views.hudOf(again.rt).incidents.open).toBe(1)
    again.rt.historian.acknowledge(incident!.id)
    await flush()
    expect(incidents(f)[0]).toMatchObject({ status: 'acknowledged' })
    expect(Views.hudOf(again.rt).incidents).toEqual({ open: 0, latest: null })
  })

  test('a rebuild on the last request before a handoff: the fresh context does not take its evidence away (seen live in 2.0)', async () => {
    const files: Record<string, string> = { [TRANSCRIPT]: '', '/cfg/projects/-work/S2.jsonl': '{"type":"user"}\n' }
    const { rt, f } = await started(() => undefined, { files })
    f.live.transcriptPath = TRANSCRIPT
    const t0 = f.now()
    await turn(f, rt, [{ prompt: 600_000, read: 0 }, { prompt: 610_000, read: 600_000 }, { prompt: 611_000, read: 0 }], {
      between: i => {
        if (i !== 1) return
        const at = f.now()
        files[TRANSCRIPT] = `${[
          record({ id: 'r1', base: 'r0', at: t0 + 2000, keep: 232, thread: 'continue' }),
          record({ id: 'r2', base: 'r1', at, keep: 234, digest: 'same', thread: 'continue' }),
          record({ id: 'r3', base: 'r2', at: at + 611, keep: 236, added: 0, digest: 'same', thread: 'create' }),
        ].join('\n')}\n`
      },
    })
    // Cleared at once, before the evidence is read: Claude Code names the new session's transcript from here.
    f.live.transcriptPath = '/cfg/projects/-work/S2.jsonl'
    await clear(f, rt, 'S2')
    await f.advance(3000)
    const [incident] = incidents(f)
    expect(incident).toMatchObject({ title: '610k-token cache rebuild', where: { session: 1, sessionId: 'S1' } })
    expect(f.kept.ranges.map(r => r.path)).toEqual([TRANSCRIPT])
    expect(incident?.verdict?.headline).toContain('The prompt did not change')
    expect(incident?.verdict?.ruledOut.join(' ')).toContain('The earlier conversation was sent exactly as before')
  })

  test('a rebuild with no transcript to read is still kept, saying what could not be known; a small one only counts', async () => {
    const { rt, f } = await started()
    await turn(f, rt, [{ prompt: 200_000, read: 0 }, { prompt: 201_000, read: 0 }])
    await f.advance(3000)
    expect(incidents(f)[0]).toMatchObject({ status: 'open', severity: 'warn', verdict: { level: 'unobservable' } })
    expect(incidents(f)[0]?.verdict?.unknown.join(' ')).toContain('this session keeps no transcript on this machine')
    await turn(f, rt, [{ prompt: 202_000, read: 190_000 }])
    await f.advance(3000)
    expect(incidents(f)).toHaveLength(1)
    expect(stored(f)?.total.c).toMatchObject({ rebuilds: 2, rebuiltTokens: 211_000 })
  })

  test('a handoff that stops is an incident, and one that goes on after all asks for nothing more', async () => {
    const { rt, f } = await started(s => void (s.autopilot.enabled = true))
    await turn(f, rt, [{ prompt: 50_000, read: 0 }])
    rt.historian.report('handoff', 'A handoff stopped before the fresh context', 'handoff file not written')
    await flush()
    expect(Views.hudOf(rt).incidents.open).toBe(1)
    rt.historian.settle('handoff', 'the handoff went on at 13:20')
    await flush()
    expect(incidents(f)[0]).toMatchObject({ status: 'noted', detail: 'handoff file not written · the handoff went on at 13:20' })
  })
})

describe('in words', () => {
  test('/cr incidents, /cr ack and /cr history say the same as the panel, and forgetting asks first', async () => {
    const { rt, f } = await started()
    const say = async (args: string) => ((await rt.runCommand(args)) as { text: string }).text
    expect(await say('incidents')).toContain('No incidents recorded in this project')
    expect(await say('history')).toContain('Nothing recorded for this run yet')
    rt.onPromptSubmit('Go on with it.', { kind: 'composer' } as never)
    await turn(f, rt, [{ prompt: 200_000, read: 0 }, { prompt: 201_000, read: 0 }], { usd: 2 })
    await f.advance(3000)
    expect(await say('incidents')).toContain('200k-token cache rebuild')
    const one = await say('incidents 1')
    for (const part of ['Cached 200k', 'run 1, session 1', 'Not observable:', 'Around it:', 'effort xhigh']) expect(one).toContain(part)
    expect(await say('cache')).toContain('Not observable:')
    const history = await say('history run')
    for (const part of ['History of this run', '1 unexpected (200k)', '$2.00']) expect(history).toContain(part)
    expect(await say('ack 1')).toContain('Seen: 200k-token cache rebuild')
    expect(await say('ack')).toBe('No incident here waits to be seen to.')
    expect(await say('history forget')).toContain('cannot be undone')
    expect(f.kept.store[HISTORY]).toBeDefined()
    await say('history forget confirm')
    expect(f.kept.store[HISTORY]).toBeUndefined()
    expect(await say('history off')).toContain('Analytics off')
    expect(await say('history')).toContain('Analytics is off')
    expect(await say('history keep 3')).toContain('Usage')
  })
})

describe('history', () => {
  test('a context’s first request is an initialization, never a rebuild; each request counts once; the total survives contexts and restarts', async () => {
    const { rt, f } = await started()
    const id = await turn(f, rt, [{ prompt: 60_000, read: 0 }, { prompt: 61_000, read: 60_000 }], { usd: 0.8 })
    // The same answer told again (a replay) adds nothing.
    rt.stepResponse({ turnId: id, index: 1, model: OPUS, effort: 'xhigh', messageCount: 4 }, { turnId: id, index: 1, answer: '', toolUses: [], stopReason: 'end_turn', usage: { input_tokens: 10, output_tokens: 50, cache_read_input_tokens: 60_000, cache_creation_input_tokens: 990, model: OPUS } })
    await clear(f, rt, 'S2')
    await turn(f, rt, [{ prompt: 40_000, read: 0 }], { usd: 0.3 })
    const p = stored(f)
    expect(p?.total.c).toMatchObject({ requests: 3, inits: 2, rebuilds: 0, contexts: 2, turns: 2, read: 60_000 })
    expect(Math.round((p?.total.c.usd ?? 0) * 100)).toBe(110)
    expect(p?.contexts.map(c => [c.id, c.index, c.end, c.stats.c.requests])).toEqual([['S1', 1, 'cleared by you', 2], ['S2', 2, null, 1]])
    // A restart in the same context (a reload): the entry goes on, and nothing is counted twice.
    const again = await started(() => undefined, {}, f)
    await turn(f, again.rt, [{ prompt: 41_000, read: 40_000 }], { usd: 0.5 })
    const q = stored(f)
    expect(q?.total.c).toMatchObject({ requests: 4, inits: 2, contexts: 2, rebuilds: 0 })
    expect(Math.round((q?.total.c.usd ?? 0) * 100)).toBe(130)
    expect(q?.contexts).toHaveLength(2)
  })

  test('a cost read again from the context before the clear is not counted into the fresh one', async () => {
    const { rt, f } = await started()
    await turn(f, rt, [{ prompt: 60_000, read: 0 }], { usd: 12.3 })
    await clear(f, rt, 'S2')
    await turn(f, rt, [{ prompt: 40_000, read: 0 }], { usd: 12.3 })
    await turn(f, rt, [{ prompt: 41_000, read: 40_000 }], { usd: 0.4 })
    expect(Math.round((stored(f)?.total.c.usd ?? 0) * 10)).toBe(127)
  })

  test('a reload that costs the cache is seen: the first request after it is compared with the one before it', async () => {
    const { rt, f } = await started()
    await turn(f, rt, [{ prompt: 300_000, read: 0 }])
    rt.stopTimers()
    const again = await started(() => undefined, {}, f)
    await turn(f, again.rt, [{ prompt: 301_000, read: 20_000 }])
    await f.advance(3000)
    expect(stored(f)?.total.c).toMatchObject({ inits: 1, rebuilds: 1, rebuiltTokens: 280_000 })
    expect(incidents(f)[0]).toMatchObject({ title: '280k-token cache rebuild', status: 'open' })
    expect(incidents(f)[0]?.timeline.map(t => t.text)).toContain('Project Sentinel was loaded again')
  })

  test('two sessions writing at once add up, with and without compare-and-set, and a batch written twice counts once', async () => {
    const { rt, f } = await started()
    // Another session of the project writes between this one's read and its write.
    f.live.storeRaces.push(raw => raw)
    await turn(f, rt, [{ prompt: 60_000, read: 0 }])
    expect(stored(f)?.total.c.requests).toBe(1)
    f.live.storeRaces.push(raw => {
      const p = JSON.parse(JSON.stringify(raw)) as { total: { c: { requests: number } } }
      p.total.c.requests += 5
      return p
    })
    await turn(f, rt, [{ prompt: 61_000, read: 60_000 }])
    expect(stored(f)?.total.c.requests).toBe(7)
    f.live.isStoreVersioned = false
    await turn(f, rt, [{ prompt: 62_000, read: 61_000 }])
    expect(stored(f)?.total.c.requests).toBe(8)
    // A record of a newer version is never overwritten.
    f.kept.store[HISTORY] = { v: 9, kept: true }
    await turn(f, rt, [{ prompt: 63_000, read: 62_000 }])
    expect(f.kept.store[HISTORY]).toEqual({ v: 9, kept: true })
  })

  test('a store that keeps being written elsewhere rejects the update rather than overwriting, and the batch goes with the next write', async () => {
    const f = fakeHost()
    for (let i = 0; i < 12; i++) f.live.storeRaces.push(raw => raw ?? 0)
    await expect(updateStore(f.host, 'k', () => 1)).rejects.toThrow('kept writing it')
    f.live.storeRaces.length = 0
    expect(await updateStore(f.host, 'k', raw => (raw as number) + 1)).toBe(1)
    const { rt, f: g } = await started()
    for (let i = 0; i < 12; i++) g.live.storeRaces.push(raw => raw)
    await turn(g, rt, [{ prompt: 60_000, read: 0 }])
    expect(stored(g)).toBeNull()
    g.live.storeRaces.length = 0
    await turn(g, rt, [{ prompt: 61_000, read: 60_000 }])
    expect(stored(g)?.total.c).toMatchObject({ requests: 2, inits: 1, turns: 2 })
  })

  test('Analytics off counts and stores nothing, adds no timer, and still keeps incidents', async () => {
    const { rt, f } = await started(s => void (s.analytics.enabled = false))
    await turn(f, rt, [{ prompt: 200_000, read: 0 }, { prompt: 201_000, read: 0 }], { usd: 2 })
    await f.advance(60_000)
    expect(f.kept.store[HISTORY]).toBeUndefined()
    expect(Views.historyOf(rt)).toMatchObject({ isOn: false, totals: null, since: null, series: [] })
    expect(incidents(f)).toHaveLength(1)
  })

  test('tools, checks, agents, notes and Keep warm’s refreshes are counted from what is already observed', async () => {
    const { rt, f } = await started(s => void (s.cache.keepWarm = true))
    const tool = (name: string, input: Record<string, unknown>, result: unknown, id = `u${Math.random()}`) => rt.beforeTool(name, input, id, undefined).then(() => rt.afterTool(name, input, id, { result } as never))
    await turn(f, rt, [{ prompt: 300_000, read: 0 }])
    f.live.forkRead = 300_000
    await f.advance(55 * 60_000)
    expect(f.kept.forks).toHaveLength(1)
    await tool('mcp__github__get_issue', {}, 'ok')
    await tool('Skill', { skill: 'review' }, 'ok')
    await tool('Bash', { command: 'npm test' }, { stdout: 'ok' })
    rt.noteTaskEnded('bg1', 'failed', 'its notification', f.now())
    rt.noteTaskEnded('bg1', 'failed', 'a stop', f.now())
    await turn(f, rt, [{ prompt: 301_000, read: 300_000 }])
    const p = stored(f)
    expect(p?.total.c).toMatchObject({ refreshes: 1, refreshHits: 1, refreshRead: 300_000, tools: 3, checksPassed: 1, tasks: 1, tasksFailed: 1, requests: 2, rebuilds: 0 })
    expect(p?.total.extensions).toEqual({ 'mcp:github': { n: 1, tokens: 0 }, 'skill:review': { n: 1, tokens: 0 } })
  })

  test('what loading a tool did to the cache is learned here, and said when it happens again', async () => {
    const { rt, f } = await started()
    const load = async (names: string[]) => {
      const id = `s${Math.random()}`
      await rt.beforeTool('ToolSearch', { query: 'zoom' }, id, undefined)
      rt.afterTool('ToolSearch', { query: 'zoom' }, id, { result: { matches: names, query: 'zoom', total_deferred_tools: 90 } } as never)
    }
    await turn(f, rt, [{ prompt: 200_000, read: 0 }])
    for (let i = 1; i <= 3; i++) {
      await load(['mcp__computer-use__zoom'])
      await turn(f, rt, [{ prompt: 200_000 + i * 1000, read: 52_000 }])
      await f.advance(3000)
    }
    await load(['mcp__project-sentinel__milestones'])
    await turn(f, rt, [{ prompt: 204_000, read: 203_000 }])
    expect(f.kept.store[STORE_ENTRIES.toolLoads]).toMatchObject({ 'mcp__computer-use__zoom': { loads: 3, rebuilt: 3 }, 'mcp__project-sentinel__milestones': { loads: 1, rebuilt: 0 } })
    expect(incidents(f)[0]?.verdict?.headline).toContain('loading it rebuilt the cache 2 of 2 times before on this machine')
    expect(Views.historyOf(rt).costlyTools).toEqual([{ name: 'mcp__computer-use__zoom', loads: 3, rebuilt: 3 }])
  })

  test('a load is the request’s that carried it, though Claude Code answers the request that asked for it after the tool ran: then its rebuild names the load', async () => {
    const { rt, f } = await started()
    const names = Array.from({ length: 12 }, (_, i) => `mcp__example__tool${i}`)
    await turn(f, rt, [{ prompt: 210_000, read: 0 }])
    const turnId = 'h-load'
    await rt.onTurnStart({ turnId, text: 'Carry on.' })
    const step = (index: number) => ({ turnId, index, model: OPUS, effort: 'xhigh' as const, messageCount: 3 + index })
    const answer = (index: number, prompt: number, read: number) =>
      rt.stepResponse(step(index), { turnId, index, answer: '', toolUses: [], stopReason: index === 0 ? 'tool_use' : 'end_turn', usage: { input_tokens: 10, output_tokens: 50, cache_read_input_tokens: read, cache_creation_input_tokens: Math.max(0, prompt - read - 10), model: OPUS } })
    rt.stepRequest(step(0))
    await f.advance(2000)
    // ToolSearch answers at once: it ran before Claude Code reported the answer to the request that asked for it.
    await rt.beforeTool('ToolSearch', { query: 'computer' }, 's-load', undefined)
    rt.afterTool('ToolSearch', { query: 'computer' }, 's-load', { result: { matches: names, query: 'computer', total_deferred_tools: 90 } } as never)
    await f.advance(14)
    answer(0, 210_500, 210_000)
    await f.advance(40)
    // The next request went with the 12 tools, and wrote most of the cache again.
    rt.stepRequest(step(1))
    await f.advance(2000)
    answer(1, 210_000, 64_000)
    await rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: 'done' })
    await f.advance(3000)
    const [incident] = incidents(f)
    expect(incident?.title).toMatch(/^14\dk-token cache rebuild$/)
    expect(incident?.verdict?.causes[0]).toMatchObject({ id: 'tool-load', text: expect.stringContaining('Claude loaded 12 tools (mcp__example__tool0, mcp__example__tool1, mcp__example__tool2, …) just before this request') })
    expect(incident?.verdict?.advice).toContain('Load the tools a run needs at its start')
    // Learned against the request that carried them: a rebuild, not a load that kept the cache.
    expect(f.kept.store[STORE_ENTRIES.toolLoads]).toMatchObject({ 'mcp__example__tool0': { loads: 1, rebuilt: 1 }, 'mcp__example__tool11': { loads: 1, rebuilt: 1 } })
  })

  test('the tool loads recorded to 2.1.0, counted against the wrong request, are never read and are deleted', async () => {
    const f = fakeHost()
    f.kept.store[STORE_ENTRIES.formerToolLoads] = { 'mcp__project-sentinel__milestones': { loads: 223, rebuilt: 0, at: 1 } }
    const { rt } = await started(() => undefined, {}, f)
    expect(rt.historian.loads).toEqual({})
    expect(f.kept.store[STORE_ENTRIES.formerToolLoads]).toBeUndefined()
    expect(STORE_ENTRIES.toolLoads).not.toBe(STORE_ENTRIES.formerToolLoads)
  })

  test('the four views add up the same counts, and say what was never recorded', async () => {
    const { rt, f } = await started()
    await turn(f, rt, [{ prompt: 60_000, read: 0 }, { prompt: 61_000, read: 60_000 }])
    await clear(f, rt, 'S2')
    await turn(f, rt, [{ prompt: 40_000, read: 0 }])
    // Another project's record on the same machine.
    const other = JSON.parse(JSON.stringify(f.kept.store[HISTORY])) as Record<string, unknown>
    f.kept.store[`${STORE_ENTRIES.historyPrefix}other`] = { ...other, key: 'other', label: 'game' }
    const view = (scope: 'context' | 'run' | 'project' | 'all') => {
      rt.ui.history = { ...rt.ui.history, scope }
      return Views.historyOf(rt)
    }
    expect(view('context').totals?.requests).toBe(1)
    expect(view('run').totals?.requests).toBe(3)
    expect(view('run').contexts.map(c => [c.index, c.isCurrent])).toEqual([[2, true], [1, false]])
    const project = view('project')
    expect(project.totals?.requests).toBe(3)
    expect(project.series).toHaveLength(30)
    expect(project.series[0]?.read).toBeNull()
    expect(project.series.at(-1)?.read).toBe(60_000)
    await rt.historian.loadAll(true)
    const all = view('all')
    expect(all.totals?.requests).toBe(6)
    expect(all.projects.map(p => [p.label, p.isHere]).sort()).toEqual([['game', false], ['work', true]])
  })

  test('an export holds counts and evidence, never words; forgetting this project leaves the others; forgetting everything leaves nothing', async () => {
    const { rt, f } = await started(() => undefined, { configEnv: { claudeConfigDir: '/cfg', userProfile: undefined, home: undefined } })
    rt.onPromptSubmit('My secret plan is hunter2.', { kind: 'composer' } as never)
    await turn(f, rt, [{ prompt: 200_000, read: 0 }, { prompt: 201_000, read: 0 }])
    await f.advance(3000)
    const saved = await rt.historian.exportFile('project')
    expect('path' in saved && /^\/cfg\/project-sentinel\/history-work-\d{4}-\d\d-\d\d\.json$/.test(saved.path)).toBe(true)
    const text = Object.values(f.kept.written)[0] ?? ''
    expect(JSON.parse(text)).toMatchObject({ projects: [{ label: 'work' }], incidents: [{ kind: 'cache' }] })
    expect(text + JSON.stringify(f.kept.store[HISTORY]) + JSON.stringify(f.kept.store[STORE_ENTRIES.incidents])).not.toContain('hunter2')
    f.kept.store[`${STORE_ENTRIES.historyPrefix}other`] = f.kept.store[HISTORY]
    await rt.historian.forget('project')
    expect(f.kept.store[HISTORY]).toBeUndefined()
    expect(f.kept.store[`${STORE_ENTRIES.historyPrefix}other`]).toBeDefined()
    expect(incidents(f)).toEqual([])
    await rt.historian.forget('all')
    expect(Object.keys(f.kept.store).filter(k => k.startsWith(STORE_ENTRIES.historyPrefix))).toEqual([])
  })
})
