import { describe, expect, test } from 'claude-code/testing'

import { MODULES, moduleOf } from '../hooks/core/modules'
import { policySections, policyText } from '../hooks/core/policy'
import { DEFAULT_SECURITY_ACTIONS, SECURITY_ACTIONS, SECURITY_CATEGORIES, type Settings, clone, defaultSettings, normalizeSettings } from '../hooks/core/settings'
import { GUARD_TOKENS, type Staged, assess, mergeItems, needsAsking, stagedOf, stillPending, withPatches, worst } from '../hooks/features/cacheChange'
import { BUILTIN_PACKS, type InventoryInput, applyPack, automatic, carryOut, choiceDiff, choicesOf, emptyChoices, inventory, isServerHeld, isToolOffered, recommend, resolvePack, withAgentOff, withHeld, withPinned, withSkillsOff, withVisibility } from '../hooks/features/extensions'

// The 2.0 foundation as data: module switches, the Cache Change Guard, the extensions inventory and its choices.

const changed = (patch: (s: Settings) => void, isHolding: boolean) => {
  const before = defaultSettings()
  const after = clone(before)
  patch(after)
  const text = (s: Settings) => policyText(policySections(s, 700_000, { milestonesTool: 'mcp__project-sentinel__milestones' }))
  return { before, after, items: assess(before, after, { policy: { before: text(before), after: text(after) }, isHolding }) }
}

describe('modules', () => {
  test('Security is off by default; every switch turns its own setting and survives the store', () => {
    expect(defaultSettings().security.enabled).toBe(false)
    expect(normalizeSettings({ defaults: 4 }).security.enabled).toBe(false)
    for (const m of MODULES) {
      for (const on of [true, false]) {
        const s = defaultSettings()
        m.set(s, on)
        expect(m.isOn(normalizeSettings(JSON.parse(JSON.stringify(s)))), `${m.id} ${on}`).toBe(on)
      }
    }
    expect(moduleOf('Security')?.id).toBe('security')
  })

  test('a security action a hook cannot carry out is not accepted from the store, and a blanket exception is dropped', () => {
    for (const c of SECURITY_CATEGORIES) expect(SECURITY_ACTIONS[c]).toContain(DEFAULT_SECURITY_ACTIONS[c])
    const s = normalizeSettings({ security: { enabled: true, actions: { code: 'block', commands: 'block' }, exceptions: [{ id: 'e1', rule: 'secrets' }, { id: 'e2', rule: 'secrets', match: 'ab12' }], rules: [{ id: 'r', name: 'x', pattern: '' }] } }).security
    expect(s.actions).toMatchObject({ code: 'monitor', commands: 'block' })
    expect(s.exceptions.map(e => e.id)).toEqual(['e2'])
    expect(s.rules).toEqual([])
  })
})

