import { describe, expect, test } from 'claude-code/testing'

import { applyProfile, BUILTIN_PROFILES, deleteCustomProfile, diffSystems, findProfile, isModified, listProfiles, profileLabel, saveCustomProfile } from '../hooks/core/profiles'
import { classicSettings, classicSystems, DEFAULT_PERMISSIONS, DEFAULTS_GENERATION, defaultSettings, LEGACY_PERMISSIONS, NATIVE_PERMISSIONS, normalizeSettings, safeRelativePath, systemsOf } from '../hooks/core/settings'

describe('settings', () => {
  test('fresh-install defaults: Autopilot at 70% into a fresh context with no compact fallback, Frontier Max’s policy with no effort of its own, Guardrails all Default (Claude Code decides)', () => {
    const s = defaultSettings()
    expect(s.profile).toBe('normal')
    expect(s.defaults).toBe(DEFAULTS_GENERATION)
    expect(s.autopilot).toMatchObject({ enabled: true, thresholdMode: 'percent', thresholdPercent: 70, continuation: 'clear', fallbackToCompact: false, autoContinue: true })
    expect(s.frontier).toEqual({ enabled: true })
    // 2.0: no stock profile compacts by itself or names an effort.
    for (const p of BUILTIN_PROFILES) {
      const systems = findProfile(s, p.id)!.systems
      expect(systems.autopilot.fallbackToCompact, p.id).toBe(false)
      expect(Object.keys(systems.frontier), p.id).toEqual(['enabled'])
    }
    expect(s.ops).toMatchObject({ decisions: true, watchers: true })
    expect(s.progress.milestones).toBe(true)
    // Not asked for: the lazy-exit guard stays off. 1.8.0: every Guardrail category is Default, so Claude Code's own
    // permission mode and rules decide (not "allow everything"); Classic is the same.
    expect(s.guard.enabled).toBe(false)
    expect(s.permissions).toEqual(NATIVE_PERMISSIONS)
    expect(s.permissions).toEqual(classicSystems().permissions)
    expect(Object.values(s.permissions).every(v => v === 'default')).toBe(true)
    expect(s.agentModels.enabled).toBe(false)
    expect(s.subagents.mode).toBe('unrestricted')
    expect(s.resources.level).toBe('off')
    expect(s.focus.enabled).toBe(true)
    expect(s.focus.results).toBe(false)
    expect(s.focus.diffs).toBe(false)
    expect(DEFAULT_PERMISSIONS).toEqual(NATIVE_PERMISSIONS)
    // The stricter set is kept, as the Guarded profile and the stricter built-ins have it (2 Deny, 6 Ask).
    expect(Object.values(LEGACY_PERMISSIONS).filter(v => v === 'deny')).toHaveLength(2)
    expect(Object.values(LEGACY_PERMISSIONS).filter(v => v === 'ask')).toHaveLength(6)
  })

  test('Classic is every optional system off, as before 1.7; what an install that used Sentinel before keeps', () => {
    const c = classicSettings()
    expect(c.profile).toBe('classic')
    expect(c.autopilot.enabled).toBe(false)
    expect(c.frontier).toEqual({ enabled: false })
    expect(c.guard.enabled).toBe(false)
    expect(c.permissions).toEqual(NATIVE_PERMISSIONS)
  })

  test('garbage normalizes: nothing stored is a fresh install; a stored record is read against Classic, never the new defaults', () => {
    for (const raw of [undefined, null, 42, 'x', []]) expect(normalizeSettings(raw)).toEqual(defaultSettings())
    // A record (an older store, whatever it holds) never has a missing group turned on by 1.7's defaults.
    expect(normalizeSettings({ autopilot: 'nope' })).toEqual({ ...classicSettings(), profile: 'normal', defaults: 1 })
    expect(normalizeSettings({ profile: 'normal' }).frontier.enabled).toBe(false)
  })

  test('values are clamped and unknown enum values fall back', () => {
    const s = normalizeSettings({
      autopilot: { thresholdPercent: 300, thresholdTokens: -5, continuation: 'teleport', enabled: 'yes' },
      guard: { maxPerTurn: 99 },
      resources: { cpu: 5, ram: 150, level: 'turbo' },
      permissions: { dangerous: 'allow-everything', push: 'deny' },
      subagents: { limit: 0 },
    })
    expect(s.autopilot.thresholdPercent).toBe(95)
    expect(s.autopilot.thresholdTokens).toBe(10_000)
    expect(s.autopilot.continuation).toBe('clear')
    expect(s.autopilot.enabled).toBe(false)
    expect(s.guard.maxPerTurn).toBe(5)
    expect(s.resources.cpu).toBe(10)
    expect(s.resources.ram).toBe(100)
    expect(s.resources.level).toBe('off')
    expect(s.permissions.dangerous).toBe('deny')
    expect(s.permissions.push).toBe('deny')
    expect(s.subagents.limit).toBe(1)
  })

  test('the handoff file stays inside the project', () => {
    expect(safeRelativePath('docs/NEXT.md', 'X')).toBe('docs/NEXT.md')
    expect(safeRelativePath('../escape.md', 'X')).toBe('X')
    expect(safeRelativePath('/etc/passwd', 'X')).toBe('X')
    expect(safeRelativePath('C:\\Windows\\x.md', 'X')).toBe('X')
    expect(safeRelativePath('a\\..\\..\\b.md', 'X')).toBe('X')
    expect(safeRelativePath('', 'X')).toBe('X')
  })

  test('round-trips through JSON unchanged', () => {
    const s = normalizeSettings({ frontier: { enabled: true }, autopilot: { enabled: true, thresholdMode: 'tokens', thresholdTokens: 720_000 } })
    expect(normalizeSettings(JSON.parse(JSON.stringify(s)))).toEqual(s)
  })
})

