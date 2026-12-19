import { describe, expect, test } from 'claude-code/testing'

import { type RebuildInput, compareRequests, judgeRebuild, nativeCacheOf, pairFor, requestFactOf, requestFacts, verdictLines } from '../hooks/features/rebuild'
import { record } from './fixtures/records'

// The evidence behind a cache rebuild. The records are shaped as Claude Code 2.1.345 writes them (hashes and
// settings only); the first case is the 844k rebuild of 16 December 2026, with its hashes replaced.

const T0 = Date.parse('2026-12-16T07:33:27.940Z')

const BEFORE = { id: 'r1', base: 'r0', at: T0, keep: 232, thread: 'continue' as const }
const SENT = T0 + 14_293

const input = (over: Partial<RebuildInput>): RebuildInput => ({
  at: SENT,
  gapMs: 14_293,
  ttlMs: 3_600_000,
  own: { cause: 'unexplained', certainty: 'unknown', detail: 'Nothing Project Sentinel can see changed' },
  native: null,
  read: 0,
  prefix: 843_649,
  pair: null,
  toolsLoaded: null,
  pairMissing: null,
  signInAt: null,
  isRefresh: false,
  ...over,
})

const pairOf = (lines: string[], sentAt = SENT) => pairFor(requestFacts(lines.join('\n')), { sentAt, answeredAt: sentAt + 9_000 })

