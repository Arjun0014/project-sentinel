/**
 * Control Room's settings: the schema, safe defaults, and a normaliser that
 * turns anything read from `$.store` (an older version, a hand edit, garbage)
 * into a complete, valid Settings object. Pure: no engine access.
 */

import { DEFAULT_HANDOFF_FILE } from '../constants'

import { policyFromRouter } from '../features/agentModels'
import type {
  AgentCategory,
  AgentModelChoice,
  AnswerStyle,
  ContinuationMethod,
  ControlRoomCustomProfile,
  ControlRoomSettings,
  ControlRoomSystems,
  GuardStrictness,
  CapabilityPack,
  CustomSecurityRule,
  ModelAlias,
  NotifyEvent,
  PermissionCategory,
  PermissionState,
  ResourceEnforcement,
  ResourceLevel,
  SecurityAction,
  SecurityCategory,
  SecurityException,
  SecuritySettings,
  SubagentMode,
  WatcherScout,
} from '../../types'

export type {
  AgentCategory,
  AgentModelChoice,
  AnswerStyle,
  ContinuationMethod,
  GuardStrictness,
  ModelAlias,
  PermissionCategory,
  PermissionState,
  ResourceEnforcement,
  ResourceLevel,
  SubagentMode,
  WatcherScout,
}

export type Settings = ControlRoomSettings
export type SystemSettings = ControlRoomSystems
export type CustomProfile = ControlRoomCustomProfile

export const PERMISSION_CATEGORIES = [
  'install',
  'network',
  'download',
  'edit',
  'editOutside',
  'delete',
  'commit',
  'push',
  'gitDestructive',
  'deploy',
  'dangerous',
] as const satisfies readonly PermissionCategory[]

// Compile-time proof that the list covers every category in the contract.
type MissingCategory = Exclude<PermissionCategory, (typeof PERMISSION_CATEGORIES)[number]>
const _everyCategory: MissingCategory extends never ? true : never = true
void _everyCategory

export const MODEL_ALIASES: readonly ModelAlias[] = ['session', 'haiku', 'sonnet', 'opus', 'fable']

/** A category's possible models (the Agent Model Policy). */
export const AGENT_MODEL_CHOICES: readonly AgentModelChoice[] = ['agent', 'session', 'haiku', 'sonnet', 'opus', 'fable']
export const AGENT_CATEGORIES: readonly AgentCategory[] = ['explore', 'research', 'planning', 'implementation', 'debugging', 'review', 'security', 'general']

/** The Agent Model Policy off: every agent on its own definition's model (or Claude's choice). */
export function agentModelsOff(): ControlRoomSystems['agentModels'] {
  return { enabled: false, explore: 'agent', research: 'agent', planning: 'agent', implementation: 'agent', debugging: 'agent', review: 'agent', security: 'agent', general: 'agent', overrides: [] }
}

export const ANSWER_STYLES: readonly AnswerStyle[] = ['standard', 'brief', 'ste', 'mission', 'quest']

export const WATCHER_SCOUTS: readonly WatcherScout[] = ['off', 'suggest', 'auto']

export const SYSTEM_KEYS = [
  'autopilot',
  'frontier',
  'qa',
  'guard',
  'agentModels',
  'subagents',
  'focus',
  'resources',
  'permissions',
  'progress',
  'answers',
  'cache',
  'ops',
] as const satisfies readonly (keyof SystemSettings)[]

export const PERMISSION_STATES: readonly PermissionState[] = ['default', 'ask', 'deny']

/**
 * A saved permission state as it reads now. Allow ("answers prompts for you") was removed in 1.4.0:
 * a saved Allow becomes Default, so Claude Code's own rules decide again, never Ask, which would
 * start asking about what the person had chosen to let through. Anything else unknown falls back.
 */
export function permissionStateOf(raw: unknown, fallback: PermissionState): PermissionState {
  if (raw === 'allow') return 'default'
  return pick(raw, PERMISSION_STATES, fallback)
}

/** Each category's name as the person reads it. */
export const PERMISSION_LABEL: Record<PermissionCategory, string> = {
  install: 'Package installs',
  network: 'Network access',
  download: 'Downloads',
  edit: 'Project edits',
  editOutside: 'Edits outside project',
  delete: 'Deleting files',
  commit: 'Git commits',
  push: 'Git push',
  gitDestructive: 'Force push & resets',
  deploy: 'Deploy & publish',
  dangerous: 'Dangerous commands',
}

