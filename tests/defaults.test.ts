import { describe, expect, test } from 'claude-code/testing'

import { Runtime } from '../hooks/app/runtime'
import * as Views from '../hooks/app/views'
import { handleCommand } from '../hooks/app/commands'
import { applyProfile, findProfile, isModified, profileLabel } from '../hooks/core/profiles'
import { DEFAULTS_GENERATION, LEGACY_PERMISSIONS, NATIVE_PERMISSIONS, type Settings, classicSettings, classicSystems, defaultSettings, systemsOf } from '../hooks/core/settings'
import { fakeHost } from './fixtures/fake-host'
import { SESSION, world } from './fixtures/world'

// Fresh-install defaults: a new install is opinionated out of the box (Autopilot at 70% into a fresh context,
// Frontier Max's policy, Decisions, Watchers and milestones on) and says so once; an existing
// install keeps exactly what it had. Settings are saved only when one changes, so an install that used
// Sentinel but never changed a setting has no settings in its store: its runs, cache memory or Quest log
// show it is not new.

/** Settings as a version before 1.7.0 saved them: Normal meant what is now Classic (with its Ask/Deny Guardrails), and no defaults marker. */
function before17(patch: (s: Settings) => void = () => undefined, profile = 'normal'): Record<string, unknown> {
  const s: Settings = { ...classicSettings(), profile, permissions: { ...LEGACY_PERMISSIONS } }
  patch(s)
  const { defaults: _marker, ...stored } = s
  void _marker
  return stored
}

async function loaded(store: Record<string, unknown>) {
  const f = fakeHost()
  Object.assign(f.kept.store, store)
  const rt = new Runtime()
  rt.bind(f.host)
  await rt.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
  await f.advance(200)
  return { ...f, rt }
}

