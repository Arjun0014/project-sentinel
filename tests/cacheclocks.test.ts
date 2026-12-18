import { describe, expect, test } from 'claude-code/testing'

import { STORE_ENTRIES } from '../hooks/constants'
import { incidentText } from '../hooks/app/historyCommands'
import { Runtime } from '../hooks/app/runtime'
import { cacheClocks, diagnosticsText } from '../hooks/app/commands'
import * as Views from '../hooks/app/views'
import { classicSettings, type Settings } from '../hooks/core/settings'
import { type CacheState, emptyCache, expiresAt, mainExpiresAt, observeRequest, readCoverage, withNativeTouch, withTtl } from '../hooks/features/cache'
import { gapWords, incidentOf, incidentsOf } from '../hooks/features/incidents'
import { diagnosisFor, diagnosisOf, judgeRebuild, type RebuildInput, requestFacts, pairFor } from '../hooks/features/rebuild'
import { fakeHost, flush } from './fixtures/fake-host'
import { answer, record } from './fixtures/records'

// 2.1: the prompt cache's two clocks, kept apart, and Keep warm's checks held to what they can show. The scene, made up: a
// 480k-token conversation on a one-hour cache with Keep warm on; the conversation's request, answered 8 s later (478,500 read,
// 1,498 written, 2 uncached); Keep warm's refresh 50 minutes after it, which read all of it; the person's next message 31 min
// 12 s after the refresh, which read nothing (487,300 written); Claude Code's cause `ttl_expired_1h`, and the API's own
// `previous_message_not_found`.

const MIN = 60_000
const HOUR = 60 * MIN
const OPUS = 'claude-opus-5-5'
const T0 = 1_000_000_000

type Fake = ReturnType<typeof fakeHost>

/** A cache after one request: `prompt` tokens, `input` of them uncached, the rest written. */
function cached(ttl: '5m' | '1h', input: { prompt?: number; input?: number; at?: number } = {}): CacheState {
  const prompt = input.prompt ?? 300_000
  const uncached = input.input ?? 2
  return observeRequest(withTtl(emptyCache(), ttl, 'engine'), { at: input.at ?? T0, input: uncached, read: 0, written: prompt - uncached, model: OPUS, effort: 'xhigh' }).state
}

const refresh = (state: CacheState, at: number, read: number, extra: Partial<Parameters<typeof observeRequest>[1]> = {}) =>
  observeRequest(state, { at, endAt: at + 2000, input: 40, read, written: 800, model: null, effort: null, isRefresh: true, ...extra })

const main = (state: CacheState, at: number, read: number, prompt: number) => observeRequest(state, { at, input: 4, read, written: prompt - read - 4, model: OPUS, effort: 'xhigh' })

describe('how much a request read', () => {
  test('all of it to a few hundred tokens, part of the conversation, or at most the system prompt and tools', () => {
    expect(readCoverage(479_998, 479_998)).toBe('full')
    expect(readCoverage(479_998, 479_000)).toBe('full')
    // 96%: a hit by the misses' 5% rule, yet 19k of the conversation was written again.
    expect(readCoverage(479_998, 461_000)).toBe('partial')
    expect(readCoverage(479_998, 120_000)).toBe('partial')
    expect(readCoverage(733_000, 53_000)).toBe('none')
    expect(readCoverage(479_998, 0)).toBe('none')
    expect(readCoverage(0, 0)).toBe('none')
  })
})