/**
 * Every category Default (1.8.0): Project Sentinel overrides nothing, and Claude Code's own permission mode and
 * rules decide each action. Not "allow everything": Claude Code stays the authority.
 */
export const NATIVE_PERMISSIONS: Record<PermissionCategory, PermissionState> = {
  install: 'default',
  network: 'default',
  download: 'default',
  edit: 'default',
  editOutside: 'default',
  delete: 'default',
  commit: 'default',
  push: 'default',
  gitDestructive: 'default',
  deploy: 'default',
  dangerous: 'default',
}

/**
 * Project Sentinel's own Ask/Deny set before 1.8.0 (installs, downloads, edits outside the project, deletes,
 * pushes and deploys ask; destructive Git and dangerous commands are denied): the Guarded profile, and the
 * stricter built-ins (Frontier Max, Low Resource, Release / QA) keep it.
 */
export const LEGACY_PERMISSIONS: Record<PermissionCategory, PermissionState> = {
  install: 'ask',
  network: 'default',
  download: 'ask',
  edit: 'default',
  editOutside: 'ask',
  delete: 'ask',
  commit: 'default',
  push: 'ask',
  gitDestructive: 'deny',
  deploy: 'ask',
  dangerous: 'deny',
}

/** A fresh install's permissions (1.8.0): Claude Code's own, nothing added on top. */
export const DEFAULT_PERMISSIONS: Record<PermissionCategory, PermissionState> = NATIVE_PERMISSIONS

/**
 * Classic: every system as Project Sentinel set it before 1.7.0 (Autopilot and Frontier Max off), with 1.8.0's
 * native permissions (Claude Code decides). The built-in Classic profile, what an existing install keeps, and
 * the base stored settings are read against, so a group missing from an old store never turns something on by
 * itself (a store with no permissions group defers to Claude Code: nothing stricter is invented).
 */
export function classicSystems(): SystemSettings {
  return {
    autopilot: {
      enabled: false,
      thresholdMode: 'percent',
      thresholdTokens: 700_000,
      thresholdPercent: 70,
      continuation: 'clear',
      fallbackToCompact: false,
      handoffFile: DEFAULT_HANDOFF_FILE,
      autoContinue: true,
      waitMinutes: 20,
    },
    frontier: { enabled: false },
    qa: { enabled: false },
    guard: { enabled: false, strictness: 'standard', maxPerTurn: 2, maxPerSession: 12, modelCheck: true },
    agentModels: agentModelsOff(),
    subagents: { mode: 'unrestricted', limit: 2, countTeammates: true },
    focus: { enabled: true, tools: 'compact', results: false, diffs: false, spinner: true },
    resources: { level: 'off', cpu: 70, ram: 85, intervalSec: 3, enforcement: 'limit' },
    permissions: { ...DEFAULT_PERMISSIONS },
    progress: { milestones: true },
    answers: { style: 'standard' },
    cache: { keepWarm: false, maxIdleMinutes: 120, minTokens: 20_000, guardModelSwitch: true, stablePolicies: true, coldResume: true, coldResumeTokens: 100_000 },
    ops: { decisions: true, watchers: true, scout: 'suggest' },
  }
}

/**
 * The fresh-install defaults, Normal: opinionated where it protects a long run, native where Claude Code already
 * decides. Context Autopilot on, handing off at 70% to a fresh context that carries on by itself (a clear that
 * fails waits for the person: nothing compacts by itself); Frontier Max's policy on, at whatever effort the person
 * chose in Claude Code; the Decision Inbox, Watchers and run milestones on; every
 * Guardrail category Default (1.8.0: Claude Code's own permission mode and rules decide). The lazy-exit guard and
 * the Agent Model Policy are off.
 */
export function defaultSystems(): SystemSettings {
  const s = classicSystems()
  s.autopilot = { ...s.autopilot, enabled: true, thresholdMode: 'percent', thresholdPercent: 70, continuation: 'clear', autoContinue: true }
  s.frontier = { enabled: true }
  s.ops = { ...s.ops, decisions: true, watchers: true }
  s.progress = { milestones: true }
  return s
}

/**
 * The marker of the defaults settings were written under (see ControlRoomSettings.defaults): 2 for 1.7.0's,
 * 3 for 1.8.0's (native permissions), 4 for 2.0's (native effort, no compact fallback), 5 for 2.1.1's (Obsidian Glass on
 * Claude Desktop). An older store is brought forward once, at its load (core/migrations.ts).
 */
export const DEFAULTS_GENERATION = 5

