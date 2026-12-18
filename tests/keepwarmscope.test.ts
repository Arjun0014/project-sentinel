import { describe, expect, test } from 'claude-code/testing'

import { cacheText, diagnosticsText } from '../hooks/app/commands'
import { Runtime } from '../hooks/app/runtime'
import * as Views from '../hooks/app/views'
import { classicSettings } from '../hooks/core/settings'
import type { Settings } from '../hooks/core/settings'
import { type KeepWarmRecord, carriedFrom, recordOf, withFailure } from '../hooks/features/keepWarmScope'
import { keepWarmStatus, keepWarmTimingLines, pausedWords } from '../hooks/ui/pane/cache'
import { fakeHost, flush } from './fixtures/fake-host'
import { go } from './fixtures/pane'
import { SESSION, world } from './fixtures/world'

// What the owner saw on 17 December 2026 (Sentinel_Desktop_QA.md), replayed from what that session recorded: a new chat whose
// Keep warm stood paused until it was turned off and on, for a check that had failed in another chat the evening before; and a
// one-hour cache that Project Sentinel called a five-minute one after one refresh read only part of it.

const MIN = 60_000
const HOUR = 60 * MIN
const OPUS = 'claude-opus-5-5'

type Fake = ReturnType<typeof fakeHost>

/** What Claude Code says of the cache (`$.session.usage().promptCache`, 2.1.333); null: an older one, which says nothing. */
const says = (f: Fake, cache: { ttl: '5m' | '1h'; isWarm?: boolean; expiresAt?: number } | null): void => {
  f.live.usage = { ...f.live.usage, promptCache: cache === null ? undefined : { isWarm: true, ...cache } } as never
}

/** A session of its own over a store: another chat, or the same one after a restart. */
async function chat(input: { store?: Record<string, unknown>; sessionId?: string; patch?: (s: Settings) => void; on?: Fake; tokens?: number } = {}) {
  const f = input.on ?? fakeHost()
  if (input.store !== undefined) Object.assign(f.kept.store, input.store)
  if (f.kept.store['settings.v1'] === undefined) {
    const s = classicSettings()
    s.cache.keepWarm = true
    s.cache.maxIdleMinutes = 120
    input.patch?.(s)
    f.kept.store['settings.v1'] = s
  }
  f.live.sessionId = input.sessionId ?? f.live.sessionId
  f.live.usage = { ...f.live.usage, context: { tokens: input.tokens ?? 95_000, window: 1_000_000, percent: 9 } }
  const rt = new Runtime()
  rt.bind(f.host)
  await rt.onSessionStart({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await f.advance(200)
  return { f, rt }
}

let turns = 0
async function turn(f: Fake, rt: Runtime, prompt: number, read: number): Promise<number> {
  const turnId = `k${++turns}`
  rt.onTurnStart({ turnId, text: 'Testing reply' })
  const e = { turnId, index: 0, model: OPUS, effort: 'medium' as const, messageCount: 2 }
  rt.stepRequest(e)
  await f.advance(2000)
  rt.stepResponse(e, { turnId, index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { input_tokens: 2, output_tokens: 4, cache_read_input_tokens: read, cache_creation_input_tokens: prompt - read - 2, model: OPUS } })
  await rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: 'done' })
  await f.advance(10)
  return rt.cache.state.lastRequestAt ?? 0
}

/** Keep warm's lines as the panel says them: its status, then everything under it. */
const said = (rt: Runtime): { status: string; lines: string[] } => {
  const cache = Views.paneOf(rt).cache
  return { status: keepWarmStatus(cache).text, lines: keepWarmTimingLines(cache.keepWarm.timing, rt.clock()).map(l => [l.left, l.right ?? ''].filter(Boolean).join(' | ')) }
}
const FAILED_LAST_NIGHT = { v: 1, ttl: '1h', ttlSource: 'observed', verified: 'no', verifiedAt: 400_000 }