describe('two clocks, kept apart (pure)', () => {
  test('a refresh moves the last use of the cache, never the conversation’s own request', () => {
    let s = cached('1h', { prompt: 480_000 })
    expect(s).toMatchObject({ lastMainAt: T0, lastRequestAt: T0, lastMainInput: 2 })
    s = refresh(s, T0 + 50 * MIN, 479_998).state
    expect(s.lastRequestAt).toBe(T0 + 50 * MIN)
    expect(s.lastMainAt).toBe(T0)
    expect(expiresAt(s)).toBe(T0 + 110 * MIN)
    expect(mainExpiresAt(s)).toBe(T0 + 60 * MIN)
    expect(s.keepWarm.log[0]).toMatchObject({ reusable: 479_998, coverage: 'full', isInTime: true, answeredAt: T0 + 50 * MIN + 2000, status: 'awaiting', note: null })
  })

  test('a refresh that read 96% is a hit by the misses’ rule, and says it read part of it; it proves only with a full read after the old expiry', () => {
    let s = cached('1h', { prompt: 480_000 })
    s = refresh(s, T0 + 50 * MIN, 461_000).state
    const r = s.keepWarm.log[0]!
    expect(r).toMatchObject({ isHit: true, coverage: 'partial', status: 'awaiting', newExpiry: T0 + 110 * MIN })
    expect(r.note).toBe('Read 461k of 480k: 19k of the conversation was written again, so the read alone proves less')
    // The conversation reads all of it after the old expiry: the refresh held the cache.
    const proved = main(s, T0 + 70 * MIN, 480_000, 484_000)
    expect(proved.state.keepWarm.log[0]).toMatchObject({ status: 'verified', main: { coverage: 'full' } })
    expect(proved.verdict).toBe('yes')
    // It reads 96% after the old expiry: most was kept, no proof either way, and no pause.
    const partly = main(s, T0 + 70 * MIN, 461_000, 484_000)
    expect(partly.miss).toBeNull()
    expect(partly.state.keepWarm.log[0]).toMatchObject({ status: 'partial', main: { coverage: 'partial' } })
    expect(partly.state.keepWarm.log[0]?.note).toContain('most of the cache was kept')
    expect(partly.verdict).toBeNull()
    expect(partly.state.keepWarm.verified).toBe('unknown')
  })

  test('a refresh answered after the conversation’s next request went proves nothing, counts against nothing and moves no clock back', () => {
    let s = cached('1h', { prompt: 300_000 })
    // The conversation came back at 50:10, while the refresh sent at 50:00 was still out.
    s = main(s, T0 + 50 * MIN + 10_000, 300_000, 305_000).state
    const late = refresh(s, T0 + 50 * MIN, 0, { reusable: 299_998 })
    expect(late.miss).toBeNull()
    expect(late.verdict).toBeNull()
    expect(late.state.keepWarm.log[0]).toMatchObject({ status: 'untested', oldExpiry: null, newExpiry: null, coverage: 'none' })
    expect(late.state.keepWarm.log[0]?.note).toContain('while this refresh was out')
    expect(late.state.keepWarm.failures).toBe(0)
    expect(late.state.lastRequestAt).toBe(T0 + 50 * MIN + 10_000)
    expect(late.state.lastMainAt).toBe(T0 + 50 * MIN + 10_000)
    // Said so by the runtime too, when a turn began while it was out (the flag), with the times in order.
    const flagged = refresh(cached('1h'), T0 + 50 * MIN, 299_998, { isOverlapped: true })
    expect(flagged.state.keepWarm.log[0]?.status).toBe('untested')
    expect(flagged.state.keepWarm.provingAfter).toBeNull()
  })

  test('a chain of refreshes is tested by a request after its first old expiry, even before the newest one’s', () => {
    let s = cached('1h', { prompt: 400_000 })
    s = refresh(s, T0 + 50 * MIN, 399_998).state
    s = refresh(s, T0 + 100 * MIN, 399_998).state
    expect(s.keepWarm.log.map(r => r.status)).toEqual(['awaiting', 'renewed'])
    // Back at 105 min: before the newest refresh's old expiry (110), after the chain's first (60), and nothing was read.
    const lost = main(s, T0 + 105 * MIN, 53_000, 410_000)
    expect(lost.state.keepWarm.log[0]).toMatchObject({ status: 'failed', main: { phase: 'before-old-expiry' } })
    expect(lost.verdict).toBe('no')
    expect(lost.miss).toMatchObject({ cause: 'refresh', mainGapMs: 105 * MIN, gapMs: 5 * MIN, refresh: { at: T0 + 100 * MIN, count: 2 } })
  })

  test('Claude Code’s own expiry: a later use moves the last use; an earlier, equal or future one, or none, changes nothing', () => {
    const s = cached('1h', { at: T0 })
    const now = T0 + 30 * MIN
    expect(withNativeTouch(s, { expiresAt: T0 + 20 * MIN + HOUR, ttl: '1h' }, now)).toMatchObject({ lastRequestAt: T0 + 20 * MIN, lastMainAt: T0 })
    expect(withNativeTouch(s, { expiresAt: T0 + HOUR + 1000, ttl: '1h' }, now)).toBe(s)
    expect(withNativeTouch(s, { expiresAt: T0 + HOUR - 5 * MIN, ttl: '1h' }, now)).toBe(s)
    expect(withNativeTouch(s, { expiresAt: now + 10 * MIN + HOUR, ttl: '1h' }, now)).toBe(s)
    expect(withNativeTouch(s, { expiresAt: null, ttl: '1h' }, now)).toBe(s)
    expect(withNativeTouch(emptyCache(), { expiresAt: T0 + HOUR, ttl: '1h' }, now).lastRequestAt).toBeNull()
  })
})