export const NOTIFY_EVENTS = ['decision', 'handoff', 'budget', 'finding', 'watcher', 'done', 'usage'] as const satisfies readonly NotifyEvent[]

export const SECURITY_CATEGORIES = ['secrets', 'personal', 'commands', 'downloads', 'tampering', 'egress', 'injection', 'code', 'custom'] as const satisfies readonly SecurityCategory[]

/**
 * What each kind of finding may do, from the hooks that can really do it: a command can be asked about or refused
 * before it runs; text Claude is about to read can be masked; nothing can be undone after the fact.
 */
export const SECURITY_ACTIONS: Record<SecurityCategory, readonly SecurityAction[]> = {
  secrets: ['off', 'monitor', 'warn', 'ask', 'redact', 'block'],
  personal: ['off', 'monitor', 'warn', 'ask', 'redact', 'block'],
  commands: ['off', 'monitor', 'warn', 'ask', 'block'],
  downloads: ['off', 'monitor', 'warn', 'ask', 'block'],
  tampering: ['off', 'monitor', 'warn', 'ask', 'block'],
  egress: ['off', 'monitor', 'warn', 'ask', 'block'],
  injection: ['off', 'monitor', 'warn', 'redact'],
  code: ['off', 'monitor', 'warn'],
  custom: ['off', 'monitor', 'warn', 'ask', 'redact', 'block'],
}

/** Once Security is turned on: it watches and tells, and stops nothing until the person chooses that. */
export const DEFAULT_SECURITY_ACTIONS: Record<SecurityCategory, SecurityAction> = {
  secrets: 'warn',
  personal: 'off',
  commands: 'warn',
  downloads: 'warn',
  tampering: 'warn',
  egress: 'monitor',
  injection: 'warn',
  code: 'monitor',
  custom: 'warn',
}

/** A fresh install's settings: Normal. */
export function defaultSettings(): Settings {
  return {
    version: 1,
    defaults: DEFAULTS_GENERATION,
    profile: 'normal',
    ...defaultSystems(),
    analytics: { enabled: true, keepDays: 180 },
    runtime: { services: true },
    supervisor: { signals: true, calls: 'essential', perRun: 24 },
    notify: { enabled: true, events: { decision: true, handoff: true, budget: true, finding: true, watcher: true, done: false, usage: false }, quietFrom: null, quietTo: null },
    security: { enabled: false, actions: { ...DEFAULT_SECURITY_ACTIONS }, rules: [], exceptions: [] },
    extensions: { smart: 'suggest', packs: [] },
    ui: { hud: 'band', hudSize: 'standard', toasts: true, openOnStart: false, liveLoad: true, companion: false, reducedMotion: false, desktopTheme: 'obsidian' },
    customProfiles: [],
  }
}

/** An install that used Project Sentinel before 1.7.0 without saving a setting: Classic, so nothing changes for it. */
export function classicSettings(): Settings {
  return { ...defaultSettings(), ...classicSystems(), profile: 'classic' }
}

// ---------------------------------------------------------------------------
// Normalisation: never trust what the store hands back.

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d)

const num = (v: unknown, d: number, min: number, max: number, isInteger = true): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return d
  const n = isInteger ? Math.round(v) : v
  return Math.min(max, Math.max(min, n))
}

const pick = <T extends string>(v: unknown, allowed: readonly T[], d: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : d

const str = (v: unknown, d: string, maxLength = 200): string =>
  typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, maxLength) : d

