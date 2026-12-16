import { describe, expect, test } from 'claude-code/testing'

import { STORE_ENTRIES } from '../hooks/constants'
import { handleCommand } from '../hooks/app/commands'
import { Runtime } from '../hooks/app/runtime'
import * as Views from '../hooks/app/views'
import { type Settings, classicSettings } from '../hooks/core/settings'
import { stagedOf } from '../hooks/features/cacheChange'
import { fakeHost, flush } from './fixtures/fake-host'

// The Cache Change Guard through the Runtime: nothing here sends a request; the "844k cache" is one synthetic answer.

const OPUS = 'claude-opus-5-5'
type Fake = ReturnType<typeof fakeHost>

async function load(f: Fake, source: 'startup' | 'resume' | 'reload'): Promise<Runtime> {
  const rt = new Runtime()
  rt.bind(f.host)
  if (source !== 'reload') await rt.onClassicSessionStart({ source, sessionId: f.live.sessionId })
  await rt.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
  await f.advance(200)
  return rt
}

/** A session whose cache holds `tokens`, warm; policies are rewritten on every change unless the test holds them. */
async function warm(patch: (s: Settings) => void = () => undefined, tokens = 844_000): Promise<{ rt: Runtime; f: Fake }> {
  const f = fakeHost()
  const s = classicSettings()
  s.cache.stablePolicies = false
  patch(s)
  f.kept.store['settings.v1'] = s
  f.kept.store['cache.v1'] = { v: 1, ttl: '1h', ttlSource: 'engine', verified: 'unknown', verifiedAt: null }
  const rt = await load(f, 'startup')
  rt.composeSection(null)
  await answer(rt, f, tokens)
  return { rt, f }
}

let n = 0
async function answer(rt: Runtime, f: Fake, tokens: number): Promise<void> {
  const turnId = `c${++n}`
  await rt.onTurnStart({ turnId, text: 'Go on.' })
  const e = { turnId, index: 0, model: OPUS, effort: 'high' as const, messageCount: 2 }
  rt.stepRequest(e)
  rt.stepResponse(e, { turnId, index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { input_tokens: 0, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: tokens, model: OPUS } })
  await rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: 'done' })
  await f.advance(10)
}

async function clear(rt: Runtime, f: Fake, id = 'S2'): Promise<void> {
  f.live.sessionId = id
  await rt.onClassicSessionStart({ source: 'clear', sessionId: id })
  await f.advance(200)
}

const run = async (rt: Runtime, args: string) => ((await handleCommand(rt, args)) as { text: string }).text
const staged = (f: Fake) => stagedOf(f.kept.store[STORE_ENTRIES.staged])

