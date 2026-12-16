import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { STORE_ENTRIES } from '../hooks/constants'
import { Runtime } from '../hooks/app/runtime'
import * as Views from '../hooks/app/views'
import { classicSettings, defaultSettings, type Settings } from '../hooks/core/settings'
import * as E from '../hooks/features/extensions'
import { projectKey } from '../hooks/features/history'
import { BREAKDOWN, installed, worldWith } from './fixtures/extensions'
import { fakeHost, flush } from './fixtures/fake-host'
import { projectRecord } from './fixtures/history'
import { go } from './fixtures/pane'
import { SESSION } from './fixtures/world'

// Extensions at work: the person's choices, when each comes into force, and Claude Code's three questions answered with
// them. What is installed is a made-up machine's (fixtures/extensions.ts); the warm cache is one synthetic answer.

const OPUS = 'claude-opus-5-5'
const KEY = `${STORE_ENTRIES.extensionsPrefix}${projectKey('/work')}`
type Fake = ReturnType<typeof fakeHost>

async function load(f: Fake, source: 'startup' | 'reload' = 'startup'): Promise<Runtime> {
  const rt = new Runtime()
  rt.bind(f.host)
  if (source !== 'reload') await rt.onClassicSessionStart({ source, sessionId: f.live.sessionId })
  await rt.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
  await f.advance(200)
  return rt
}

/** A machine with the extensions installed, and settings as a test wants them. */
function machine(patch: (s: Settings) => void = () => undefined, version?: string): Fake {
  const f = fakeHost()
  installed(f, version)
  const s = classicSettings()
  patch(s)
  f.kept.store['settings.v1'] = s
  f.kept.store['cache.v1'] = { v: 1, ttl: '1h', ttlSource: 'engine', verified: 'unknown', verifiedAt: null }
  return f
}

let n = 0
/** One turn of one request that leaves `tokens` in a warm cache. */
async function answer(rt: Runtime, f: Fake, tokens: number): Promise<void> {
  const turnId = `x${++n}`
  await rt.onTurnStart({ turnId, text: 'Go on.' })
  const e = { turnId, index: 0, model: OPUS, effort: 'high' as const, messageCount: 2 }
  rt.stepRequest(e)
  rt.stepResponse(e, { turnId, index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: { input_tokens: 0, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: tokens, model: OPUS } })
  await rt.onTurnComplete({ agentId: undefined, reason: 'answer', answer: 'done' })
  await f.advance(10)
}

async function started(tokens: number | null, patch?: (s: Settings) => void, version?: string): Promise<{ rt: Runtime; f: Fake }> {
  const f = machine(patch, version)
  const rt = await load(f)
  if (tokens !== null) await answer(rt, f, tokens)
  await rt.extensions.refresh()
  await f.advance(10)
  return { rt, f }
}

async function clear(rt: Runtime, f: Fake, id: string): Promise<void> {
  f.live.sessionId = id
  await rt.onClassicSessionStart({ source: 'clear', sessionId: id })
  await f.advance(200)
}

const say = async (rt: Runtime, args: string): Promise<string> => ((await rt.runCommand(args)) as { text: string }).text
const GITHUB = 'mcp__github__get_issue'
const isHidden = (rt: Runtime, tool = GITHUB) => rt.extensions.offer(tool, 'list', null)?.hasOwnProperty('isOffered') === true
const LISTING = ['The following skills are available for use with the Skill tool:', '', '- notes: Takes notes.', '- review: Reviews a change.', 'It says what it found: in two lines.', '- easel:chart: Draws a chart.', '', 'This list is shortened.'].join('\n')
/** How a skill is listed for the main conversation now: with its description, by name, or not at all. */
const listed = (rt: Runtime, name = 'review'): 'whole' | 'name' | 'none' => {
  const text = rt.extensions.listing(LISTING, false)
  return text.includes(`- ${name}: `) ? 'whole' : text.split('\n').includes(`- ${name}`) ? 'name' : 'none'
}
const stored = (f: Fake) => f.kept.store[KEY] as { off: string[]; light: string[]; held: string[]; pack: string | null; active: { session: string; choices: E.Choices }[]; dismissed: string[] }

// ---------------------------------------------------------------------------
// When a choice comes into force