describe('the verdict, with both clocks', () => {
  const base = (over: Partial<RebuildInput> = {}): RebuildInput => ({
    at: T0 + 81 * MIN + 12_000,
    gapMs: 31 * MIN + 12_000,
    ttlMs: HOUR,
    own: { cause: 'refresh', certainty: 'unknown', detail: 'Rebuilt though Keep warm’s refresh at 14:20 read all 480k, which keeps the cache to 15:20: cause unknown' },
    native: { isWarm: true, expiresAt: T0 + 141 * MIN + 12_000, ttl: '1h', causes: ['ttl_expired_1h'], recacheTokens: 487_300 },
    read: 0,
    prefix: 480_000,
    pair: null,
    toolsLoaded: null,
    pairMissing: null,
    signInAt: null,
    isRefresh: false,
    mainGapMs: 81 * MIN + 12_000,
    refresh: { at: T0 + 50 * MIN, read: 479_998, reusable: 479_998, coverage: 'full', isInTime: true, oldExpiry: T0 + 60 * MIN, newExpiry: T0 + 110 * MIN, nativeExpiry: T0 + 110 * MIN },
    diagnosis: { type: 'previous_message_not_found', missed: null },
    ...over,
  })

  test('a rebuild after a refresh that read all of it: no “expired” and “not expired” side by side; the clocks are set apart, and the refresh leads', () => {
    const v = judgeRebuild(base())
    expect(v.level).toBe('suspected')
    expect(v.causes.map(c => c.id)).toEqual(['refresh', 'native:ttl_expired_1h'])
    expect(v.causes[1]?.text).toBe('The 1-hour cache had expired, counting from the conversation’s own request before it, 81 min earlier')
    expect(v.ruledOut.some(r => /had not expired/.test(r))).toBe(false)
    expect(v.unknown.some(u => u.startsWith('Whether that refresh renewed the cache: the conversation’s request before was 81 min earlier, past the lifetime, but Keep warm read all 480k tokens'))).toBe(true)
    expect(v.unknown.some(u => u.includes('no longer held a record of the conversation’s request before this one'))).toBe(true)
    expect(v.advice).toContain('Keep warm paused itself in this chat')
    expect(v.advice).not.toContain('Keep warm holds the cache while you are away')
    expect(v.sources).toContain('the API’s own diagnosis')
  })

  test('without a refresh between them, the one clock: an expiry is ruled out with the time that really passed, or confirmed when it passed', () => {
    const within = judgeRebuild(base({ own: { cause: 'unexplained', certainty: 'unknown', detail: 'Nothing Project Sentinel can see changed' }, gapMs: 30 * MIN, mainGapMs: 30 * MIN, refresh: null, native: null, diagnosis: null }))
    expect(within.ruledOut).toContain('The cache had not expired: the request before was 30 min earlier')
    const past = judgeRebuild(base({ own: { cause: 'expired', certainty: 'proven', detail: 'Idle 80 min, past the 1-hour cache' }, gapMs: 80 * MIN, mainGapMs: 80 * MIN, refresh: null, diagnosis: null }))
    expect(past.causes.find(c => c.id === 'native:ttl_expired_1h')?.level).toBe('confirmed')
    expect(past.ruledOut.some(r => /had not expired/.test(r))).toBe(false)
    // A refresh that came too late held nothing: the conversation's clock decides.
    const late = judgeRebuild(base({ own: { cause: 'expired', certainty: 'proven', detail: 'x' }, refresh: { ...base().refresh!, isInTime: false, newExpiry: null } }))
    expect(late.causes.find(c => c.id === 'native:ttl_expired_1h')?.level).toBe('confirmed')
  })

  test('the API’s own diagnosis confirms a change it names, unless Claude Code’s record of the two requests says otherwise', () => {
    const facts = requestFacts([record({ id: 'r1', base: 'r0', at: T0, keep: 10 }), record({ id: 'r2', base: 'r1', at: T0 + 60_000, keep: 12, shape: 'shape-b' })].join('\n'))
    const pair = pairFor(facts, { sentAt: T0 + 60_000, answeredAt: T0 + 62_000 })
    const own = { cause: 'unexplained', certainty: 'unknown' as const, detail: 'Nothing Project Sentinel can see changed' }
    const changed = judgeRebuild(base({ own, pair, refresh: null, native: null, gapMs: 60_000, mainGapMs: 60_000, diagnosis: { type: 'tools_changed', missed: 95_596 } }))
    expect(changed.causes.find(c => c.id === 'api:tools_changed')).toMatchObject({ level: 'confirmed', source: 'the API', text: 'The tool definitions differed from the request before (about 96k tokens would have been read)' })
    const samePair = pairFor(requestFacts([record({ id: 'r1', base: 'r0', at: T0, keep: 10 }), record({ id: 'r2', base: 'r1', at: T0 + 60_000, keep: 12 })].join('\n')), { sentAt: T0 + 60_000, answeredAt: T0 + 62_000 })
    const contradicted = judgeRebuild(base({ own, pair: samePair, refresh: null, native: null, gapMs: 60_000, mainGapMs: 60_000, diagnosis: { type: 'messages_changed', missed: 616_386 } }))
    expect(contradicted.causes.find(c => c.id === 'api:messages_changed')?.level).toBe('suspected')
    expect(contradicted.unknown).toContain('The API says this part of the request differed from the one before; Claude Code’s record of the two says it was sent as before')
  })

  test('the diagnosis is read from the answer’s line: its kind and tokens, the conversation’s only, never a line that is none', () => {
    expect(diagnosisOf(answer({ requestRef: 'r2', at: T0, reason: 'tools_changed', missed: 1234 }))).toEqual({ requestId: 'r2', type: 'tools_changed', missed: 1234 })
    expect(diagnosisOf(answer({ requestRef: 'r2', at: T0, reason: 'previous_message_not_found' }))).toEqual({ requestId: 'r2', type: 'previous_message_not_found', missed: null })
    expect(diagnosisOf(answer({ requestRef: 'r2', at: T0 }))).toBeNull()
    expect(diagnosisOf(answer({ requestRef: 'r2', at: T0, reason: 'tools_changed', isSidechain: true }))).toBeNull()
    expect(diagnosisOf('{"type":"assistant","cache_miss_reason" broken')).toBeNull()
    const text = [answer({ requestRef: 'r1', at: T0, reason: 'unavailable' }), answer({ requestRef: 'r2', at: T0, reason: 'previous_message_not_found' })].join('\n')
    expect(diagnosisFor(text, 'r2')?.type).toBe('previous_message_not_found')
    expect(diagnosisFor(text, 'r3')).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// Through the runtime

const TRANSCRIPT = '/cfg/projects/-work/S1.jsonl'

async function started(options: Parameters<typeof fakeHost>[0] = {}, patch: (s: Settings) => void = () => undefined) {
  const f = fakeHost(options)
  const s = classicSettings()
  s.cache.keepWarm = true
  patch(s)
  f.kept.store['settings.v1'] = s
  f.kept.store['cache.v1'] = { v: 1, ttl: '1h', ttlSource: 'engine', verified: 'unknown', verifiedAt: null }
  f.live.usage = { ...f.live.usage, context: { tokens: 480_000, window: 1_000_000, percent: 48 } }
  const rt = new Runtime()
  rt.bind(f.host)
  await rt.onClassicSessionStart({ source: 'startup', sessionId: f.live.sessionId })
  await rt.onSessionStart({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await f.advance(200)
  return { f, rt }
}

let turns = 0

/** One request of the conversation, its answer `answerMs` later. Returns when it went. */
async function request(f: Fake, rt: Runtime, usage: { read: number; written: number; input?: number }, input: { answerMs?: number; isLast?: boolean; between?: () => void } = {}): Promise<number> {
  const turnId = `c${++turns}`
  await rt.onTurnStart({ turnId, text: 'Carry on.' })
  const e = { turnId, index: 0, model: OPUS, effort: 'xhigh' as const, messageCount: 3 }
  rt.stepRequest(e)
  const at = f.now()
  await f.advance(input.answerMs ?? 2000)
  input.between?.()
  rt.stepResponse(e, { turnId, index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { input_tokens: usage.input ?? 2, output_tokens: 820, cache_read_input_tokens: usage.read, cache_creation_input_tokens: usage.written, model: OPUS } })
  if (input.isLast !== false) await rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: 'done' })
  await f.advance(10)
  return at
}

const withCache = (f: Fake, promptCache: Record<string, unknown>) => void (f.live.usage = { ...f.live.usage, promptCache } as never)

describe('Keep warm and Claude Code’s own clock', () => {
  test('a timer that fires reads Claude Code’s figures again: a later use it reports moves the refresh, without a second one', async () => {
    const { f, rt } = await started()
    const t0 = await request(f, rt, { read: 0, written: 479_998 })
    expect(rt.cache.plan).toEqual({ at: t0 + 50 * MIN, isProbe: false })
    // Something this runtime did not see used the cache 20 minutes in (a refresh of another plugin): Claude Code says so.
    withCache(f, { isWarm: true, expiresAt: t0 + 20 * MIN + HOUR, ttl: '1h' })
    await f.advance(51 * MIN)
    expect(f.kept.forks).toEqual([])
    expect(rt.cache.state.lastRequestAt).toBe(t0 + 20 * MIN)
    expect(rt.cache.state.lastMainAt).toBe(t0)
    expect(rt.cache.plan).toEqual({ at: t0 + 70 * MIN, isProbe: false })
    expect(f.kept.traces.some(t => t.startsWith('keep warm: Claude Code reports the cache used at'))).toBe(true)
    await f.advance(20 * MIN)
    expect(f.kept.forks).toHaveLength(1)
  })

  test('an earlier expiry of Claude Code’s changes nothing: the refresh goes when planned, and what Claude Code says after it is kept', async () => {
    const { f, rt } = await started()
    const t0 = await request(f, rt, { read: 0, written: 479_998 })
    withCache(f, { isWarm: true, expiresAt: t0 + 30 * MIN, ttl: '1h' })
    f.live.forkRead = 479_998
    f.live.forkDelayMs = 3000
    await f.advance(50 * MIN - 2000 + 1000)
    expect(f.kept.forks).toEqual([t0 + 50 * MIN])
    // While the refresh is out, Claude Code's own expiry moves with it (as 2.1.345 and 2.1.352 do).
    withCache(f, { isWarm: true, expiresAt: t0 + 50 * MIN + HOUR, ttl: '1h' })
    await f.advance(3000)
    const r = rt.cache.state.keepWarm.log[0]!
    expect(r).toMatchObject({ status: 'awaiting', coverage: 'full', nativeExpiry: t0 + 110 * MIN, newExpiry: t0 + 110 * MIN, answeredAt: t0 + 50 * MIN + 3000 })
    expect(rt.cache.state.lastRequestAt).toBe(t0 + 50 * MIN)
    expect(cacheClocks(Views.paneOf(rt).cache)).toMatch(/^conversation's last request \S+, expiry \S+ without a refresh · last use \S+ \(a refresh\), expiry \S+ · Claude Code's own expiry \S+ \(read \S+\)$/)
    expect(diagnosticsText(rt)).toContain('Cache clocks     conversation\'s last request')
  })

  test('a turn that begins while a refresh is out: the refresh is set aside, the conversation’s clock is its own, and only one refresh went', async () => {
    const { f, rt } = await started()
    const t0 = await request(f, rt, { read: 0, written: 479_998 })
    f.live.forkDelayMs = 60_000
    f.live.forkRead = 0
    await f.advance(50 * MIN - 2000 + 10_000)
    expect(f.kept.forks).toHaveLength(1)
    // A plan made while it is out (a lifetime noted, a setting) would fire at once: it must not send a second refresh.
    rt.cache.schedule()
    await f.advance(5000)
    expect(f.kept.forks).toHaveLength(1)
    const back = await request(f, rt, { read: 479_998, written: 1000 }, { isLast: false })
    await f.advance(60_000)
    const r = rt.cache.state.keepWarm.log[0]!
    expect(r).toMatchObject({ status: 'untested', oldExpiry: null, newExpiry: null })
    expect(rt.cache.state.keepWarm).toMatchObject({ failures: 0, verified: 'unknown' })
    expect(rt.cache.state.lastMainAt).toBe(back)
    expect(rt.cache.state.lastRequestAt).toBe(back)
    expect(f.kept.forks).toHaveLength(1)
    expect(f.kept.traces.some(t => t.includes('keep warm: fork OVERLAPPED'))).toBe(true)
    await rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: 'done' })
    expect(t0).toBeLessThan(back)
  })

  test('a reload keeps both clocks; a memo from before 2.1 keeps the last use only, and the idle time starts at the conversation’s request', async () => {
    const { f, rt } = await started()
    const t0 = await request(f, rt, { read: 0, written: 479_998 })
    await f.advance(51 * MIN)
    expect(rt.cache.state.lastRequestAt).toBe(t0 + 50 * MIN)
    const memo = rt.cache.memoOf(f.live.sessionId)
    expect(memo).toMatchObject({ lastRequestAt: t0 + 50 * MIN, lastMainAt: t0, lastMainInput: 2 })
    const again = new Runtime()
    again.bind(f.host)
    again.cache.restoreMemo(memo!, f.live.sessionId)
    expect(again.cache.state).toMatchObject({ lastRequestAt: t0 + 50 * MIN, lastMainAt: t0, lastMainInput: 2 })
    expect(again.cache.idleSince).toBe(t0)
    const older = new Runtime()
    older.bind(f.host)
    older.cache.restoreMemo({ sessionId: memo!.sessionId, lastRequestAt: memo!.lastRequestAt, lastPrefix: memo!.lastPrefix, model: memo!.model, ttl: memo!.ttl }, f.live.sessionId)
    expect(older.cache.state).toMatchObject({ lastRequestAt: t0 + 50 * MIN, lastMainAt: null, lastMainInput: 0 })
  })
})

describe('the incident keeps the clocks', () => {
  test('a rebuild after a refresh that read all of it, end to end: the verdict, the facts a later chat reads, the timeline and both incidents, with nothing that contradicts itself', async () => {
    const files: Record<string, string> = { [TRANSCRIPT]: '' }
    const { f, rt } = await started({ files, configEnv: { claudeConfigDir: '/cfg', userProfile: undefined, home: undefined } })
    f.live.transcriptPath = TRANSCRIPT
    f.live.forkRead = 479_998
    const before = await request(f, rt, { read: 478_500, written: 1_498 }, { answerMs: 8_000 })
    await f.advance(50 * MIN - 8_000)
    expect(f.kept.forks).toEqual([before + 50 * MIN])
    await f.advance(31 * MIN + 12_000 - 10)
    // The person's message; Claude Code's own reading then names the hour as expired, the API says it had no record.
    withCache(f, { isWarm: true, expiresAt: before + 81 * MIN + 12_000 + HOUR, ttl: '1h', lastMissCauses: ['ttl_expired_1h'], recacheTokens: 487_300 })
    const rebuilt = await request(f, rt, { read: 0, written: 487_296, input: 4 }, {
      answerMs: 9_000,
      between: () => {
        files[TRANSCRIPT] = `${[
          record({ id: 'r1', base: 'r0', at: before + 120, keep: 176 }),
          record({ id: 'r2', base: 'r1', at: before + 81 * MIN + 12_120, keep: 178, thread: 'create' }),
          answer({ requestRef: 'r2', at: before + 81 * MIN + 21_000, reason: 'previous_message_not_found' }),
        ].join('\n')}\n`
      },
    })
    await f.advance(3000)
    await flush()
    const all = incidentsOf(f.kept.store[STORE_ENTRIES.incidents])
    const cache = all.find(i => i.kind === 'cache')!
    const paused = all.find(i => i.kind === 'keep-warm')!
    expect(cache).toMatchObject({ title: '480k-token cache rebuild', cache: { gapMs: 31 * MIN + 12_000, mainGapMs: 81 * MIN + 12_000, prefix: 480_000, read: 0, cause: 'refresh' } })
    expect(cache.cache?.keepWarm).toMatchObject({
      mainAt: before,
      mainExpiry: before + HOUR,
      refreshAt: before + 50 * MIN,
      read: 479_998,
      reusable: 479_998,
      coverage: 'full',
      isInTime: true,
      oldExpiry: before + HOUR,
      newExpiry: before + 110 * MIN,
      count: 1,
      outcome: 'failed',
      apiReason: 'previous_message_not_found',
    })
    const v = cache.verdict!
    expect(v.headline).toMatch(/^The prompt did not change\. Rebuilt though Keep warm’s refresh at \d\d:\d\d read all 480k, which keeps the cache to \d\d:\d\d: cause unknown$/)
    expect(v.causes.map(c => [c.id, c.level])).toEqual([['refresh', 'suspected'], ['native:ttl_expired_1h', 'suspected']])
    expect(v.ruledOut.some(r => /had not expired/.test(r))).toBe(false)
    expect(v.unknown.some(u => u.startsWith('Whether that refresh renewed the cache'))).toBe(true)
    expect(v.unknown.some(u => u.includes('no longer held a record'))).toBe(true)
    expect(cache.timeline.map(t => t.text)).toEqual(expect.arrayContaining(['The conversation’s request before it', 'Keep warm refreshed the cache (read all 480k)']))
    expect(cache.timeline[0]?.at).toBe(before)
    // The pause has the same numbers, so a new chat can still tell.
    expect(paused.cache?.keepWarm).toMatchObject({ mainAt: before, refreshAt: before + 50 * MIN, coverage: 'full', outcome: 'failed' })
    expect(paused.detail).toMatch(/^Rebuilt 480000 tokens at \d\d:\d\d, before the refreshed expiry/)
    // In words: both clocks, never "31m after the request before it" alone.
    const text = incidentText(cache as never, rebuilt + HOUR)
    expect(text).toContain('1h 21m after the conversation’s request before it · 31m 12s after Keep warm’s refresh')
    expect(text).not.toContain('had not expired')
    // A record from before 2.1 says what it can.
    expect(gapWords({ gapMs: 31 * MIN + 12_000 }, ms => `${Math.round(ms / 1000)}s`)).toBe('1872s after the request before it')
  })

  test('what is stored is checked again on reading: numbers bounded, kinds from the set, nothing else kept', () => {
    const raw = {
      id: 'cache-S1-x',
      kind: 'cache',
      at: T0,
      title: 'x',
      where: {},
      cache: { gapMs: 1, prefix: 2, read: 0, written: 3, rebuilt: 2, cause: 'refresh', mainGapMs: 'soon', keepWarm: { refreshAt: T0, read: 5, coverage: 'everything', count: 1e9, outcome: 'x'.repeat(50), apiReason: 'previous_message_not_found', prompt: 'never kept' } },
    }
    const i = incidentOf(raw)!
    expect(i.cache?.mainGapMs).toBeNull()
    expect(i.cache?.keepWarm).toMatchObject({ refreshAt: T0, read: 5, coverage: 'none', count: 99, outcome: 'x'.repeat(20), apiReason: 'previous_message_not_found', mainAt: null })
    expect(JSON.stringify(i)).not.toContain('never kept')
    expect(incidentOf({ ...raw, cache: { ...raw.cache, keepWarm: { read: 5 } } })?.cache?.keepWarm).toBeNull()
  })
})