describe('Keep warm, chat by chat', () => {
  test('a new chat with Keep warm on is kept warm without a toggle, though it paused itself in another chat the evening before; that is said, not hidden', async () => {
    // 11:27, the first request; the store holds the verdict of the chat before, as 1.8 wrote it: no word on which chat it was.
    const { f, rt } = await chat({ store: { 'cache.v1': FAILED_LAST_NIGHT }, sessionId: 'S-new' })
    says(f, { ttl: '1h' })
    const at = await turn(f, rt, 94_875, 0)
    // 11:33, six idle minutes in: what the owner's first screenshot shows as paused and stopped.
    await f.advance(6 * MIN)
    expect(rt.cache.plan).toEqual({ at: at + 50 * MIN, isProbe: false })
    expect(said(rt).status).toStartWith('Next refresh at ')
    expect(said(rt).lines.join('\n')).not.toMatch(/Stopped|Paused|stopped/)
    const carried = Views.paneOf(rt).cache.keepWarm.carried
    expect(carried).toMatchObject({ kind: 'elsewhere', at: 400_000 })
    expect(pausedWords(Views.paneOf(rt).cache)).toMatchObject({ isPaused: false, text: expect.stringMatching(/^It paused itself in another chat \(.+\)\. This one starts afresh\.$/) as never })
    // 12:17: one refresh, at its time; not before, not twice.
    await f.advance(43 * MIN)
    expect(f.kept.forks).toEqual([])
    await f.advance(2 * MIN)
    expect(f.kept.forks).toEqual([at + 50 * MIN])
    // 12:27, when the cache would have lapsed, and 13:27, when the two hours of "Stop after" end: the window counts from the turn's end.
    await f.advance(10 * MIN)
    expect(Views.paneOf(rt).cache.warmth).toBe('warm')
    await f.advance(3 * HOUR)
    expect(f.kept.forks).toEqual([at + 50 * MIN, at + 100 * MIN])
    expect(said(rt).status).toBe('Paused at the 2 h idle limit')
    expect(said(rt).lines.filter(l => /Stopped|stopped/.test(l))).toHaveLength(2)
    expect(rt.cache.plan.at).toBeNull()
  })

  test('a refresh that read only part of it does not turn the hour Claude Code reports into five minutes: Keep warm goes on, nothing is called lapsed', async () => {
    const { f, rt } = await chat({ store: { 'cache.v1': { v: 1, ttl: '1h', ttlSource: 'observed', verified: 'unknown', verifiedAt: null } }, sessionId: 'S-new' })
    says(f, { ttl: '1h' })
    const at = await turn(f, rt, 94_875, 0)
    // As recorded at 12:17:20: 57,054 read, 37,822 written.
    f.live.forkRead = 57_054
    await f.advance(51 * MIN)
    const cache = Views.paneOf(rt).cache
    expect(cache.keepWarm.log[0]).toMatchObject({ isHit: false, read: 57_054 })
    expect(cache).toMatchObject({ ttl: '1h', ttlSource: 'engine', warmth: 'warm', expiresAt: at + 110 * MIN })
    // The owner's second screenshot: "5-minute cache", "Lapsed", "Stopped: paused after 45 min idle", half an hour later.
    await f.advance(20 * MIN)
    expect(Views.paneOf(rt).cache.warmth).toBe('warm')
    expect(rt.cache.plan).toEqual({ at: at + 100 * MIN, isProbe: false })
    expect(said(rt).lines.join('\n')).not.toMatch(/45 min|lapsed|Stopped/)
    // And no later chat is told five minutes.
    expect(f.kept.store['cache.v1']).toMatchObject({ ttl: '1h' })
    // It reads all of it the next time: the conversation that comes back proves it.
    f.live.forkRead = 94_873
    await f.advance(30 * MIN)
    expect(f.kept.forks).toEqual([at + 50 * MIN, at + 100 * MIN])
    expect(rt.cache.state.keepWarm.failures).toBe(1)
    expect(rt.cache.state.keepWarm.verified).toBe('unknown')
  })

  test('a wrong lifetime a chat before this one remembered is put right by Claude Code’s own word, with the first answer', async () => {
    const { f, rt } = await chat({ store: { 'cache.v1': { v: 1, ttl: '5m', ttlSource: 'observed', verified: 'unknown', verifiedAt: null } }, sessionId: 'S-new' })
    says(f, { ttl: '1h' })
    const at = await turn(f, rt, 94_875, 0)
    expect(rt.cache.plan).toEqual({ at: at + 50 * MIN, isProbe: false })
    await f.advance(45 * MIN)
    // No refresh every four minutes, which the five-minute cache would ask for.
    expect(f.kept.forks).toEqual([])
    expect(f.kept.store['cache.v1']).toMatchObject({ ttl: '1h', ttlSource: 'engine' })
  })

  test('the five-minute cache, as Claude Code reports it, is refreshed every four minutes and for 45 idle minutes; the switch to it while one is away plans again at once', async () => {
    const { f, rt } = await chat({ store: { 'cache.v1': { v: 1, ttl: '1h', ttlSource: 'observed', verified: 'unknown', verifiedAt: null } } })
    says(f, { ttl: '5m' })
    const at = await turn(f, rt, 300_000, 0)
    expect(rt.cache.plan).toEqual({ at: at + 4 * MIN, isProbe: false })
    await f.advance(3 * HOUR)
    expect(f.kept.forks.map(t => (t - at) / MIN)).toEqual([4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44])
    // Past the plan's limit Claude Code moves to the five-minute cache: told between turns, the plan moves with it.
    const g = await chat({ sessionId: 'S-2' })
    says(g.f, { ttl: '1h' })
    const t0 = await turn(g.f, g.rt, 300_000, 0)
    expect(g.rt.cache.plan.at).toBe(t0 + 50 * MIN)
    await g.f.advance(MIN)
    g.rt.onMeasure({ ...g.f.live.usage, promptCache: { isWarm: true, ttl: '5m' } } as never)
    expect(g.rt.cache.plan.at).toBe(t0 + 4 * MIN)
    // Told the same again and again (each request moves the expiry), nothing is planned anew and nothing is written.
    const writes = g.f.kept.traces.length
    for (let i = 0; i < 5; i++) g.rt.onMeasure({ ...g.f.live.usage, promptCache: { isWarm: true, ttl: '5m', expiresAt: t0 + 5 * MIN + i } } as never)
    expect(g.f.kept.traces).toHaveLength(writes)
  })

  test('a Claude Code that says nothing of the lifetime (before 2.1.333) leaves it to what is learned, as before', async () => {
    const { f, rt } = await chat({ store: { 'cache.v1': { v: 1, ttl: '1h', ttlSource: 'observed', verified: 'unknown', verifiedAt: null } } })
    says(f, null)
    f.live.forkRead = 0
    await turn(f, rt, 300_000, 0)
    await f.advance(51 * MIN)
    expect(rt.cache.state.ttl).toEqual({ value: '5m', source: 'observed' })
  })
})