describe('a choice and the cache', () => {
  test('with a large warm cache it waits, and the fresh context has it before its first request', async () => {
    const { rt, f } = await started(400_000)
    expect(await say(rt, 'extensions hide github')).toBe('github server hidden from Claude: with the next fresh context. Now would write 400k cached tokens again.')
    expect(isHidden(rt)).toBe(false)
    expect(f.kept.offersAsked).toBe(0)
    await flush()
    expect(stored(f)).toMatchObject({ off: ['mcp:github'], active: [{ session: 'S1' }] })
    const view = Views.extensionsOf(rt)
    expect(view.pending).toMatchObject({ items: [{ id: 'mcp:github', from: 'Auto', to: 'Off' }], tokens: 400_000 })
    expect(view.servers.find(s => s.id === 'mcp:github')?.visibility).toBe('off')

    await clear(rt, f, 'S2')
    expect(isHidden(rt)).toBe(true)
    expect(rt.extensions.offer(GITHUB, 'list', null)).toEqual({ isOffered: false })
    expect(rt.extensions.offer(GITHUB, 'call', null)).toEqual({ isOffered: false })
    expect(rt.extensions.pending()).toEqual([])
    expect(f.kept.offersAsked).toBe(1)
    expect(rt.journal.list().map(e => e.title)).toContain('An extension choice took effect')
    // The context that ended keeps its own list, should it be resumed, beside the new one's.
    expect(stored(f).active.map(a => [a.session, a.choices.off])).toEqual([['S1', []], ['S2', ['mcp:github']]])
    // Nothing waits any more, so the next fresh context has nothing to say.
    await clear(rt, f, 'S3')
    expect(rt.journal.list().filter(e => e.title === 'An extension choice took effect')).toHaveLength(1)
  })

  test('with a small cache or none it is in force from the next request', async () => {
    for (const tokens of [null, 20_000]) {
      const { rt, f } = await started(tokens)
      expect(rt.extensions.set('skill:review', 'light')).toBe('/review listed by name only: in force from the next request.')
      expect(listed(rt)).toBe('name')
      // Only the question it answers is asked again.
      expect([f.kept.listingsAsked, f.kept.offersAsked]).toEqual([1, 0])
      expect(rt.extensions.set('tool:WebSearch', 'off')).toContain('in force from the next request')
      expect([f.kept.listingsAsked, f.kept.offersAsked]).toEqual([1, 1])
      await flush()
      expect(stored(f)).toMatchObject({ light: ['skill:review'], active: [{ session: 'S1' }] })
    }
  })

  test('now: the next list is sent at once, once; drop: what this context has stays', async () => {
    const { rt, f } = await started(400_000)
    rt.extensions.set('mcp:github', 'off')
    rt.extensions.set('skill:review', 'off')
    expect(await say(rt, 'extensions now')).toBe('In force from the next request: github server off, /review off.')
    expect(rt.extensions.offer(GITHUB, 'list', null)).toEqual({ isOffered: false, breakPromptCache: true })
    expect(rt.extensions.offer('WebSearch', 'list', null)).toEqual({ breakPromptCache: true })
    // A call, or an agent's own list, breaks nothing.
    expect(rt.extensions.offer(GITHUB, 'call', null)).toEqual({ isOffered: false })
    expect(rt.extensions.offer('WebSearch', 'list', { id: 'a', type: 'Explore' })).toBeNull()
    await answer(rt, f, 400_000)
    expect(rt.extensions.offer('WebSearch', 'list', null)).toBeNull()
    expect(await say(rt, 'extensions now')).toBe('No extension choice waits.')

    rt.extensions.set('tool:WebSearch', 'off')
    rt.extensions.pin('skill:notes', true)
    expect(await say(rt, 'extensions drop')).toContain('Dropped')
    await flush()
    expect(rt.extensions.pending()).toEqual([])
    expect(isHidden(rt, 'WebSearch')).toBe(false)
    // What it did not argue with stays: the pin.
    expect(stored(f)).toMatchObject({ off: ['mcp:github', 'skill:review'], pinned: ['skill:notes'] })
  })

  test('tools that wait to be loaded are no part of the prompt: hidden or back at once, and the cache is kept', async () => {
    const { rt, f } = await started(400_000)
    expect(await say(rt, 'extensions hide NotebookEdit')).toBe('NotebookEdit hidden from Claude: in force from the next request, and the cache is kept.')
    expect(rt.extensions.offer('NotebookEdit', 'list', null)).toEqual({ isOffered: false, breakPromptCache: true })
    expect(rt.extensions.pending()).toEqual([])
    await answer(rt, f, 400_000)
    expect(rt.extensions.offer('NotebookEdit', 'list', null)).toEqual({ isOffered: false })
    // What else waits goes on waiting.
    rt.extensions.set('skill:review', 'off')
    expect(rt.extensions.set('tool:NotebookEdit', 'auto')).toContain('and the cache is kept')
    expect(rt.extensions.pending().map(p => p.id)).toEqual(['skill:review'])
    expect(isHidden(rt, 'NotebookEdit')).toBe(false)
    expect(listed(rt)).toBe('whole')
    // A pack with some of each says how many wait.
    rt.extensions.set('skill:review', 'auto')
    f.live.usage = { ...f.live.usage, context: { ...f.live.usage.context, breakdown: { ...BREAKDOWN, mcpTools: BREAKDOWN.mcpTools.map(t => ({ ...t, isLoaded: false })) } as never } }
    await rt.extensions.refresh()
    expect(await say(rt, 'pack minimal')).toBe('The Minimal coding pack: 4 extensions differ: 2 in force from the next request, 2 with the next fresh context. Now would write 400k cached tokens again.')
    expect(isHidden(rt)).toBe(true)
    expect(listed(rt)).toBe('whole')
    // Hidden, its tools are in no list any more: that they wait to be loaded is remembered.
    f.live.usage = { ...f.live.usage, context: { ...f.live.usage.context, breakdown: { ...BREAKDOWN, mcpTools: [] } as never } }
    await rt.extensions.refresh()
    expect(rt.extensions.set('mcp:github', 'auto')).toContain('in force from the next request, and the cache is kept')
  })

  test('choosing back what waits leaves nothing waiting, and nothing is asked again', async () => {
    const { rt, f } = await started(400_000)
    rt.extensions.set('mcp:github', 'off')
    expect(rt.extensions.set('mcp:github', 'auto')).toBe('github server offered as Claude Code does.')
    expect(rt.extensions.pending()).toEqual([])
    expect(f.kept.offersAsked).toBe(0)
  })

  test('a limit on agents, a pin and a held server cost this context nothing, so they are said without a wait', async () => {
    const { rt, f } = await started(400_000)
    rt.extensions.set('skill:review', 'off')
    expect(rt.extensions.limitAgents('explore', 'mcp:github', true)).toBe('github server kept from explore agents.')
    expect(rt.extensions.pin('skill:notes', true)).toContain('pinned')
    expect(rt.extensions.hold('mcp:github', true)).toBe('github server is not connected from the next session on.')
    expect(rt.extensions.pending().map(p => p.id)).toEqual(['skill:review'])
    // An agent of that kind loses it at once; another kind, and the main conversation, keep it.
    expect(rt.extensions.offer(GITHUB, 'list', { id: 'a1', type: 'Explore' })).toEqual({ isOffered: false })
    expect(rt.extensions.offer(GITHUB, 'list', { id: 'a2', type: 'code-reviewer' })).toBeNull()
    expect(rt.extensions.offer(GITHUB, 'list', null)).toBeNull()
    await flush()
    expect(stored(f)).toMatchObject({ held: ['mcp:github'] })
  })
})