describe('fresh-install defaults and the update', () => {
  test('a fresh store: the defaults, saved at once (no "Normal · edited"), and the first-run card until Got it', async () => {
    const f = await loaded({})
    expect(f.rt.settings).toEqual(defaultSettings())
    expect(f.kept.store['settings.v1']).toEqual(defaultSettings())
    expect(profileLabel(f.rt.settings)).toBe('Normal')
    expect(Views.hudOf(f.rt).profile).toEqual({ id: 'normal', name: 'Normal', isModified: false })
    expect(Views.paneOf(f.rt).firstRun).toEqual({ autopilot: '70%', frontier: 'its engineering policy, at the effort you choose in Claude Code', guardrails: 'Claude Code’s own permissions decide; Project Sentinel adds nothing on top' })
    expect(f.rt.settings.permissions).toEqual(NATIVE_PERMISSIONS)
    expect(f.kept.store['onboarding.v1']).toMatchObject({ dismissedAt: null })
    expect(f.kept.traces).toContain('settings: a fresh install: the defaults (Autopilot at 70%, Frontier Max on, permissions and effort left to Claude Code)')
    await f.advance(5000)
    expect(f.kept.toasts).toContain('Project Sentinel is on: Autopilot protects the context at 70%, and Frontier Max asks Claude to finish and verify. /cr opens Control Room.')
    // The card follows the live settings.
    f.rt.update(s => {
      s.frontier.enabled = false
    })
    expect(Views.paneOf(f.rt).firstRun?.frontier).toBeNull()
    f.rt.dismissOnboarding()
    expect(Views.paneOf(f.rt).firstRun).toBeNull()
    expect((f.kept.store['onboarding.v1'] as { dismissedAt: unknown }).dismissedAt).toEqual(expect.any(Number))
    // The next session: no card again, and the saved settings are the person's (not re-defaulted, not relabelled).
    await f.advance(3000)
    f.rt.stopTimers()
    const again = new Runtime()
    again.bind(f.host)
    await again.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
    await f.advance(200)
    expect(Views.paneOf(again).firstRun).toBeNull()
    expect(again.settings.frontier.enabled).toBe(false)
    expect(again.settings.profile).toBe('normal')
  })

  test('used before but never saved a setting (its runs are in the store): Classic is saved, behaviour unchanged, no card', async () => {
    const f = await loaded({ 'runs.counter.v1': 7, 'runs.index.v1': [] })
    expect(f.rt.settings).toEqual(classicSettings())
    expect(f.kept.store['settings.v1']).toEqual(classicSettings())
    expect(f.rt.settings.autopilot.enabled).toBe(false)
    expect(f.rt.settings.frontier.enabled).toBe(false)
    expect(isModified(f.rt.settings)).toBe(false)
    expect(profileLabel(f.rt.settings)).toBe('Classic')
    expect(Views.paneOf(f.rt).firstRun).toBeNull()
    expect(f.kept.store['onboarding.v1']).toBeUndefined()
    await f.advance(5000)
    expect(f.kept.toasts.some(t => t.startsWith('Project Sentinel is on'))).toBe(false)
    // The cache's memory or the Quest log say the same.
    for (const key of ['cache.v1', 'quest.v1']) {
      const g = await loaded({ [key]: { v: 1 } })
      expect(g.rt.settings.profile, key).toBe('classic')
    }
  })

  test('saved before 1.7 on Normal: relabelled Classic, its values untouched but the untouched built-in Guardrails (now Claude Code’s own), never "edited"', async () => {
    const stored = before17(s => {
      s.autopilot.enabled = true
      s.autopilot.thresholdPercent = 80
    })
    const f = await loaded({ 'settings.v1': stored })
    expect(f.rt.settings.profile).toBe('classic')
    expect(f.rt.settings.defaults).toBe(DEFAULTS_GENERATION)
    expect(f.rt.settings.permissions).toEqual(NATIVE_PERMISSIONS)
    expect(f.rt.settings.autopilot).toMatchObject({ enabled: true, thresholdPercent: 80 })
    expect(f.rt.settings.frontier.enabled).toBe(false)
    expect(systemsOf(f.rt.settings)).toEqual({ ...classicSystems(), autopilot: { ...classicSystems().autopilot, enabled: true, thresholdPercent: 80 } })
    // Edited against Classic, exactly as it was "edited" against the old Normal.
    expect(profileLabel(f.rt.settings)).toBe('Classic*')
    expect(f.kept.store['settings.v1']).toMatchObject({ profile: 'classic', defaults: DEFAULTS_GENERATION })
    expect(Views.paneOf(f.rt).firstRun).toBeNull()
    expect(f.kept.traces.some(t => t.startsWith(`settings: defaults generation 1 → ${DEFAULTS_GENERATION}: saved before 1.7: Normal is now called Classic (values unchanged); `))).toBe(true)
    // Untouched old Normal: Classic, not edited.
    const g = await loaded({ 'settings.v1': before17() })
    expect(profileLabel(g.rt.settings)).toBe('Classic')
  })

  test('saved before 1.7 on another built-in: it keeps its name and is not edited; saved under 1.7 on Normal: left alone', async () => {
    const frontierBefore = applyProfile(classicSettings(), findProfile(classicSettings(), 'frontier')!)
    const { defaults: _a, ...frontierStored } = frontierBefore
    void _a
    const f = await loaded({ 'settings.v1': frontierStored })
    expect(f.rt.settings.profile).toBe('frontier')
    expect(isModified(f.rt.settings)).toBe(false)
    const lowBefore = applyProfile(classicSettings(), findProfile(classicSettings(), 'low-resource')!)
    const { defaults: _b, ...lowStored } = lowBefore
    void _b
    const g = await loaded({ 'settings.v1': lowStored })
    expect(g.rt.settings.profile).toBe('low-resource')
    expect(isModified(g.rt.settings)).toBe(false)
    const h = await loaded({ 'settings.v1': defaultSettings() })
    expect(h.rt.settings).toEqual(defaultSettings())
  })

  test('1.8.0 Guardrails: only an install still on the untouched built-in Ask/Deny set, under Normal or Classic, moves to Claude Code’s own; said once', async () => {
    // Saved under 1.7 (generation 2) on Normal with the built-in set: native now, announced once, Normal not edited.
    const untouched = { ...defaultSettings(), defaults: 2, permissions: { ...LEGACY_PERMISSIONS } }
    const f = await loaded({ 'settings.v1': untouched })
    expect(f.rt.settings.permissions).toEqual(NATIVE_PERMISSIONS)
    expect(f.rt.settings.defaults).toBe(DEFAULTS_GENERATION)
    expect(profileLabel(f.rt.settings)).toBe('Normal')
    expect(f.kept.traces.some(t => t.startsWith(`settings: defaults generation 2 → ${DEFAULTS_GENERATION}: permissions were the untouched built-in set: now Claude Code’s own (Default)`))).toBe(true)
    await f.advance(5000)
    expect(f.kept.toasts.filter(t => t.startsWith('Guardrails now leave every action to Claude Code’s own permissions'))).toHaveLength(1)
    // Loaded again: the current generation, nothing more to do, nothing said again.
    f.rt.stopTimers()
    const again = new Runtime()
    again.bind(f.host)
    await again.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
    await f.advance(5000)
    expect(f.kept.toasts.filter(t => t.startsWith('Guardrails now leave'))).toHaveLength(1)
    // The person changed one: every permission kept as it was.
    const changed = { ...untouched, permissions: { ...LEGACY_PERMISSIONS, push: 'deny' as const } }
    const g = await loaded({ 'settings.v1': changed })
    expect(g.rt.settings.permissions).toEqual(changed.permissions)
    expect(g.kept.traces.some(t => t.includes('permissions kept as they were (changed by the person, or a stricter profile)'))).toBe(true)
    // A stricter built-in keeps its set, and is not edited; nor is a custom profile touched.
    const frontier = applyProfile(classicSettings(), findProfile(classicSettings(), 'frontier')!)
    const h = await loaded({ 'settings.v1': { ...frontier, defaults: 2 } })
    expect(h.rt.settings.permissions).toEqual(LEGACY_PERMISSIONS)
    expect(isModified(h.rt.settings)).toBe(false)
    const mine = { ...untouched, profile: 'custom:night', customProfiles: [{ id: 'night', name: 'Night', systems: { ...systemsOf(untouched) } }] }
    const k = await loaded({ 'settings.v1': mine })
    expect(k.rt.settings.permissions).toEqual(LEGACY_PERMISSIONS)
    expect(k.rt.settings.customProfiles[0]?.systems.permissions).toEqual(LEGACY_PERMISSIONS)
  })

  test('2.0: the effort override and the inherited compact fallback go, once, and are said; what the person chose stays', async () => {
    // As 1.8 stored the Frontier Max profile: an effort on every request, the stock compact fallback, a threshold of the person's own.
    const stored = (fallbackToCompact: boolean, profile: string, effort = 'xhigh') => {
      const s = applyProfile(classicSettings(), findProfile(classicSettings(), 'frontier')!)
      return { ...s, profile, defaults: 3, autopilot: { ...s.autopilot, thresholdPercent: 80, fallbackToCompact }, frontier: { enabled: true, effort, subagentEffort: true } }
    }
    const f = await loaded({ 'settings.v1': stored(true, 'frontier') })
    expect(f.rt.settings.frontier).toEqual({ enabled: true })
    expect(f.rt.settings.autopilot).toMatchObject({ enabled: true, thresholdPercent: 80, continuation: 'clear', fallbackToCompact: false })
    expect(f.kept.store['settings.v1']).toEqual(f.rt.settings)
    expect(JSON.stringify(f.kept.store['settings.v1'])).not.toContain('ffort')
    await f.advance(5000)
    expect(f.kept.toasts.filter(t => t.startsWith('Frontier Max no longer sets the reasoning effort'))).toHaveLength(1)
    expect(f.kept.toasts.filter(t => t.startsWith('If a handoff cannot start a fresh context'))).toHaveLength(1)
    // Dropped fields are no repair of the person's settings.
    expect(f.rt.notes.join(' ')).not.toContain('reset to safe defaults')
    // The person turns the fallback on now: it stays on at the next load, with nothing said again.
    f.rt.update(s => void (s.autopilot.fallbackToCompact = true))
    await f.advance(3000)
    f.rt.stopTimers()
    const again = new Runtime()
    again.bind(f.host)
    await again.onSessionStart({ cwd: '/work', surface: 'terminal', isInteractive: true })
    await f.advance(5000)
    expect(again.settings.autopilot.fallbackToCompact).toBe(true)
    expect(f.kept.toasts.filter(t => t.startsWith('If a handoff cannot start'))).toHaveLength(1)
    // Off before: off after, and nothing to say about it. "Leave as is" overrode nothing, so nothing is said of it either.
    const g = await loaded({ 'settings.v1': stored(false, 'frontier', 'keep') })
    await g.advance(5000)
    expect(g.rt.settings.autopilot.fallbackToCompact).toBe(false)
    expect(g.kept.toasts.filter(t => t.startsWith('If a handoff') || t.startsWith('Frontier Max no longer'))).toEqual([])
    // The person's own saved profile keeps the fallback they saved; its effort fields go with every other.
    const own = stored(true, 'custom:night')
    const h = await loaded({ 'settings.v1': { ...own, customProfiles: [{ id: 'night', name: 'Night', createdAt: 1, systems: systemsOf(own as never) }] } })
    expect(h.rt.settings.autopilot.fallbackToCompact).toBe(true)
    expect(h.rt.settings.customProfiles[0]?.systems.frontier).toEqual({ enabled: true })
    expect(isModified(h.rt.settings)).toBe(false)
  })

  test('Frontier Max no longer turns the lazy-exit guard on by itself', async () => {
    const f = await loaded({ 'settings.v1': classicSettings() })
    expect((await handleCommand(f.rt, 'frontier on')).text).toBe('Frontier Max on.')
    expect(f.rt.settings.frontier.enabled).toBe(true)
    expect(f.rt.settings.guard.enabled).toBe(false)
  })
})