describe('a change that would rewrite a large warm cache', () => {
  test('asked from the panel, the question is brought into view: by its key in the terminal, as the top of the page on Claude Desktop, which does not know that key', async () => {
    const { rt, f } = await warm()
    const ask = async (): Promise<void> => {
      expect(rt.requestFromPanel(d => void (d.frontier.enabled = true))).toBe('asking')
      await f.advance(5000)
      rt.changes.cancel()
    }
    await ask()
    expect(f.kept.scrolledTo).toEqual(['callout-change'])
    expect(f.kept.scrolledToTop).toBe(0)
    f.live.surfaces = ['desktop']
    f.live.paneRefusals = ['no element of its own is drawn under that key']
    await ask()
    expect(f.kept.scrolledTo).toEqual(['callout-change'])
    expect(f.kept.scrolledToTop).toBe(1)
  })

  test('it is asked about once, whole; staged, it applies at the fresh context before its first request, exactly once', async () => {
    const { rt, f } = await warm()
    expect(await run(rt, 'frontier on')).toContain('Not applied yet: Frontier Max: Off → On')
    expect(rt.settings.frontier.enabled).toBe(false)
    const alert = Views.hudOf(rt).alert
    expect(alert).toMatchObject({ kind: 'change', tone: 'warn' })
    expect(alert?.text).toContain('844k cached tokens')
    // The panel shows it instead of the status bar when it is open.
    rt.ui.isPaneOpen = true
    expect(Views.hudOf(rt).alert).toBeNull()
    expect(Views.paneOf(rt).change.asking).toMatchObject({ items: [{ label: 'Frontier Max', impact: 'confirmed' }], tokens: 844_000 })

    expect(await run(rt, 'change later')).toBe('Waits for the next fresh context: Frontier Max: Off → On.')
    await flush()
    expect(staged(f)?.items.map(i => i.patch)).toEqual([{ path: 'frontier.enabled', value: true }])
    expect(rt.composeSection(null)?.text ?? '').not.toContain('## Frontier Max')
    // The same change again is not asked about again.
    expect(await run(rt, 'frontier on')).toContain('Waits for the next fresh context')
    expect(rt.changes.asking).toBeNull()

    await clear(rt, f)
    expect(rt.settings.frontier.enabled).toBe(true)
    expect(rt.composeSection(null)?.text).toContain('## Frontier Max')
    expect(staged(f)).toBeNull()
    // Claude's first request carries it already: no note says "the user changed settings".
    expect(rt.notesBox.kinds()).toEqual([])
    expect(Views.paneOf(rt).change).toMatchObject({ staged: null, last: { applied: ['Frontier Max: Off → On'], failed: [] } })
    await run(rt, 'frontier off')
    await clear(rt, f, 'S3')
    expect(rt.settings.frontier.enabled).toBe(false)
  })

  test('a profile is one question: what costs nothing applies, the rest waits; cancel changes nothing at all', async () => {
    const { rt, f } = await warm()
    const before = JSON.stringify(rt.settings)
    expect(rt.applyProfileById('release-qa')).toBe('asking')
    expect(JSON.stringify(rt.settings)).toBe(before)
    expect(await run(rt, 'change cancel')).toContain('Nothing was changed')
    expect(JSON.stringify(rt.settings)).toBe(before)

    rt.applyProfileById('release-qa')
    rt.changes.later()
    // Permissions and the lazy-exit guard restrict and cost the cache nothing: in force now. The policy waits.
    expect(rt.settings).toMatchObject({ profile: 'release-qa', permissions: { push: 'ask', dangerous: 'deny' }, guard: { enabled: true }, qa: { enabled: false } })
    expect(Views.profileOf(rt).isModified).toBe(true)
    await clear(rt, f)
    expect(rt.settings.qa.enabled).toBe(true)
    expect(Views.profileOf(rt)).toMatchObject({ id: 'release-qa', isModified: false })
  })

  test('now applies it all; a second change joins the question, and one that takes the first back ends it', async () => {
    const { rt } = await warm()
    await run(rt, 'frontier on')
    await run(rt, 'qa on')
    expect(rt.changes.asking?.items.map(i => i.patch.path).sort()).toEqual(['frontier.enabled', 'qa.enabled'])
    expect(await run(rt, 'change now')).toContain('Applied')
    expect(rt.settings).toMatchObject({ frontier: { enabled: true }, qa: { enabled: true } })
    rt.request(s => void (s.qa.enabled = !s.qa.enabled))
    expect(rt.changes.asking).not.toBeNull()
    rt.request(s => void (s.qa.enabled = !s.qa.enabled))
    expect(rt.changes.asking).toBeNull()
    expect(rt.settings.qa.enabled).toBe(true)
  })

  test('a small, cold or held cache is never asked about', async () => {
    const small = await warm(undefined, 30_000)
    expect(small.rt.request(s => void (s.frontier.enabled = true))).toBe('applied')
    const cold = await warm()
    await cold.f.advance(3 * 3_600_000)
    expect(cold.rt.request(s => void (s.frontier.enabled = true))).toBe('applied')
    const held = await warm(s => void (s.cache.stablePolicies = true))
    expect(held.rt.request(s => void (s.frontier.enabled = true))).toBe('applied')
    // Held: Claude hears of it as a note, and the cached section stays.
    expect(held.rt.notesBox.kinds()).toContain('policies')
    // Letting the held section go is the rebuild, so that is asked about.
    expect(held.rt.request(s => void (s.cache.stablePolicies = false))).toBe('asking')
    expect(held.rt.changes.asking?.items[0]).toMatchObject({ impact: 'confirmed' })
  })

  test('a display choice, a permission or a limit never waits, even over a warm cache', async () => {
    const { rt } = await warm()
    for (const change of [(s: Settings) => void (s.permissions.push = 'deny'), (s: Settings) => void (s.focus.enabled = false), (s: Settings) => void (s.autopilot.waitMinutes = 5)]) expect(rt.request(change)).toBe('applied')
    expect(rt.settings.permissions.push).toBe('deny')
  })

  test('a tool Claude Code lists already adds nothing when turned on again', async () => {
    const { rt } = await warm()
    expect(rt.decisionsTool).not.toBeNull()
    expect(rt.request(s => void (s.ops.decisions = false))).toBe('applied')
    expect(rt.request(s => void (s.ops.decisions = true))).toBe('applied')
    const without = await warm(s => void (s.ops.decisions = false))
    expect(without.rt.request(s => void (s.ops.decisions = true))).toBe('asking')
  })

  test('staged changes outlive a reload, wait through a resume, and go with the next session that starts fresh; a newer choice wins', async () => {
    const { rt, f } = await warm()
    await run(rt, 'frontier on')
    await run(rt, 'change later')
    await f.advance(2000)
    const reloaded = await load(f, 'reload')
    expect(reloaded.settings.frontier.enabled).toBe(false)
    expect(reloaded.changes.staged?.items).toHaveLength(1)
    const resumed = await load(f, 'resume')
    expect(resumed.settings.frontier.enabled).toBe(false)
    f.live.sessionId = 'S9'
    const fresh = await load(f, 'startup')
    expect(fresh.settings.frontier.enabled).toBe(true)
    expect(staged(f)).toBeNull()
    // The resumed session heard nothing of it: at its own boundary it looks again, and finds it gone.
    await clear(resumed, f, 'S10')
    expect(resumed.settings.frontier.enabled).toBe(false)

    const other = await warm()
    await run(other.rt, 'frontier on')
    await run(other.rt, 'change later')
    other.rt.cache.resetForContext()
    expect(other.rt.request(s => void (s.frontier.enabled = false))).toBe('applied')
    expect(await run(other.rt, 'change')).toContain('Frontier Max')
    expect(other.rt.request(s => void (s.frontier.enabled = true))).toBe('applied')
    expect(await run(other.rt, 'change')).toBe('No change waits.')
  })
})