// ---------------------------------------------------------------------------
// Sessions, reloads, versions

describe('who has which choices', () => {
  test('a reload in the same session keeps what its context was given; a session that starts later has them all', async () => {
    const { rt, f } = await started(400_000)
    rt.extensions.set('mcp:github', 'off')
    await flush()
    const again = await load(f, 'reload')
    expect(isHidden(again)).toBe(false)
    expect(again.extensions.pending().map(p => p.id)).toEqual(['mcp:github'])
    f.live.sessionId = 'S9'
    const other = await load(f)
    expect(isHidden(other)).toBe(true)
    expect(other.extensions.pending()).toEqual([])
    expect(stored(f).active.map(a => a.session)).toEqual(['S1'])
  })

  test('two sessions of one project: each choice joins the other’s, and neither puts an old copy back', async () => {
    const f = machine()
    const a = await load(f)
    f.live.sessionId = 'S2'
    const b = await load(f)
    a.extensions.set('mcp:github', 'off')
    await flush()
    b.extensions.set('skill:review', 'light')
    await flush()
    expect(stored(f)).toMatchObject({ off: ['mcp:github'], light: ['skill:review'] })
    // The first one's next fresh context takes what the second chose, and writes nothing of its own over it.
    await clear(a, f, 'S3')
    expect(listed(a)).toBe('name')
    expect(stored(f)).toMatchObject({ off: ['mcp:github'], light: ['skill:review'] })
    // A write of another session that lands between this one's read and its write is joined, not lost.
    f.live.storeRaces.push(raw => ({ ...(raw as object), manual: ['skill:notes'] }))
    a.extensions.set('tool:WebSearch', 'off')
    await flush()
    expect(stored(f)).toMatchObject({ off: ['mcp:github', 'tool:WebSearch'], light: ['skill:review'], manual: ['skill:notes'] })
    expect(a.extensions.desired.manual).toEqual(['skill:notes'])
  })

  test('the first question Claude Code asks is answered from the store alone, before the session started', async () => {
    const f = machine()
    f.kept.store[KEY] = { ...E.emptyChoices(), held: ['mcp:github'], off: ['skill:review'], light: ['skill:notes'] }
    const rt = new Runtime()
    await rt.extensions.ready(f.host)
    expect(rt.extensions.mayConnect('github')).toBe(false)
    expect(rt.extensions.mayConnect('corp')).toBe(true)
    expect(rt.extensions.overlay({}, true)).toEqual({ skillOverrides: { review: 'off' } } as never)
    expect([listed(rt), listed(rt, 'notes')]).toEqual(['none', 'name'])
    // Then the session goes on: the server shows as held by the person, and can be connected on their press.
    rt.bind(f.host)
    await rt.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
    await rt.extensions.refresh()
    expect(Views.extensionsOf(rt).servers.find(s => s.id === 'mcp:github')).toMatchObject({ state: 'held', isHeldNext: true })
    f.live.connects = false
    expect(await rt.extensions.connect('mcp:github')).toBe('github did not connect: not resolved.')
    f.live.connects = true
    expect(await rt.extensions.connect('mcp:github')).toBe('github is connected.')
    expect(Views.extensionsOf(rt).servers.find(s => s.id === 'mcp:github')).toMatchObject({ state: 'connected', isHeldNext: true })
  })

  test('a skill off when the session started comes back with the next one, and that is said', async () => {
    const f = machine()
    f.kept.store[KEY] = { ...E.emptyChoices(), off: ['skill:review'] }
    const rt = new Runtime()
    await rt.extensions.ready(f.host)
    rt.extensions.overlay({}, true)
    rt.bind(f.host)
    await rt.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
    // Claude Code lists it no more; the row is kept for the choice.
    f.live.usage = { ...f.live.usage, context: { ...f.live.usage.context, breakdown: { categories: [], mcpTools: [], skills: { skillFrontmatter: [] } } as never } }
    await rt.extensions.refresh()
    const row = () => Views.extensionsOf(rt).skills.find(s => s.id === 'skill:review')
    expect(row()).toMatchObject({ visibility: 'off', note: null })
    expect(rt.extensions.set('skill:review', 'auto')).toBe('/review offered as Claude Code does, from the next session on: Claude Code left it out when this one started.')
    expect(rt.extensions.pending()).toEqual([])
    expect(row()).toMatchObject({ visibility: 'auto', note: E.BACK_LATER })
    await rt.extensions.refresh()
    expect(row()).toMatchObject({ visibility: 'auto', note: E.BACK_LATER })
    // Off and back on within one session needs no new one: only the list is narrowed then.
    rt.extensions.set('skill:notes', 'off')
    expect(listed(rt, 'notes')).toBe('none')
    rt.extensions.set('skill:notes', 'auto')
    expect(listed(rt, 'notes')).toBe('whole')
  })

  test('Claude’s own call to a skill it was not offered is refused in words; the person’s choice for agents holds at once', async () => {
    const { rt } = await started(400_000)
    expect(await rt.beforeTool('Skill', { skill: 'review' }, 'c1', undefined)).toBeNull()
    rt.extensions.set('skill:review', 'manual')
    // This context was given it and still has it; an agent starts fresh.
    expect(await rt.beforeTool('Skill', { skill: 'review' }, 'c2', undefined)).toBeNull()
    expect(await rt.beforeTool('Skill', { skill: 'review' }, 'c3', 'a1')).toContain('the person keeps it for themselves')
    rt.extensions.now()
    expect(await rt.beforeTool('Skill', { skill: '/review' }, 'c4', undefined)).toContain('not open to Claude in this project')
    expect(await rt.beforeTool('Skill', { skill: 'notes' }, 'c5', undefined)).toBeNull()
    expect(rt.activity.items.find(i => i.id === 'c4')).toMatchObject({ status: 'denied' })
  })

  test('an engine that does not honour a choice is not offered it, and its answers stay Claude Code’s own', async () => {
    const { rt } = await started(null, undefined, '2.1.292')
    expect(Views.extensionsOf(rt).can).toEqual({ skills: true, servers: false, tools: false })
    expect(await say(rt, 'extensions hide github')).toBe('This Claude Code does not honour that choice: it needs 2.1.331 or newer.')
    expect(await say(rt, 'extensions hold github')).toContain('2.1.323')
    expect(rt.extensions.recommendations()).toEqual([])
    expect(rt.extensions.desired).toEqual(E.emptyChoices())
    // A pack covers what this version honours: skills.
    expect(rt.extensions.plan('minimal')!.diff.map(d => [d.id, d.to])).toEqual([['skill:review', 'Manual'], ['skill:notes', 'Manual']])
    expect(await say(rt, 'extensions light review')).toContain('in force from the next request')
    const settings = { a: 1 }
    expect(rt.extensions.overlay(settings, true)).toBe(settings)
  })

  test('a managed entry, a plugin’s skill and an unknown name are refused in words', async () => {
    const { rt } = await started(null)
    expect(await say(rt, 'extensions hide corp')).toBe('corp is set by your organization.')
    expect(await say(rt, 'extensions hide easel:chart')).toContain('comes with its plugin')
    expect(await say(rt, 'extensions hide nothing-like-it')).toContain('lists no server, skill or tool named')
    expect(await say(rt, 'extensions hold review')).toBe('Only a server can be held.')
    expect(await say(rt, 'extensions light github')).toContain('light and manual are for skills')
    expect(await say(rt, 'extensions wobble github')).toContain('Usage:')
    expect(rt.extensions.desired).toEqual(E.emptyChoices())
    const list = await say(rt, 'extensions')
    for (const expected of ['3 servers, 3 skills, 2 plugins', 'github', 'claude.ai Gmail', '/review', 'waits for a sign-in']) expect(list).toContain(expected)
  })
})