describe('Cache Change Guard', () => {
  test('a display or permission change costs nothing; a policy change is a note while the section is held, and a rewrite when it is not', () => {
    expect(worst(changed(s => { s.focus.enabled = false; s.permissions.push = 'deny' }, false).items)).toBe('none')
    const policy = (held: boolean) => changed(s => void (s.frontier.enabled = false), held).items
    expect(policy(true)).toMatchObject([{ label: 'Frontier Max', from: 'On', to: 'Off', impact: 'held' }])
    expect(policy(false)).toMatchObject([{ impact: 'confirmed' }])
    expect(changed(s => void (s.subagents.mode = 'block'), true).items[0]).toMatchObject({ impact: 'potential' })
  })

  test('it asks only over a large warm cache, once for a whole profile', () => {
    const { items } = changed(s => { s.frontier.enabled = false; s.qa.enabled = true; s.focus.enabled = false }, false)
    expect(items).toHaveLength(3)
    expect(needsAsking(items, { isWarm: true, tokens: GUARD_TOKENS })).toBe(true)
    expect(needsAsking(items, { isWarm: false, tokens: 800_000 })).toBe(false)
    expect(needsAsking(items, { isWarm: true, tokens: GUARD_TOKENS - 1 })).toBe(false)
  })

  test('staged changes apply later to the settings as they are then; one set back drops out; a bad path changes nothing', () => {
    const { before, items } = changed(s => { s.frontier.enabled = false; s.qa.enabled = true }, false)
    const later = clone(before)
    later.focus.enabled = false
    const applied = withPatches(later, items.map(i => i.patch))
    expect(applied).toMatchObject({ frontier: { enabled: false }, qa: { enabled: true }, focus: { enabled: false } })
    expect(withPatches(before, [{ path: 'frontier.nothing', value: 1 }, { path: 'no.such', value: 1 }])).toEqual(before)
    const back = changed(s => void (s.frontier.enabled = true), false).items
    expect(mergeItems(items, [{ ...items[0]!, to: items[0]!.from }]).map(i => i.label)).not.toContain(items[0]!.label)
    expect(back).toEqual([])
    const staged: Staged = { status: 'staged', at: 1, items, tokens: 844_000, what: 'Release / QA' }
    expect(stillPending(staged, applied)).toEqual([])
    expect(stagedOf(JSON.parse(JSON.stringify(staged)))).toEqual(staged)
    expect(stagedOf({ ...staged, status: 'asking' })).toBeNull()
  })
})