describe('first-run clarity on the surfaces', () => {
  test('Overview shows the first-run card on terminal and Desktop: Autopilot at 70%, Frontier Max’s policy, where Guardrails and Activity live, Work vs Context; Got it closes it', { timeoutMs: 30_000 }, async ($, on) => {
    const w = world(on, { tokens: 120_000 })
    await $.session.start(SESSION)
    await w.clock.advance(300)
    for (const surface of ['terminal', 'desktop'] as const) {
      const ui = await $.ui.mount({ plugin: 'project-sentinel', surface, component: 'Pane', requestId: 'control-room', props: { title: 'Control Room', isFocused: true, bodyColumns: 66, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} } })
      await w.clock.advance(300)
      const text = JSON.stringify(await ui.find({ key: 'card-first-run' }))
      for (const words of ['SENTINEL IS ON', 'Autopilot protects the context at 70%', 'Frontier Max: its engineering policy', 'never changes the model or the effort', 'Guardrails: what Claude may do', 'Claude Code’s own permissions decide; Project Sentinel adds nothing on top', 'Activity has views', 'Summary · Operations · Agents · Tool calls', 'Work carries on; Context starts over']) {
        expect(text, `${surface}: ${words}`).toContain(words)
      }
      // The header's profile reads plain Normal, never "edited", on a fresh install.
      expect(JSON.stringify(await ui.find({ type: 'Button', key: 'header-profile' }))).toContain('"label":"Normal"')
      await ui.unmount()
    }
    const ui = await $.ui.mount({ plugin: 'project-sentinel', surface: 'terminal', component: 'Pane', requestId: 'control-room', props: { title: 'Control Room', isFocused: true, bodyColumns: 66, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} } })
    await w.clock.advance(300)
    await ui.press({ key: 'first-dismiss' })
    await w.clock.advance(300)
    await ui.redraw()
    expect(await ui.find({ key: 'card-first-run' })).toBeUndefined()
  })

  test('Guardrails says what each value means: Default leaves it to Claude Code; a stricter one is said as added on top, quietly (1.8.0)', { timeoutMs: 30_000 }, async ($, on) => {
    const w = world(on, { tokens: 120_000 })
    await $.session.start(SESSION)
    await w.clock.advance(300)
    await $.command.run({ command: 'cr', args: 'profile release-qa', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 120 } })
    await w.clock.advance(300)
    const ui = await $.ui.mount({ plugin: 'project-sentinel', surface: 'terminal', component: 'Pane', requestId: 'control-room', props: { title: 'Control Room', isFocused: true, bodyColumns: 66, placement: 'dock', scroll: { offset: 0, bodyRows: 80 }, view: {} } })
    await ui.press({ key: 'tab-guardrails' })
    await w.clock.advance(300)
    const row = async (c: string) => JSON.stringify(await ui.find({ key: `row-perm-${c}` }))
    expect(await row('dangerous')).toContain('Never runs · on top of Claude Code')
    expect(await row('push')).toContain('Asks you first · on top of Claude Code')
    expect(await row('edit')).toContain('Claude Code decides (its permission mode and rules)')
    // Release/QA asks before commits: a stricter choice is the profile's, not a problem, so never amber.
    expect(await row('commit')).toContain('Asks you first · on top of Claude Code')
    expect(await row('commit')).not.toContain('"color":"warning"')
    // Both sets are one press away.
    expect(await ui.find({ key: 'perm-reset' })).toBeDefined()
    expect(await ui.find({ key: 'perm-guarded' })).toBeDefined()
  })
})