// ---------------------------------------------------------------------------
// Packs, suggestions, Automatic

/** A project counted in enough contexts for "not used here" to mean something. */
function counted(f: Fake): void {
  const record = projectRecord(Date.now(), 'old', '/work')
  f.kept.store[`${STORE_ENTRIES.historyPrefix}${record.key}`] = record.packed
}

describe('packs and Smart Extensions', () => {
  test('a pack’s changes are shown first, then taken; undo takes back the pack alone, not what was chosen since', async () => {
    const { rt, f } = await started(null)
    rt.extensions.pin('skill:notes', true)
    rt.ui.extensions.pack = 'minimal'
    expect(Views.extensionsOf(rt).preview!.diff.map(d => d.id).sort()).toEqual(['mcp:claude_ai_Gmail', 'mcp:github', 'skill:review'])
    expect(rt.extensions.desired.off).toEqual([])
    expect(await say(rt, 'pack minimal')).toContain('The Minimal coding pack: 3 extensions differ')
    expect(isHidden(rt)).toBe(true)
    // A skill it takes from Claude stays the person's to call.
    expect(rt.extensions.desired).toMatchObject({ manual: ['skill:review'] })
    // Your organization's server is not the pack's to hide.
    expect(isHidden(rt, 'mcp__corp__lookup')).toBe(false)
    expect((await rt.checkpoints.take('manual', 'a look'))!.setup.pack).toBe('minimal')
    rt.extensions.set('mcp:github', 'auto')
    rt.extensions.set('tool:WebSearch', 'off')
    expect(await say(rt, 'extensions undo')).toContain('Taken back: the Minimal coding pack')
    expect(rt.extensions.desired).toMatchObject({ off: ['tool:WebSearch'], pinned: ['skill:notes'], pack: null })
    expect(await say(rt, 'extensions undo')).toBe('There is nothing to take back.')
    await flush()
    expect(stored(f)).toMatchObject({ off: ['tool:WebSearch'], before: null })
  })

  test('a pack of one’s own: saved, used, deleted; a built-in name is refused', async () => {
    const { rt, f } = await started(null)
    rt.extensions.set('mcp:github', 'off')
    expect(await say(rt, 'pack save Night work')).toBe('Pack “Night work” saved: 1 extension hidden.')
    expect(await say(rt, 'pack save frontend')).toContain('is a built-in pack')
    expect(await say(rt, 'pack save ???')).toContain('no letter or digit')
    expect(await say(rt, 'pack everything')).toContain('1 extension differs')
    expect(isHidden(rt)).toBe(false)
    expect(await say(rt, 'pack night work')).toContain('1 extension differs')
    expect(isHidden(rt)).toBe(true)
    expect(Views.extensionsOf(rt).packs.find(p => p.id === 'night-work')).toMatchObject({ isActive: true, isCustom: true })
    rt.extensions.deletePack('night-work')
    await flush()
    expect(stored(f)).toMatchObject({ off: ['mcp:github'], pack: null })
    expect(await say(rt, 'pack night work')).toContain('There is no pack')
  })

  test('a suggestion goes once it is taken or refused, at once and for later sessions', async () => {
    const f = machine()
    counted(f)
    const rt = await load(f)
    await rt.extensions.refresh()
    const ids = (of: Runtime) => of.extensions.recommendations().map(r => r.id)
    expect(ids(rt)).toEqual(['hide:mcp:github', 'fix:mcp:claude_ai_Gmail', 'light:skill:review'])
    rt.extensions.take('hide:mcp:github')
    expect(ids(rt)).toEqual(['fix:mcp:claude_ai_Gmail', 'light:skill:review'])
    expect(rt.extensions.take('fix:mcp:claude_ai_Gmail')).toBe('claude_ai_Gmail server is not connected from the next session on.')
    expect(ids(rt)).toEqual(['light:skill:review'])
    rt.extensions.dismiss('light:skill:review')
    expect(ids(rt)).toEqual([])
    await flush()
    f.live.sessionId = 'S2'
    const later = await load(f)
    await later.extensions.refresh()
    expect(ids(later)).toEqual([])
    // Shown again by hand: the person has decided, so it is not suggested again.
    later.extensions.set('mcp:github', 'auto')
    await flush()
    expect(ids(later)).toEqual([])
    expect(later.extensions.take('hide:mcp:github')).toBe('That suggestion is gone.')
  })

  test('Automatic hides what was never used at a fresh context, says so, and what is taken back stays back', async () => {
    const f = machine(s => void (s.extensions.smart = 'auto'))
    counted(f)
    // The session starts fresh: unused ones are hidden before its first request.
    const rt = await load(f)
    await f.advance(2_000)
    expect(isHidden(rt)).toBe(true)
    expect(listed(rt)).toBe('name')
    expect(f.kept.toasts.some(t => t.includes('Smart Extensions: Hide github in this project'))).toBe(true)
    // It never holds a server by itself.
    expect(rt.extensions.desired.held).toEqual([])
    expect(Views.extensionsOf(rt).undo!.what).toContain('Automatic: Hide github')
    // A reload still knows how to take it back.
    const again = await load(f, 'reload')
    expect(again.extensions.undo()).toContain('Taken back: Automatic')
    expect(isHidden(again)).toBe(false)
    await clear(again, f, 'S2')
    expect(isHidden(again)).toBe(false)
    expect(again.extensions.desired.off).toEqual([])
  })

  test('Manual suggests nothing and reads nothing by itself; a kept record with too few contexts says so', async () => {
    const f = machine(s => void (s.extensions.smart = 'manual'))
    counted(f)
    const rt = await load(f)
    await answer(rt, f, 20_000)
    expect(Views.extensionsOf(rt)).toMatchObject({ at: null, recommendations: [] })
    await rt.extensions.refresh()
    expect(rt.extensions.recommendations()).toEqual([])
    const few = await started(null)
    expect(Views.extensionsOf(few.rt).contexts).toMatchObject({ enough: E.ENOUGH_CONTEXTS })
    expect(few.rt.extensions.recommendations().map(r => r.action)).toEqual(['fix'])
  })
})