/** A relative path inside the project: no drive, no root, no `..` segments. */
export function safeRelativePath(v: unknown, d: string): string {
  const s = str(v, d, 200).replace(/\\/g, '/')
  const isUnsafe =
    s.startsWith('/') || /^[A-Za-z]:/.test(s) || s.split('/').some(part => part === '..') || /[\0<>|"?*]/.test(s)
  return isUnsafe ? d : s
}

function normalizeSystems(raw: unknown, base: SystemSettings): SystemSettings {
  const r = isRecord(raw) ? raw : {}
  const ap = isRecord(r.autopilot) ? r.autopilot : {}
  const fr = isRecord(r.frontier) ? r.frontier : {}
  const qa = isRecord(r.qa) ? r.qa : {}
  const gu = isRecord(r.guard) ? r.guard : {}
  // The Agent Model Policy; a store from before 1.8.0 has the Model router instead, whose subagent choices carry over.
  const am = isRecord(r.agentModels) ? r.agentModels : (policyFromRouter(r.router) ?? {})
  const amo = Array.isArray(am.overrides) ? am.overrides : []
  const sa = isRecord(r.subagents) ? r.subagents : {}
  const fo = isRecord(r.focus) ? r.focus : {}
  const re = isRecord(r.resources) ? r.resources : {}
  const pe = isRecord(r.permissions) ? r.permissions : {}
  const pr = isRecord(r.progress) ? r.progress : {}
  const an = isRecord(r.answers) ? r.answers : {}
  const ca = isRecord(r.cache) ? r.cache : {}
  const op = isRecord(r.ops) ? r.ops : {}

  const permissions = {} as Record<PermissionCategory, PermissionState>
  // A category not stored takes the base's state; one stored but unreadable (a corrupt store) keeps the safe
  // reading, Project Sentinel's own stricter state, never a quietly looser Default.
  for (const category of PERMISSION_CATEGORIES) permissions[category] = pe[category] === undefined ? base.permissions[category] : permissionStateOf(pe[category], LEGACY_PERMISSIONS[category])

  return {
    autopilot: {
      enabled: bool(ap.enabled, base.autopilot.enabled),
      thresholdMode: pick(ap.thresholdMode, ['tokens', 'percent'] as const, base.autopilot.thresholdMode),
      thresholdTokens: num(ap.thresholdTokens, base.autopilot.thresholdTokens, 10_000, 10_000_000),
      thresholdPercent: num(ap.thresholdPercent, base.autopilot.thresholdPercent, 10, 95),
      continuation: pick(ap.continuation, ['clear', 'compact', 'manual'] as const, base.autopilot.continuation),
      fallbackToCompact: bool(ap.fallbackToCompact, base.autopilot.fallbackToCompact),
      handoffFile: safeRelativePath(ap.handoffFile, base.autopilot.handoffFile),
      autoContinue: bool(ap.autoContinue, base.autopilot.autoContinue),
      waitMinutes: num(ap.waitMinutes, base.autopilot.waitMinutes, 0, 240),
    },
    // The effort fields a store from before 2.0 holds are dropped here, in the settings and in custom profiles alike.
    frontier: { enabled: bool(fr.enabled, base.frontier.enabled) },
    qa: { enabled: bool(qa.enabled, base.qa.enabled) },
    guard: {
      enabled: bool(gu.enabled, base.guard.enabled),
      strictness: pick(gu.strictness, ['lenient', 'standard', 'strict'] as const, base.guard.strictness),
      maxPerTurn: num(gu.maxPerTurn, base.guard.maxPerTurn, 1, 5),
      maxPerSession: num(gu.maxPerSession, base.guard.maxPerSession, 1, 50),
      modelCheck: bool(gu.modelCheck, base.guard.modelCheck),
    },
    agentModels: {
      enabled: bool(am.enabled, base.agentModels.enabled),
      explore: pick(am.explore, AGENT_MODEL_CHOICES, base.agentModels.explore),
      research: pick(am.research, AGENT_MODEL_CHOICES, base.agentModels.research),
      planning: pick(am.planning, AGENT_MODEL_CHOICES, base.agentModels.planning),
      implementation: pick(am.implementation, AGENT_MODEL_CHOICES, base.agentModels.implementation),
      debugging: pick(am.debugging, AGENT_MODEL_CHOICES, base.agentModels.debugging),
      review: pick(am.review, AGENT_MODEL_CHOICES, base.agentModels.review),
      security: pick(am.security, AGENT_MODEL_CHOICES, base.agentModels.security),
      general: pick(am.general, AGENT_MODEL_CHOICES, base.agentModels.general),
      overrides: amo
        .filter(isRecord)
        .map(o => ({ type: str(o.type, '', 60), model: pick(o.model, AGENT_MODEL_CHOICES, 'agent') }))
        .filter(o => o.type !== '')
        .slice(0, 12),
    },
    subagents: {
      mode: pick(sa.mode, ['unrestricted', 'block', 'ask', 'limit'] as const, base.subagents.mode),
      limit: num(sa.limit, base.subagents.limit, 1, 16),
      countTeammates: bool(sa.countTeammates, base.subagents.countTeammates),
    },
    focus: {
      enabled: bool(fo.enabled, base.focus.enabled),
      tools: pick(fo.tools, ['compact', 'hidden'] as const, base.focus.tools),
      results: bool(fo.results, base.focus.results),
      diffs: bool(fo.diffs, base.focus.diffs),
      spinner: bool(fo.spinner, base.focus.spinner),
    },
    resources: {
      level: pick(re.level, ['off', 'low', 'medium', 'high', 'custom'] as const, base.resources.level),
      cpu: num(re.cpu, base.resources.cpu, 10, 100),
      ram: num(re.ram, base.resources.ram, 10, 100),
      intervalSec: num(re.intervalSec, base.resources.intervalSec, 2, 60),
      enforcement: pick(re.enforcement, ['inform', 'limit', 'strict'] as const, base.resources.enforcement),
    },
    permissions,
    progress: { milestones: bool(pr.milestones, base.progress.milestones) },
    answers: { style: pick(an.style, ANSWER_STYLES, base.answers.style) },
    cache: {
      keepWarm: bool(ca.keepWarm, base.cache.keepWarm),
      maxIdleMinutes: num(ca.maxIdleMinutes, base.cache.maxIdleMinutes, 15, 480),
      minTokens: num(ca.minTokens, base.cache.minTokens, 5_000, 1_000_000),
      guardModelSwitch: bool(ca.guardModelSwitch, base.cache.guardModelSwitch),
      stablePolicies: bool(ca.stablePolicies, base.cache.stablePolicies),
      coldResume: bool(ca.coldResume, base.cache.coldResume),
      coldResumeTokens: num(ca.coldResumeTokens, base.cache.coldResumeTokens, 20_000, 2_000_000),
    },
    ops: {
      decisions: bool(op.decisions, base.ops.decisions),
      watchers: bool(op.watchers, base.ops.watchers),
      scout: pick(op.scout, WATCHER_SCOUTS, base.ops.scout),
    },
  }
}

function normalizeCustomProfiles(raw: unknown): CustomProfile[] {
  if (!Array.isArray(raw)) return []
  const out: CustomProfile[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!isRecord(item)) continue
    const name = str(item.name, '', 40)
    if (name === '') continue
    const id = slugOf(name)
    if (seen.has(id)) continue
    seen.add(id)
    out.push({
      id,
      name,
      createdAt: num(item.createdAt, 0, 0, Number.MAX_SAFE_INTEGER),
      systems: normalizeSystems(item.systems, classicSystems()),
    })
    if (out.length >= 12) break
  }
  return out
}