describe('profiles', () => {
  test('built-in profiles are listed in order', () => {
    expect(listProfiles(defaultSettings()).map(p => p.id)).toEqual(['normal', 'guarded', 'frontier', 'low-resource', 'release-qa', 'classic'])
  })

  test('Guarded is Normal with Project Sentinel’s own Ask/Deny set; the stricter built-ins keep theirs (1.8.0)', () => {
    const fresh = defaultSettings()
    const guarded = findProfile(fresh, 'guarded')!.systems
    expect(guarded.permissions).toEqual(LEGACY_PERMISSIONS)
    // Only the Guardrails differ from Normal.
    expect(diffSystems(systemsOf(fresh), guarded).every(c => c.path.startsWith('permissions.'))).toBe(true)
    expect(diffSystems(systemsOf(fresh), guarded).map(c => c.path)).toContain('permissions.dangerous')
    for (const id of ['frontier', 'low-resource']) expect(findProfile(fresh, id)!.systems.permissions, id).toEqual(LEGACY_PERMISSIONS)
    const applied = applyProfile(fresh, findProfile(fresh, 'guarded')!)
    expect(profileLabel(applied)).toBe('Guarded')
    expect(isModified(applied)).toBe(false)
  })

  test('Normal is the fresh-install defaults; Classic is Normal before 1.7; the other built-ins are what they always were', () => {
    const fresh = defaultSettings()
    expect(isModified(fresh)).toBe(false)
    expect(profileLabel(fresh)).toBe('Normal')
    const classic = applyProfile(fresh, findProfile(fresh, 'classic')!)
    expect(systemsOf(classic)).toEqual(classicSystems())
    expect(profileLabel(classic)).toBe('Classic')
    // Low Resource and Release/QA built on Classic, as before 1.7: a person on one before the update is not "edited" after it.
    const low = findProfile(fresh, 'low-resource')!.systems
    expect(low.autopilot.enabled).toBe(false)
    expect(low.frontier.enabled).toBe(false)
    expect(findProfile(fresh, 'release-qa')!.systems.frontier.enabled).toBe(false)
  })

  test('the Frontier Max profile turns on its policy, the guard, the autopilot and medium resources, and names no effort', () => {
    const s = applyProfile(defaultSettings(), findProfile(defaultSettings(), 'frontier')!)
    expect(s.profile).toBe('frontier')
    expect(s.frontier).toEqual({ enabled: true })
    expect(s.guard.enabled).toBe(true)
    expect(s.autopilot.enabled).toBe(true)
    expect(s.resources.level).toBe('medium')
    expect(isModified(s)).toBe(false)
    expect(profileLabel(s)).toBe('Frontier Max')
  })

  test('a profile is found by id, name or slug, case-insensitively', () => {
    const s = defaultSettings()
    expect(findProfile(s, 'Frontier Max')?.id).toBe('frontier')
    expect(findProfile(s, 'LOW-RESOURCE')?.id).toBe('low-resource')
    expect(findProfile(s, 'release qa')).toBeUndefined()
    expect(findProfile(s, 'release-qa')?.id).toBe('release-qa')
  })

  test('an override marks the profile modified', () => {
    const s = applyProfile(defaultSettings(), findProfile(defaultSettings(), 'low-resource')!)
    const changed = { ...s, guard: { ...s.guard, enabled: true } }
    expect(isModified(changed)).toBe(true)
    expect(profileLabel(changed)).toBe('Low Resource*')
  })

  test('the diff names exactly what a profile changes', () => {
    const base = classicSettings()
    const changes = diffSystems(systemsOf(base), findProfile(base, 'frontier')!.systems)
    const paths = changes.map(c => c.path)
    expect(paths).toContain('frontier.enabled')
    expect(paths).toContain('guard.enabled')
    expect(paths).toContain('autopilot.enabled')
    expect(paths).toContain('resources.level')
    // Classic defers to Claude Code (1.8.0); Frontier Max keeps the stricter Guardrails, and the diff says so.
    expect(changes.find(c => c.path === 'permissions.dangerous')).toMatchObject({ from: 'Default', to: 'Deny' })
    expect(changes.find(c => c.path === 'frontier.enabled')).toEqual({ path: 'frontier.enabled', label: 'Frontier Max', from: 'Off', to: 'On' })
    // Values read as the panel shows them.
    expect(changes.find(c => c.path === 'resources.level')).toMatchObject({ from: 'Off', to: 'Medium' })
    const tuned: ReturnType<typeof systemsOf> = JSON.parse(JSON.stringify(systemsOf(base)))
    tuned.autopilot.thresholdPercent = 75
    tuned.autopilot.thresholdTokens = 1_500_000
    tuned.resources.intervalSec = 5
    const units = diffSystems(systemsOf(base), tuned)
    expect(units.find(c => c.path === 'autopilot.thresholdPercent')).toMatchObject({ label: 'Hand off at', to: '75%' })
    expect(units.find(c => c.path === 'autopilot.thresholdTokens')?.to).toBe('1.5M')
    expect(units.find(c => c.path === 'resources.intervalSec')?.to).toBe('5 s')
    expect(units.some(c => c.path.startsWith('frontier.'))).toBe(false)
    const lowRes = diffSystems(systemsOf(base), findProfile(base, 'low-resource')!.systems)
    expect(lowRes.find(c => c.path === 'resources.enforcement')).toMatchObject({ label: 'When over', from: 'Hold extra heavy jobs', to: 'Hold all heavy jobs' })
    expect(lowRes.find(c => c.path === 'subagents.mode')).toMatchObject({ from: 'No limit', to: 'Up to a number' })
  })

  test('Release/QA tightens permissions but never loosens them', () => {
    const qa = findProfile(defaultSettings(), 'release-qa')!.systems.permissions
    const rank = { default: 0, allow: 1, ask: 2, deny: 3 } as const
    for (const [category, state] of Object.entries(DEFAULT_PERMISSIONS)) {
      expect(rank[qa[category as keyof typeof qa]] >= rank[state], category).toBe(true)
    }
  })

  test('custom profiles are saved, applied, replaced by name and deleted', () => {
    let s = applyProfile(defaultSettings(), findProfile(defaultSettings(), 'frontier')!)
    s = { ...s, resources: { ...s.resources, level: 'low' } }
    s = saveCustomProfile(s, 'Night Shift', 1)
    expect(s.profile).toBe('custom:night-shift')
    expect(s.customProfiles).toHaveLength(1)
    expect(isModified(s)).toBe(false)
    s = saveCustomProfile(s, 'night shift', 2)
    expect(s.customProfiles).toHaveLength(1)
    expect(findProfile(s, 'night-shift')?.systems.resources.level).toBe('low')
    s = deleteCustomProfile(s, 'custom:night-shift')
    expect(s.customProfiles).toHaveLength(0)
    expect(s.profile).toBe('normal')
  })
})