describe('the list of skills', () => {
  const choose = (o: Partial<E.Choices>): E.Choices => ({ ...E.emptyChoices(), ...o })

  test('an entry goes whole with its description, a light one keeps its name, and the rest stays as written', () => {
    expect(E.narrowedListing(LISTING, E.emptyChoices())).toBe(LISTING)
    expect(E.narrowedListing(LISTING, choose({ off: ['skill:unknown', 'mcp:review'] }))).toBe(LISTING)
    expect(E.narrowedListing(LISTING, choose({ off: ['skill:review'] })).split('\n')).toEqual(['The following skills are available for use with the Skill tool:', '', '- notes: Takes notes.', '- easel:chart: Draws a chart.', '', 'This list is shortened.'])
    expect(E.narrowedListing(LISTING, choose({ light: ['skill:review'], manual: ['skill:easel:chart'] })).split('\n')).toEqual(['The following skills are available for use with the Skill tool:', '', '- notes: Takes notes.', '- review', '', 'This list is shortened.'])
    // A name that begins another's is not it, and a folder's name may stand before the skill's own.
    const two = '- docs: A.\n- docs:api: B.\n- mappe (docs-de): C.\n- docsx: D.'
    expect(E.narrowedListing(two, choose({ off: ['skill:docs'] }))).toBe('- docs:api: B.\n- mappe (docs-de): C.\n- docsx: D.')
    expect(E.narrowedListing(two, choose({ light: ['skill:mappe', 'skill:docs:api'] }))).toBe('- docs: A.\n- docs:api\n- mappe (docs-de)\n- docsx: D.')
    // Already by name: nothing to do, and the same text comes back.
    expect(E.narrowedListing('- docs\n- other', choose({ light: ['skill:docs'] }))).toBe('- docs\n- other')
    expect(E.narrowedListing('', choose({ off: ['skill:docs'] }))).toBe('')
  })

  test('asked again with the answer it gave, it works from the whole list: what was hidden can come back', async () => {
    const { rt } = await started(null)
    rt.extensions.set('skill:review', 'off')
    const given = rt.extensions.listing(LISTING, false)
    expect(given).not.toContain('Reviews a change')
    rt.extensions.set('skill:review', 'auto')
    expect(rt.extensions.listing(given, false)).toBe(LISTING)
    // An agent's own list follows the choices as they stand.
    rt.extensions.set('skill:notes', 'manual')
    expect(rt.extensions.listing(LISTING, true)).not.toContain('Takes notes')
  })

  test('a resumed context is given the list it had, whatever was chosen since', async () => {
    const { rt, f } = await started(400_000)
    await flush()
    expect(stored(f).active.map(a => a.session)).toEqual(['S1'])
    f.live.sessionId = 'S2'
    const other = await load(f)
    other.extensions.set('skill:review', 'off')
    other.extensions.set('mcp:github', 'off')
    await flush()
    expect(listed(other)).toBe('none')
    f.live.sessionId = 'S1'
    const back = new Runtime()
    back.bind(f.host)
    await back.onClassicSessionStart({ source: 'resume', sessionId: 'S1', contextTokens: 400_000 })
    await back.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
    expect(listed(back)).toBe('whole')
    expect(isHidden(back)).toBe(false)
    expect(back.extensions.pending().map(p => p.id).sort()).toEqual(['mcp:github', 'skill:review'])
    expect(rt.sessionId).toBe('S1')
  })
})