describe('a pause of its own', () => {
  /** Keep warm fails in the open chat: two refreshes sent in time read nothing. */
  async function fails(f: Fake, rt: Runtime): Promise<void> {
    says(f, { ttl: '1h' })
    f.live.forkRead = 0
    await turn(f, rt, 300_000, 0)
    await f.advance(101 * MIN)
    expect(rt.cache.state.keepWarm.verified).toBe('no')
  }

  test('holds in the chat it happened in: through idle time, more turns and a reload; only the person ends it', async () => {
    const { f, rt } = await chat({ sessionId: 'S-1', tokens: 300_000 })
    await fails(f, rt)
    const forks = f.kept.forks.length
    expect(said(rt).status).toBe('Paused in this chat: two refreshes sent in time found the cache gone. Turn it off and on to try again.')
    // One warning, not four: no "Stopped", no "No refresh planned: Paused", no clock time for a stop nobody knows.
    expect(said(rt).lines.filter(l => /[Pp]aused|[Ss]topped/.test(l))).toEqual([])
    f.live.forkRead = 300_000
    await turn(f, rt, 301_000, 300_000)
    await f.advance(2 * HOUR)
    expect(f.kept.forks).toHaveLength(forks)
    // The plugin loaded again in the same chat.
    const again = await chat({ on: f, sessionId: 'S-1', tokens: 300_000 })
    expect(again.rt.cache.state.keepWarm.verified).toBe('no')
    expect(said(again.rt).status).toBe('Paused in this chat: two refreshes sent in time found the cache gone. Turn it off and on to try again.')
    await turn(f, again.rt, 302_000, 301_000)
    await f.advance(2 * HOUR)
    expect(f.kept.forks).toHaveLength(forks)
    // Off and on: afresh, at once.
    again.rt.update(s => void (s.cache.keepWarm = false))
    expect(said(again.rt).status).toBe('Refreshes the cache before it lapses while you are away')
    again.rt.update(s => void (s.cache.keepWarm = true))
    expect(again.rt.cache.state.keepWarm.verified).toBe('unknown')
    await flush()
    expect(recordOf(f.kept.store['keepwarm.v1']).failures).toEqual([])
  })

  test('failed in two chats in a row, it stays paused in every later one and says so; a chat that proves it works forgets the failure', async () => {
    const one = await chat({ sessionId: 'S-1', tokens: 300_000 })
    await fails(one.f, one.rt)
    const { f } = one
    const two = await chat({ on: f, sessionId: 'S-2', tokens: 300_000 })
    expect(two.rt.cache.state.keepWarm.verified).toBe('unknown')
    await fails(f, two.rt)
    const three = await chat({ on: f, sessionId: 'S-3', tokens: 300_000 })
    f.live.forkRead = 300_000
    const forks = f.kept.forks.length
    await turn(f, three.rt, 300_000, 0)
    await f.advance(HOUR)
    expect(f.kept.forks).toHaveLength(forks)
    expect(three.rt.cache.state.keepWarm.verified).toBe('no')
    expect(said(three.rt).status).toBe('Paused: it failed in the last two chats. Turn it off and on to try again.')
    // Turned on again there, and proved by the conversation: the next failure is a first one.
    three.rt.update(s => void (s.cache.keepWarm = false))
    three.rt.update(s => void (s.cache.keepWarm = true))
    await turn(f, three.rt, 300_000, 300_000)
    await f.advance(70 * MIN)
    await turn(f, three.rt, 301_000, 300_000)
    expect(three.rt.cache.state.keepWarm.verified).toBe('yes')
    // Proved before, only the conversation's own request can fail it: a refresh read it all, and the next message, after the
    // expiry the refresh replaced and before the one it set, rebuilt it (the chat of 16 December, 21:51 and 22:03).
    const four = await chat({ on: f, sessionId: 'S-4', tokens: 733_341 })
    f.live.forkRead = 733_339
    await turn(f, four.rt, 733_341, 0)
    await f.advance(70 * MIN)
    await turn(f, four.rt, 756_821, 53_442)
    expect(four.rt.cache.state.keepWarm.verified).toBe('no')
    expect(said(four.rt).status).toBe('Paused in this chat: the cache was rebuilt though a refresh had kept it. Turn it off and on to try again.')
    expect(pausedWords(Views.paneOf(four.rt).cache)).toMatchObject({ isPaused: true, text: expect.stringMatching(/^Rebuilt \d+ tokens at \d\d:\d\d, before the refreshed expiry/) as never })
    await flush()
    expect(recordOf(f.kept.store['keepwarm.v1']).failures.map(x => x.sessionId)).toEqual(['S-4'])
    const five = await chat({ on: f, sessionId: 'S-5', tokens: 300_000 })
    expect(five.rt.cache.state.keepWarm.verified).toBe('unknown')
  })

  test('a context cleared (a handoff, /clear) is a new one: what paused in the old is not carried into it', async () => {
    const { f, rt } = await chat({ sessionId: 'S-1', tokens: 300_000 })
    await fails(f, rt)
    f.live.sessionId = 'S-2'
    await rt.onClassicSessionStart({ source: 'clear', sessionId: 'S-2' })
    expect(rt.cache.state.keepWarm.verified).toBe('unknown')
    f.live.forkRead = 300_000
    const at = await turn(f, rt, 60_000, 0)
    expect(rt.cache.plan.at).toBe(at + 50 * MIN)
  })

  test('Keep warm turned off stays off in a new chat, whatever happened before; a late timer of the old plan sends nothing', async () => {
    const { f, rt } = await chat({ store: { 'cache.v1': FAILED_LAST_NIGHT }, sessionId: 'S-1', patch: s => void (s.cache.keepWarm = false) })
    says(f, { ttl: '1h' })
    await turn(f, rt, 94_875, 0)
    await f.advance(2 * HOUR)
    expect(f.kept.forks).toEqual([])
    // On and off many times over, then off: no refresh; on at the end: exactly one at its time.
    const at = await turn(f, rt, 95_000, 94_873)
    for (let i = 0; i < 6; i++) rt.update(s => void (s.cache.keepWarm = i % 2 === 0))
    await f.advance(52 * MIN)
    expect(f.kept.forks).toEqual([])
    const back = await turn(f, rt, 95_100, 94_900)
    expect(back).toBeGreaterThan(at)
    for (let i = 0; i < 5; i++) rt.update(s => void (s.cache.keepWarm = i % 2 === 0))
    await f.advance(55 * MIN)
    expect(f.kept.forks).toEqual([back + 50 * MIN])
  })

  test('/cr cache and /cr diagnostics say what was decided and when, the lifetime and whose word it is', async () => {
    const { f, rt } = await chat({ store: { 'cache.v1': FAILED_LAST_NIGHT }, sessionId: 'S-new' })
    says(f, { ttl: '1h' })
    await turn(f, rt, 94_875, 0)
    await f.advance(51 * MIN)
    const text = diagnosticsText(rt)
    expect(text).toMatch(/\nKeep warm {8}on · cache lifetime 1 hour, as Claude Code reports it · next refresh \d\d:\d\d:\d\d\n/)
    expect(text).toContain('Keep warm decided (newest first)')
    expect(text).toMatch(/next refresh at \d\d:\d\d:\d\d/)
    expect(text).toContain('it paused itself in another chat; this one starts afresh')
    expect(cacheText(rt)).toContain('It paused itself in another chat')
  })
})