const strings = (v: unknown, max: number, length = 120): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x !== '' && x.length <= length))].slice(0, max) : [])

const SEVERITIES = ['low', 'medium', 'high', 'critical'] as const

function normalizeSecurity(raw: unknown, d: SecuritySettings): SecuritySettings {
  const r = isRecord(raw) ? raw : {}
  const a = isRecord(r.actions) ? r.actions : {}
  const actions = Object.fromEntries(SECURITY_CATEGORIES.map(c => [c, pick(a[c], SECURITY_ACTIONS[c], d.actions[c])])) as SecuritySettings['actions']
  const rules = (Array.isArray(r.rules) ? r.rules : [])
    .filter(isRecord)
    .map((x): CustomSecurityRule => ({
      id: str(x.id, '', 40),
      name: str(x.name, '', 60),
      kind: pick(x.kind, ['regex', 'keyword', 'path', 'domain'] as const, 'keyword'),
      pattern: str(x.pattern, '', 300),
      severity: pick(x.severity, SEVERITIES, 'medium'),
      action: pick(x.action, SECURITY_ACTIONS.custom, 'warn'),
      project: typeof x.project === 'string' ? x.project.slice(0, 20) : null,
      enabled: bool(x.enabled, true),
    }))
    .filter(x => x.id !== '' && x.name !== '' && x.pattern !== '')
    .slice(0, 40)
  const exceptions = (Array.isArray(r.exceptions) ? r.exceptions : [])
    .filter(isRecord)
    .map((x): SecurityException => ({ id: str(x.id, '', 40), rule: str(x.rule, '', 80), match: typeof x.match === 'string' ? x.match.slice(0, 200) : null, project: typeof x.project === 'string' ? x.project.slice(0, 20) : null, reason: str(x.reason, '', 200), at: num(x.at, 0, 0, Number.MAX_SAFE_INTEGER) }))
    // One with neither a value nor a project would switch the rule off everywhere: that is the category's own setting.
    .filter(x => x.id !== '' && x.rule !== '' && (x.match !== null || x.project !== null))
    .slice(0, 100)
  return { enabled: bool(r.enabled, d.enabled), actions, rules, exceptions }
}