describe('what the store may hold', () => {
  test('a damaged record reads as no choice; an older one with a single session’s list is understood', async () => {
    const f = machine()
    f.kept.store[KEY] = { off: 'x', active: 5, dismissed: {}, before: { what: 1 } }
    expect((await load(f)).extensions.desired).toEqual(E.emptyChoices())
    f.kept.store[KEY] = { ...E.emptyChoices(), off: ['mcp:github'], active: { session: 'S1', choices: E.emptyChoices() }, dismissed: [] }
    const rt = await load(f, 'reload')
    expect(isHidden(rt)).toBe(false)
    expect(rt.extensions.pending().map(p => p.id)).toEqual(['mcp:github'])
  })

  test('a change of many choices is taken back piece by piece, and reads back from the store as it was', () => {
    const a = E.withHeld(E.withVisibility(E.emptyChoices(), 'skill:review', 'light'), 'mcp:github', true)
    const b = { ...E.withVisibility(E.withVisibility({ ...a, held: [] }, 'skill:review', 'off'), 'skill:notes', 'off'), pack: 'minimal' }
    const change = E.changeBetween(a, b, { what: 'a pack', at: 5, isAutomatic: false })!
    expect(E.changeOf(JSON.parse(JSON.stringify(change)))).toEqual(change)
    expect(E.takenBack(b, change)).toEqual(a)
    expect(E.takenBack(E.withVisibility(b, 'skill:notes', 'manual'), change)).toMatchObject({ manual: ['skill:notes'], light: ['skill:review'], off: [] })
    expect(E.changeBetween(a, a, { what: '', at: 0, isAutomatic: false })).toBeNull()
  })
})