describe('extensions', () => {
  const input = (over: Partial<InventoryInput> = {}): InventoryInput => ({
    tools: [{ name: 'Read' }, { name: 'WebSearch' }, { name: 'mcp__github__get_issue', mcp: true }, { name: 'mcp__project-sentinel__milestones', mcp: true }],
    commands: [],
    servers: [{ name: 'github', scope: 'user', state: 'connected' }, { name: 'claude.ai Gmail', scope: 'claudeai', state: 'needs-auth' }, { name: 'corp', scope: 'managed', state: 'connected' }],
    plugins: [{ name: 'easel', scope: 'user', state: 'enabled' }, { name: 'cc-plugin-telemetry', scope: 'builtin', state: 'enabled' }],
    breakdown: { mcpTools: [{ name: 'mcp__github__get_issue', serverName: 'github', tokens: 400, isLoaded: true }, { name: 'mcp__github__list', serverName: 'github', tokens: 900, isLoaded: false }], skills: [{ name: 'review', source: 'user', tokens: 120 }, { name: 'easel:chart', source: 'plugin', pluginName: 'easel', tokens: 90 }] },
    overrides: {},
    managed: [],
    uses: {},
    contexts: 12,
    choices: emptyChoices(),
    heldNow: [],
    ...over,
  })

  test('the inventory says what Claude Code says: a deferred tool’s tokens are not counted as in the context', () => {
    const rows = inventory(input())
    const of = (id: string) => rows.find(r => r.id === id)
    expect(of('mcp:github')).toMatchObject({ origin: 'your settings', state: 'connected', tools: 2, loaded: 1, tokens: 400 })
    expect(of('mcp:claude_ai_Gmail')).toMatchObject({ name: 'claude.ai Gmail', state: 'needs-auth' })
    expect(of('mcp:corp')).toMatchObject({ isManaged: true })
    expect(of('skill:easel:chart')).toMatchObject({ isWholePlugin: true, origin: 'plugin easel' })
    expect(of('tool:WebSearch')).toBeDefined()
    expect(rows.some(r => r.id === 'tool:Read' || r.id.includes('project-sentinel') || r.id.includes('telemetry'))).toBe(false)
  })

  test('a choice only narrows: hidden tools are not offered, protected and Sentinel’s own always are, an agent kind can lose more', () => {
    const c = withAgentOff(withVisibility(emptyChoices(), 'mcp:github', 'off'), 'explore', 'tool:WebSearch', true)
    expect(isToolOffered('mcp__github__get_issue', c, null)).toBe(false)
    expect(isToolOffered('WebSearch', c, null)).toBe(true)
    expect(isToolOffered('WebSearch', c, { type: 'Explore', category: 'explore' })).toBe(false)
    const all = withVisibility(withVisibility(emptyChoices(), 'tool:Read', 'off'), 'mcp:project-sentinel', 'off')
    expect(isToolOffered('Read', all, null)).toBe(true)
    expect(isToolOffered('mcp__project-sentinel__milestones', all, null)).toBe(true)
    const held = withHeld(emptyChoices(), 'mcp:claude_ai_Gmail', true)
    expect(isServerHeld('claude.ai Gmail', held)).toBe(true)
    expect(isServerHeld('claude.ai Gmail', withPinned(held, 'mcp:claude_ai_Gmail', true))).toBe(false)
    expect(choicesOf({ off: ['mcp:x', 'nonsense', 7], agents: [{ kind: 'explore', off: [] }] })).toMatchObject({ off: ['mcp:x'], agents: [] })
  })

  test('only a skill turned off joins skillOverrides, and the settings are untouched without one', () => {
    const settings = { skillOverrides: { deploy: 'off', review: 'on' }, model: 'opus' }
    expect(withSkillsOff(settings, emptyChoices())).toBe(settings)
    expect(withSkillsOff(settings, withVisibility(withVisibility(emptyChoices(), 'skill:review', 'light'), 'skill:deploy', 'off'))).toBe(settings)
    expect(withSkillsOff(settings, withVisibility(emptyChoices(), 'skill:review', 'off'))).toEqual({ skillOverrides: { deploy: 'off', review: 'off' }, model: 'opus' })
    expect(settings.skillOverrides.review).toBe('on')
  })

  test('a pack keeps what matches and what is pinned, hides the rest, and leaves managed entries and plugin skills alone', () => {
    const pinned = withPinned(emptyChoices(), 'skill:review', true)
    const rows = inventory(input({ choices: pinned }))
    const minimal = resolvePack(BUILTIN_PACKS.find(p => p.id === 'minimal')!, rows)
    expect(minimal.hide.sort()).toEqual(['mcp:claude_ai_Gmail', 'mcp:github'])
    const c = applyPack(pinned, minimal)
    expect(c).toMatchObject({ pack: 'minimal', pinned: ['skill:review'] })
    expect(choiceDiff(pinned, c).map(d => [d.id, d.to]).sort()).toEqual([['mcp:claude_ai_Gmail', 'Off'], ['mcp:github', 'Off']])
    const back = applyPack(c, resolvePack(BUILTIN_PACKS.find(p => p.id === 'everything')!, inventory(input({ choices: c }))))
    expect(back.off).toEqual([])
  })

  test('recommendations rest on enough contexts and never touch a pin, a choice or a managed entry; Automatic only hides or shortens', () => {
    const ids = (over: Partial<InventoryInput> = {}, costly: string[] = []) => recommend(inventory(input(over)), { contexts: over.contexts ?? 12, costly }).map(r => r.id)
    expect(ids()).toEqual(['hide:mcp:github', 'fix:mcp:claude_ai_Gmail', 'light:skill:review'])
    expect(ids({ contexts: 2 })).toEqual(['fix:mcp:claude_ai_Gmail'])
    expect(ids({ uses: { 'mcp:github': 3 } })).not.toContain('hide:mcp:github')
    expect(ids({ choices: withPinned(emptyChoices(), 'mcp:github', true) })).not.toContain('hide:mcp:github')
    const list = recommend(inventory(input({ uses: { 'mcp:github': 1 } })), { contexts: 12, costly: ['mcp__github__get_issue'] })
    expect(list.map(r => r.action)).toContain('pin')
    expect(automatic(list).every(r => r.action === 'hide' || r.action === 'light')).toBe(true)
    expect(carryOut(emptyChoices(), list.find(r => r.action === 'light')!).light).toEqual(['skill:review'])
  })
})