describe('rebuild evidence', () => {
  test('16 December: an identical request sent twice just after a new sign-in: the prompt is cleared, the sign-in suspected, the server side said to be unknown', () => {
    const pair = pairOf([record(BEFORE), record({ id: 'r2', base: 'r1', at: SENT, keep: 234, digest: 'same', thread: 'continue' }), record({ id: 'r3', base: 'r2', at: SENT + 611, keep: 236, added: 0, digest: 'same', thread: 'create' })])
    expect(pair?.sends).toHaveLength(2)
    expect(compareRequests(pair!)).toMatchObject({ changes: [], rewrittenFrom: null, isHistoryKept: true, resend: { times: 2, afterMs: 611, isNewThread: true } })
    const v = judgeRebuild(input({ pair, signInAt: SENT - 3_478 }))
    expect(v.level).toBe('suspected')
    expect(v.headline).toBe('The prompt did not change. Claude Code’s saved sign-in changed 3 s before this request: a /login or a token renewal while the session ran')
    expect(v.causes.map(c => [c.id, c.level])).toEqual([['sign-in', 'suspected'], ['resend', 'suspected']])
    expect(v.ruledOut.join(' ')).toContain('The earlier conversation was sent exactly as before')
    expect(v.unknown.join(' ')).toContain('Why the API held no entry')
    expect(v.advice).toContain('/login')
    expect(verdictLines(v)[0]).toBe(`Suspected: ${v.headline}`)
    // A sign-in from before the last good request met that one first: it explains nothing here.
    expect(judgeRebuild(input({ pair, signInAt: T0 - 60_000 })).causes.map(c => c.id)).toEqual(['resend'])
  })

  test('Claude Code’s own comparison confirms what the client changed; its guess at the server only suspects; an expiry needs the time to have passed', () => {
    const native = (causes: string[]) => nativeCacheOf({ promptCache: { isWarm: true, ttl: '1h', lastMissCauses: causes } })
    expect(judgeRebuild(input({ native: native(['tools_changed']) }))).toMatchObject({ level: 'confirmed', headline: 'The tool definitions changed' })
    expect(judgeRebuild(input({ native: native(['likely_server_side']) }))).toMatchObject({ level: 'suspected', causes: [{ id: 'server', level: 'suspected' }] })
    expect(judgeRebuild(input({ native: native(['ttl_expired_1h']) })).level).toBe('suspected')
    expect(judgeRebuild(input({ native: native(['ttl_expired_1h']), gapMs: 4_000_000 })).level).toBe('confirmed')
    // A name this version does not know is shown, never dropped.
    expect(judgeRebuild(input({ native: native(['new_thing_changed']) })).headline).toBe('New thing changed')
    // Older engines report nothing: no reading, no claim.
    expect(nativeCacheOf({ context: {} })).toBeNull()
    expect(judgeRebuild(input({ pairMissing: 'no transcript on this machine' }))).toMatchObject({ level: 'unobservable', causes: [] })
  })

  test('a change is confirmed only when it fits how much was lost', () => {
    const changed = (over: Partial<Parameters<typeof record>[0]>) => pairOf([record(BEFORE), record({ id: 'r2', base: 'r1', at: SENT, keep: 234, ...over })])
    expect(judgeRebuild(input({ pair: changed({ model: 'claude-sonnet-5-5' }) })).causes[0]).toMatchObject({ id: 'model', level: 'confirmed' })
    expect(judgeRebuild(input({ pair: changed({ ttl: '5m' }) })).causes[0]).toMatchObject({ id: 'markers', level: 'confirmed' })
    expect(judgeRebuild(input({ pair: changed({ effort: 'low' }) })).causes[0]).toMatchObject({ id: 'effort', level: 'suspected' })
    // Another prompt shape: the whole prompt lost confirms it; the start still read does not.
    expect(judgeRebuild(input({ pair: changed({ shape: 'shape-b' }) })).causes[0]).toMatchObject({ id: 'shape', level: 'confirmed' })
    expect(judgeRebuild(input({ pair: changed({ shape: 'shape-b' }), read: 52_000 })).causes[0]).toMatchObject({ id: 'shape', level: 'suspected' })
    // Earlier messages rewritten half-way, with half still read: that fits. Only the last one, with nothing read: it does not.
    expect(judgeRebuild(input({ pair: changed({ keep: 117 }), read: 420_000 }))).toMatchObject({ level: 'confirmed', headline: 'Earlier messages were rewritten, from message 118 of 234' })
    const tail = judgeRebuild(input({ pair: changed({ keep: 233 }) }))
    expect(tail).toMatchObject({ level: 'unobservable', headline: 'Nothing that changed explains losing this much' })
    expect(tail.ruledOut.join(' ')).toContain('cannot have lost what came before them')
  })

  test('where nothing confirms a cause, tools loaded just before are said with what loading them did here before; a clean record clears them', () => {
    const pair = pairOf([record(BEFORE), record({ id: 'r2', base: 'r1', at: SENT, keep: 234, shape: 'shape-b' })])
    const zoom = judgeRebuild(input({ pair, read: 52_000, toolsLoaded: { names: ['mcp__computer-use__zoom'], before: { loads: 4, rebuilt: 4 } } }))
    expect(zoom.level).toBe('suspected')
    expect(zoom.causes[0]?.text).toBe('Claude loaded the tool mcp__computer-use__zoom just before this request; loading it rebuilt the cache 4 of 4 times before on this machine')
    expect(zoom.ruledOut.join(' ')).toContain('The start of the prompt (52k tokens) was still read from the cache')
    const own = judgeRebuild(input({ pair, read: 52_000, toolsLoaded: { names: ['mcp__project-sentinel__milestones'], before: { loads: 223, rebuilt: 0 } } }))
    expect(own.causes).toEqual([])
    expect(own.ruledOut.join(' ')).toContain('223 earlier loads kept the cache')
  })

  test('tool definitions that differed after Claude loaded tools: the load is what changed them, and the advice is about loading, not connecting', () => {
    const pair = pairOf([record(BEFORE), record({ id: 'r2', base: 'r1', at: SENT, keep: 234, shape: 'shape-b' })])
    const tools = { names: Array.from({ length: 12 }, (_, i) => `mcp__example__tool_${i}`), before: null }
    const api = judgeRebuild(input({ pair, read: 64_000, prefix: 210_000, toolsLoaded: tools, diagnosis: { type: 'tools_changed', missed: 120_000 } }))
    expect(api.level).toBe('confirmed')
    expect(api.headline).toBe('The tool definitions differed from the request before (about 120k tokens would have been read): Claude loaded 12 tools (mcp__example__tool_0, mcp__example__tool_1, mcp__example__tool_2, …) just before it')
    expect(api.causes.map(c => c.id)).toEqual(['api:tools_changed'])
    expect(api.advice).toContain('Load the tools a run needs at its start')
    const native = judgeRebuild(input({ pair, read: 64_000, toolsLoaded: tools, native: nativeCacheOf({ promptCache: { isWarm: true, ttl: '1h', lastMissCauses: ['tools_changed'] } }) }))
    expect(native.headline).toBe('The tool definitions changed: Claude loaded 12 tools (mcp__example__tool_0, mcp__example__tool_1, mcp__example__tool_2, …) just before it')
    expect(native.advice).toContain('Load the tools a run needs at its start')
    // No load: a change of the tools is a server or a plugin connected mid-run.
    const connected = judgeRebuild(input({ pair, read: 64_000, diagnosis: { type: 'tools_changed', missed: 120_000 } }))
    expect(connected.headline).toBe('The tool definitions differed from the request before (about 120k tokens would have been read)')
    expect(connected.advice).toBe('Connect MCP servers and plugins before the work starts.')
  })

  test('the records: lines that are none are skipped, an agent’s requests are not the conversation’s, and a piece that starts too late asks for more', () => {
    expect(requestFactOf('{"type":"user","message":{}}')).toBeNull()
    expect(requestFactOf('{"type":"api-request","id":"x","timest')).toBeNull()
    expect(requestFactOf('{"type":"api-request","id":"x"}')).toBeNull()
    const lines = [record(BEFORE), record({ id: 'a1', base: 'a0', at: SENT - 10, keep: 3, agentId: 'agent-1' }), record({ id: 'r2', base: 'r1', at: SENT, keep: 234 })]
    expect(requestFacts(`cut off line"}\n${lines.join('\r\n')}\n`).map(f => f.id)).toEqual(['r1', 'r2'])
    expect(pairOf(lines.slice(2))).toBeNull()
    expect(pairOf(lines, SENT + 60_000)).toBeNull()
    // Fingerprints only: no hash, flag value or account of the record is kept as it came.
    expect(JSON.stringify(requestFactOf(lines[0]!))).not.toContain('acct')
  })
})