// ---------------------------------------------------------------------------
// Through the engine: the questions and the pages

type Node = { type?: unknown; props?: Record<string, unknown>; children?: unknown[] }
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && !Array.isArray(v)
const textOf = (v: unknown): string => (typeof v === 'string' ? v : isNode(v) ? (v.type === 'Button' ? `[${String(v.props?.label ?? '')}]` : (v.children ?? []).map(textOf).join('')) : '')
const paneProps = (bodyColumns: number) => ({ title: 'Control Room', isFocused: true, bodyColumns, placement: 'dock' as const, scroll: { offset: 0, bodyRows: 80 }, view: {} })

/**
 * Whether the Claude Code running the tests draws what a newer one is drawn: the pages below say they run on a newer version,
 * and the oldest one refuses a property it does not know.
 */
async function drawsNewer($: Engine): Promise<boolean> {
  try {
    await (await $.ui.mount({ plugin: 'project-sentinel', surface: 'desktop', component: 'Pane', requestId: 'control-room', props: paneProps(120) })).unmount?.()
    return true
  } catch (error) {
    if (String(error).includes('is not allowed')) return false
    throw error
  }
}

describe('the pages', () => {
  test('the six pages and Agents → Access, in the terminal and on Desktop; a choice made on one shows on it', { timeoutMs: 40_000 }, async ($, on) => {
    const w = worldWith(on, { tokens: 100_000, now: Date.now(), settings: defaultSettings() })
    await $.session.start(SESSION)
    await w.clock.advance(400)
    if (!(await drawsNewer($))) return
    for (const surface of ['terminal', 'desktop'] as const) {
      for (const columns of [60, 150]) {
        const where = `${surface} ${columns}`
        const ui = await $.ui.mount({ plugin: 'project-sentinel', surface, component: 'Pane', requestId: 'control-room', props: paneProps(columns) })
        const shows = async (view: string, expected: readonly string[]) => {
          await go(ui, w, 'extensions', view)
          await w.clock.advance(300)
          const text = textOf(await ui.drawn())
          for (const x of expected) expect(text, `${where} ${view}: ${x}`).toContain(x)
          expect(text, `${where} ${view}`).not.toMatch(/NaN|undefined|Infinity|\[object/)
        }
        await shows('overview', ['WHAT CLAUDE HAS', 'SMART EXTENSIONS', 'claude.ai Gmail waits for a sign-in', 'No server or skill used yet'])
        await shows('skills', ['/review', 'your settings', 'With its plugin', 'plugin easel', '[Pin]'])
        await shows('servers', ['github', 'Connected', 'Needs sign-in', 'Managed', '[Hold]', '2 tools, 1 in every request'])
        await shows('plugins', ['easel', 'This plugin'])
        await shows('tools', ['WebSearch', 'NotebookEdit'])
        await shows('packs', ['Minimal coding', 'Game development', '[What changes]', 'YOUR OWN PACK'])
        await ui.press({ key: 'pack-look-minimal' })
        await w.clock.advance(300)
        expect(textOf(await ui.drawn()), where).toContain('[Use Minimal coding]')
        await ui.press({ key: 'pack-look-minimal' })
        await w.clock.advance(300)
        // Hold a server, and let it connect again.
        await go(ui, w, 'extensions', 'servers')
        await ui.press({ key: 'hold-mcp:github' })
        await w.clock.advance(300)
        expect(textOf(await ui.drawn()), where).toContain('not connected from the next session on')
        await ui.press({ key: 'hold-mcp:github' })
        await w.clock.advance(300)
        // What one kind of agent may not use.
        await go(ui, w, 'agents', 'access')
        await w.clock.advance(300)
        const access = textOf(await ui.drawn())
        for (const x of ['WHAT AGENTS MAY USE', 'github', 'WebSearch', 'no limits']) expect(access, `${where} access: ${x}`).toContain(x)
        await ui.press({ key: 'access-mcp:github' })
        await w.clock.advance(300)
        expect(textOf(await ui.drawn()), where).toContain('1 kind limited')
        await ui.press({ key: 'access-mcp:github' })
        await w.clock.advance(300)
        await ui.unmount?.()
      }
    }
  })

  test('on an older Claude Code the lists are shown as they stand, with the version each choice needs', { timeoutMs: 20_000 }, async ($, on) => {
    const w = worldWith(on, { version: '2.1.310', tokens: 100_000, now: Date.now(), settings: defaultSettings() })
    await $.session.start(SESSION)
    await w.clock.advance(400)
    if (!(await drawsNewer($))) return
    const ui = await $.ui.mount({ plugin: 'project-sentinel', surface: 'desktop', component: 'Pane', requestId: 'control-room', props: paneProps(120) })
    for (const [view, expected] of [['servers', 'Hiding a server’s tools needs Claude Code 2.1.331 or newer'], ['tools', 'Hiding a tool needs Claude Code 2.1.331'], ['packs', 'a pack covers skills alone']] as const) {
      await go(ui, w, 'extensions', view)
      await w.clock.advance(300)
      expect(textOf(await ui.drawn()), view).toContain(expected)
    }
  })
})