function normalizePacks(raw: unknown): CapabilityPack[] {
  return (Array.isArray(raw) ? raw : [])
    .filter(isRecord)
    .map(p => ({ id: slugOf(str(p.name, '', 40)), name: str(p.name, '', 40), tagline: str(p.tagline, 'Saved by you', 100), keep: strings(p.keep, 80), hide: strings(p.hide, 80) }))
    .filter((p, i, all) => p.name !== '' && all.findIndex(x => x.id === p.id) === i)
    .slice(0, 12)
}

/** A profile id from a name: lowercase letters, digits and dashes. */
export function slugOf(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
  return slug === '' ? 'profile' : slug
}

/** Any value to complete, valid Settings; unknown keys are dropped. */
export function normalizeSettings(raw: unknown): Settings {
  const d = defaultSettings()
  if (!isRecord(raw)) return d
  const ui = isRecord(raw.ui) ? raw.ui : {}
  const analytics = isRecord(raw.analytics) ? raw.analytics : {}
  const runtime = isRecord(raw.runtime) ? raw.runtime : {}
  const supervisor = isRecord(raw.supervisor) ? raw.supervisor : {}
  const notify = isRecord(raw.notify) ? raw.notify : {}
  const events = isRecord(notify.events) ? notify.events : {}
  const extensions = isRecord(raw.extensions) ? raw.extensions : {}
  const hour = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 23 ? v : null)
  return {
    version: 1,
    // Stored settings without the marker were written before 1.7.0 (ensureLoaded relabels their Normal as Classic).
    defaults: num(raw.defaults, 1, 1, DEFAULTS_GENERATION),
    profile: str(raw.profile, d.profile, 60),
    // Stored settings are read against Classic: a group an older version did not save is never turned on by the new defaults.
    ...normalizeSystems(raw, classicSystems()),
    analytics: { enabled: bool(analytics.enabled, d.analytics.enabled), keepDays: num(analytics.keepDays, d.analytics.keepDays, 7, 400) },
    runtime: { services: bool(runtime.services, d.runtime.services) },
    supervisor: { signals: bool(supervisor.signals, d.supervisor.signals), calls: pick(supervisor.calls, ['off', 'essential'] as const, d.supervisor.calls), perRun: num(supervisor.perRun, d.supervisor.perRun, 1, 200) },
    notify: {
      enabled: bool(notify.enabled, d.notify.enabled),
      events: Object.fromEntries(NOTIFY_EVENTS.map(k => [k, bool(events[k], d.notify.events[k])])) as Settings['notify']['events'],
      quietFrom: hour(notify.quietFrom),
      quietTo: hour(notify.quietTo),
    },
    security: normalizeSecurity(raw.security, d.security),
    extensions: { smart: pick(extensions.smart, ['manual', 'suggest', 'auto'] as const, d.extensions.smart), packs: normalizePacks(extensions.packs) },
    ui: {
      hud: pick(ui.hud, ['band', 'status', 'both', 'off'] as const, d.ui.hud),
      hudSize: pick(ui.hudSize, ['compact', 'standard', 'expanded'] as const, d.ui.hudSize),
      toasts: bool(ui.toasts, d.ui.toasts),
      openOnStart: bool(ui.openOnStart, d.ui.openOnStart),
      liveLoad: bool(ui.liveLoad, d.ui.liveLoad),
      companion: bool(ui.companion, d.ui.companion),
      reducedMotion: bool(ui.reducedMotion, d.ui.reducedMotion),
      // Claude Desktop's finish (ui/desk/finish.ts): an absent or unknown value is the default, Obsidian Glass.
      desktopTheme: pick(ui.desktopTheme, ['glass', 'obsidian', 'frosted', 'graphite', 'darkFrost'] as const, d.ui.desktopTheme),
    },
    customProfiles: normalizeCustomProfiles(raw.customProfiles),
  }
}

export function systemsOf(settings: Settings): SystemSettings {
  return {
    autopilot: settings.autopilot,
    frontier: settings.frontier,
    qa: settings.qa,
    guard: settings.guard,
    agentModels: settings.agentModels,
    subagents: settings.subagents,
    focus: settings.focus,
    resources: settings.resources,
    permissions: settings.permissions,
    progress: settings.progress,
    answers: settings.answers,
    cache: settings.cache,
    ops: settings.ops,
  }
}

/** Structural equality for plain JSON data. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]))
  }
  const ka = Object.keys(a as object)
  const kb = Object.keys(b as object)
  if (ka.length !== kb.length) return false
  return ka.every(k => deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}

/** A deep copy of plain JSON data. */
export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T