describe('Claude Code’s own cache reading', () => {
  test('it is shown beside the derived one, says whether they agree, and never reaches Keep warm', async () => {
    const { rt, f } = await warm(s => void (s.cache.keepWarm = true))
    const plan = JSON.stringify(rt.cache.plan)
    const reading = (isWarm: boolean) => ({ ...f.live.usage, promptCache: { isWarm, expiresAt: f.now() + 60_000, ttl: '1h', lastMissCauses: ['tools_changed'], recacheTokens: 844_000 } }) as never
    f.live.usage = reading(true)
    await rt.refreshUsage()
    expect(Views.paneOf(rt).cache.native).toMatchObject({ isWarm: true, agrees: true, recacheTokens: 844_000, causes: ['the tool definitions changed'] })
    f.live.usage = reading(false)
    await rt.refreshUsage()
    expect(Views.paneOf(rt).cache.native).toMatchObject({ isWarm: false, agrees: false })
    rt.cache.schedule()
    expect(JSON.stringify(rt.cache.plan)).toBe(plan)
    await clear(rt, f)
    expect(Views.paneOf(rt).cache.native).toBeNull()
  })
})

describe('small model checks', () => {
  const asks = (rt: Runtime) => rt.run?.aux?.calls ?? 0

  test('turned off, none is made; past the run’s allowance the rules decide, and the count carries across a handoff', async () => {
    const off = await warm(s => void (s.supervisor.calls = 'off'))
    expect(off.rt.mayAskModel('early-stop', 'x')).toBe(false)
    expect(asks(off.rt)).toBe(0)
    const { rt, f } = await warm(s => void (s.supervisor.perRun = 2))
    expect(rt.mayAskModel('early-stop', 'one')).toBe(true)
    await clear(rt, f)
    expect(rt.mayAskModel('background-task', 'two')).toBe(true)
    expect(rt.mayAskModel('early-stop', 'three')).toBe(false)
    expect(rt.run?.aux).toMatchObject({ calls: 2, recent: [{ purpose: 'early-stop' }, { purpose: 'background-task' }] })
  })

  test('an unclear early stop asks nothing with the checks off', async () => {
    let asked = 0
    const { rt, f } = await warm(s => {
      s.guard.enabled = true
      s.supervisor.calls = 'off'
    })
    f.host.classify = async () => {
      asked += 1
      return 'premature'
    }
    await rt.onTurnStart({ turnId: 'g1', text: 'Implement the parser, the printer and the tests for both of them.' })
    await rt.beforeTool('Edit', { file_path: '/work/a.ts' }, 'e1', undefined)
    rt.afterTool('Edit', { file_path: '/work/a.ts' }, 'e1', { result: {} } as never)
    await rt.onStop({ stopHookActive: false, lastMessage: 'I have made a start on the parser. The printer could come next.', background: [], wakeups: [], permissionMode: undefined })
    expect(asked).toBe(0)
  })
})

describe('tools worth loading early', () => {
  test('a fresh context after a handoff is told which tools rebuilt the cache here when loaded late', async () => {
    const { rt, f } = await warm(s => void (s.autopilot.enabled = true))
    rt.historian.loads = { 'mcp__computer-use__zoom': { loads: 7, rebuilt: 7, at: 1 }, WebFetch: { loads: 9, rebuilt: 0, at: 1 } }
    rt.autopilot = { ...rt.autopilot, state: 'clearing' }
    await clear(rt, f)
    const notes = rt.takeFreshContext() ?? ''
    expect(notes).toContain('mcp__computer-use__zoom')
    expect(notes).not.toContain('WebFetch')
  })
})
