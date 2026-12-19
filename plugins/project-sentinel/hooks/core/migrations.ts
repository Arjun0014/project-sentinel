/**
 * Settings written under an older version's defaults, brought forward once.
 *
 * Each step runs only for a store older than the generation it belongs to, so loading twice changes nothing the
 * second time. A step may move a value only where the store shows the person never chose it; where that cannot be
 * told, the value is kept. Every move that changes what Project Sentinel does is said to the person once.
 *
 * Pure: the Runtime loads, saves and announces.
 */

import { BUILTIN_PROFILES } from './profiles'
import { DEFAULTS_GENERATION, LEGACY_PERMISSIONS, NATIVE_PERMISSIONS, type Settings, deepEqual } from './settings'

export type MigrationStep = {
  /** Which move it was ("compact-fallback"). */
  id: string
  hasChanged: boolean
  /** For the debug log: what was found and done. */
  trace: string
  /** For the person, once; null when nothing they would notice changed. */
  announce: string | null
}

export type Migration = { settings: Settings; from: number; steps: MigrationStep[] }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

const isBuiltinProfile = (id: string): boolean => BUILTIN_PROFILES.some(p => p.id === id)

/** 1.7.0: Normal became the fresh-install set; what was called Normal before is Classic. Values untouched. */
function relabelNormal(settings: Settings): { settings: Settings; step: MigrationStep } {
  const hasChanged = settings.profile === 'normal'
  return {
    settings: hasChanged ? { ...settings, profile: 'classic' } : settings,
    step: { id: 'classic', hasChanged, trace: `saved before 1.7${hasChanged ? ': Normal is now called Classic (values unchanged)' : ''}`, announce: null },
  }
}

/**
 * 1.8.0: Guardrails default to Claude Code's own permissions. Only an install still exactly on the old built-in
 * Ask/Deny set, under the profile whose defaults those were (Normal, Classic), moves.
 */
function nativePermissions(settings: Settings): { settings: Settings; step: MigrationStep } {
  const hasChanged = (settings.profile === 'normal' || settings.profile === 'classic') && deepEqual(settings.permissions, LEGACY_PERMISSIONS)
  return {
    settings: hasChanged ? { ...settings, permissions: { ...NATIVE_PERMISSIONS } } : settings,
    step: {
      id: 'native-permissions',
      hasChanged,
      trace: `permissions ${hasChanged ? 'were the untouched built-in set: now Claude Code’s own (Default)' : 'kept as they were (changed by the person, or a stricter profile)'}`,
      announce: hasChanged ? 'Guardrails now leave every action to Claude Code’s own permissions (Default). Your earlier built-in Ask/Deny set is the Guarded profile (Settings), if you want it back.' : null,
    },
  }
}

/**
 * 2.0: Frontier Max is its engineering policy alone. The effort it used to put on each request is gone from the
 * settings, the profiles and the requests: the person's own effort (Claude Code's /effort) is what is sent.
 */
function nativeEffort(settings: Settings, raw: unknown): { settings: Settings; step: MigrationStep } {
  const stored = isRecord(raw) && isRecord(raw.frontier) ? raw.frontier : {}
  const asked = typeof stored.effort === 'string' ? stored.effort : null
  const wasOverriding = settings.frontier.enabled && asked !== null && asked !== 'keep'
  return {
    settings,
    step: {
      id: 'native-effort',
      hasChanged: wasOverriding,
      trace: `Frontier Max's effort setting (${asked ?? 'none stored'}) is dropped${wasOverriding ? ': it was set on every request until now' : ''}`,
      announce: wasOverriding ? 'Frontier Max no longer sets the reasoning effort. Your requests go at the effort you choose in Claude Code (/effort).' : null,
    },
  }
}

/**
 * 2.0: a handoff whose clear fails waits for the person instead of compacting. The old value was every stock
 * profile's default, so under a stock profile an "on" is taken as inherited and turned off, and said. Under a
 * profile the person saved it stays as they saved it; an "off" always stays off.
 */
function freshFirst(settings: Settings): { settings: Settings; step: MigrationStep } {
  const isOn = settings.autopilot.fallbackToCompact
  const hasChanged = isOn && isBuiltinProfile(settings.profile)
  return {
    settings: hasChanged ? { ...settings, autopilot: { ...settings.autopilot, fallbackToCompact: false } } : settings,
    step: {
      id: 'compact-fallback',
      hasChanged,
      trace: !isOn ? 'compact fallback was already off' : hasChanged ? `compact fallback was the ${settings.profile} profile's old default: now off` : `compact fallback kept on: it comes from your own profile (${settings.profile})`,
      announce: hasChanged ? 'If a handoff cannot start a fresh context, Autopilot now keeps this one and asks you. It no longer compacts by itself (Context → Autopilot turns that back on).' : null,
    },
  }
}

/**
 * 2.1.1: Obsidian Glass is Claude Desktop's default look, for everyone who has not chosen another. A store without the setting
 * (before 2.1.0) already reads as Obsidian Glass. One written by 2.1.0 holds Sentinel Glass whether it was chosen or only the
 * default then, which the store cannot tell apart; the owner's call is that it moves (2.1.0 offered the choice for a day). Any
 * other finish was chosen, and stays. Colors only, and Desktop only: nothing Project Sentinel does changes, so it is not
 * announced; Settings → Display → Theme brings Sentinel Glass back, and from now on a stored Sentinel Glass is a choice.
 */
function obsidianDefault(settings: Settings): { settings: Settings; step: MigrationStep } {
  const hasChanged = settings.ui.desktopTheme === 'glass'
  return {
    settings: hasChanged ? { ...settings, ui: { ...settings.ui, desktopTheme: 'obsidian' } } : settings,
    step: { id: 'obsidian-default', hasChanged, trace: `Desktop theme ${hasChanged ? 'was Sentinel Glass, the old default: now Obsidian Glass' : `kept (${settings.ui.desktopTheme})`}`, announce: null },
  }
}

/** Brings settings written under an older generation forward; a current one comes back as it is, with no steps. */
export function bringForward(settings: Settings, raw: unknown): Migration {
  const from = settings.defaults
  if (from >= DEFAULTS_GENERATION) return { settings, from, steps: [] }
  const steps: MigrationStep[] = []
  let next = settings
  const run = (move: { settings: Settings; step: MigrationStep }) => {
    next = move.settings
    steps.push(move.step)
  }
  if (from < 2) run(relabelNormal(next))
  if (from < 3) run(nativePermissions(next))
  if (from < 4) {
    run(nativeEffort(next, raw))
    run(freshFirst(next))
  }
  if (from < 5) run(obsidianDefault(next))
  return { settings: { ...next, defaults: DEFAULTS_GENERATION }, from, steps }
}