describe('the record of its pauses', () => {
  const at = (n: number): number => 1_000_000_000_000 + n * HOUR
  test('what is read from the store is checked; one entry a chat, two at most, none older than a week', () => {
    expect(recordOf(undefined)).toEqual({ v: 1, failures: [] })
    expect(recordOf({ v: 1, failures: [{ at: 'x' }, null, { at: 5, sessionId: 'a', reason: 3 }] })).toEqual({ v: 1, failures: [{ at: 5, sessionId: 'a', reason: null }] })
    let r: KeepWarmRecord = { v: 1, failures: [] }
    r = withFailure(r, { at: at(0), sessionId: 'a', reason: 'one' })
    r = withFailure(r, { at: at(1), sessionId: 'a', reason: 'again' })
    expect(r.failures.map(f => f.reason)).toEqual(['again'])
    r = withFailure(withFailure(r, { at: at(2), sessionId: 'b', reason: null }), { at: at(3), sessionId: 'c', reason: null })
    expect(r.failures.map(f => f.sessionId)).toEqual(['b', 'c'])
    expect(withFailure(r, { at: at(24 * 8), sessionId: 'd', reason: null }).failures.map(f => f.sessionId)).toEqual(['d'])
  })

  test('a pause is this chat’s, another’s, or the method’s', () => {
    const one: KeepWarmRecord = { v: 1, failures: [{ at: at(0), sessionId: 'a', reason: 'why' }] }
    expect(carriedFrom(one, { sessionId: 'a', now: at(1), verifiedAt: at(0) })).toEqual({ kind: 'here', at: at(0), reason: 'why' })
    expect(carriedFrom(one, { sessionId: 'b', now: at(1), verifiedAt: at(0) })).toEqual({ kind: 'elsewhere', at: at(0), reason: 'why' })
    const two = withFailure(one, { at: at(2), sessionId: 'b', reason: null })
    expect(carriedFrom(two, { sessionId: 'c', now: at(3), verifiedAt: at(2) })).toEqual({ kind: 'repeated', at: at(2), reason: null })
    // From 1.8, which kept no record: some chat before this one. A session without a name is no reason to call it this one's.
    expect(carriedFrom({ v: 1, failures: [] }, { sessionId: 'c', now: at(3), verifiedAt: at(2) })).toEqual({ kind: 'elsewhere', at: at(2), reason: null })
    expect(carriedFrom({ v: 1, failures: [{ at: at(0), sessionId: '', reason: null }] }, { sessionId: null, now: at(1), verifiedAt: null })).toMatchObject({ kind: 'elsewhere' })
  })
})

describe('a pause, on the page', () => {
  type Node = { type?: unknown; props?: Record<string, unknown>; children?: unknown[] }
  const isNode = (n: unknown): n is Node => typeof n === 'object' && n !== null && !Array.isArray(n)
  const textOf = (n: unknown): string => (typeof n === 'string' ? n : isNode(n) ? (n.children ?? []).map(textOf).join('') : '')
  /** The outermost Text that holds these words; null where none does. */
  const holding = (n: unknown, words: string): Node | null => {
    if (!isNode(n) || !textOf(n).includes(words)) return null
    if (n.type === 'Text') return n
    for (const c of n.children ?? []) {
      const found = holding(c, words)
      if (found !== null) return found
    }
    return null
  }
  const REBUILT = 'Rebuilt 703,377 tokens before the refreshed expiry'
  const failed = (sessionId: string, minutesAgo = 60) => ({ at: Date.now() - minutesAgo * MIN, sessionId, reason: REBUILT })
  const CASES = [
    { name: 'here', failures: [failed('session-1')], says: ['Paused in this chat: the cache was rebuilt though a refresh had kept it. Turn it off and on to try again.', `${REBUILT}.`], never: 'starts afresh' },
    { name: 'repeated', failures: [failed('S-1', 120), failed('S-2')], says: ['Paused: it failed in the last two chats. Turn it off and on to try again.'], never: 'starts afresh' },
    { name: 'elsewhere', failures: [failed('S-2')], says: ['It paused itself in another chat (', 'This one starts afresh.'], never: 'Paused' },
  ]

  for (const c of CASES) {
    test(`${c.name}: said once and whole on every surface, narrow and wide`, { timeoutMs: 30_000 }, async ($, on) => {
      const settings = classicSettings()
      settings.cache.keepWarm = true
      // A failure older than a week says nothing: the world's clock stands at the real time.
      const w = world(on, { settings, tokens: 300_000, now: Date.now() })
      w.store['cache.v1'] = { v: 1, ttl: '1h', ttlSource: 'engine', verified: 'no', verifiedAt: Date.now() - HOUR }
      w.store['keepwarm.v1'] = { v: 1, failures: c.failures }
      await $.session.start(SESSION)
      await w.clock.advance(300)
      for (const surface of ['terminal', 'vscode', 'mobile', 'desktop'] as const) {
        for (const columns of [40, 66, 160]) {
          const where = `${surface} ${columns}`
          const ui = await $.ui.mount({ plugin: 'project-sentinel', surface, component: 'Pane', requestId: 'control-room', props: { title: 'Control Room', isFocused: true, bodyColumns: columns, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} } })
          await go(ui, w, 'context', 'cache')
          const tree = await ui.drawn()
          const text = textOf(tree)
          for (const words of c.says) {
            expect(text.split(words).length - 1, `${where}: ${words}`).toBe(1)
            const line = holding(tree, words)
            expect(line, `${where}: ${words}`).not.toBeNull()
            expect(String(line?.props?.wrap ?? 'wrap'), `${where}: ${words}`).not.toMatch(/truncate/)
          }
          expect(text, where).not.toContain(c.never)
          expect(text, where).not.toMatch(/NaN|undefined|null/)
          await ui.unmount()
        }
      }
    })
  }
})
