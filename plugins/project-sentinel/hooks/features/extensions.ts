/**
 * Extensions: what Claude has access to (skills, MCP servers, plugins, single tools), as Claude Code itself lists it,
 * and the person's choices about it for a project.
 *
 * Every choice only narrows. A hidden extension is never offered, a light skill is listed by its name alone, a held
 * server is not connected; nothing here installs, signs in, or brings back what Claude Code, a managed setting or the
 * person's own settings keep away. What Claude is offered is part of the cached prompt, so a choice takes effect at the
 * next fresh context unless the person says now.
 *
 * Figures are Claude Code's own estimates (`$.session.usage({ breakdown: 'summary' })`, counted on this machine).
 * A deferred tool's schema is outside the context until Claude loads it, so hiding one saves nothing until then: the
 * row says so instead of claiming the tokens.
 *
 * Recommendations are rules over what was used here. No model is asked.
 *
 * Pure: the Runtime gathers, keeps the choices per project, and answers Claude Code's questions with them.
 */

import type { CapabilityPack } from '../../types'
import { clean } from '../core/text'

export type ExtensionKind = 'mcp' | 'skill' | 'plugin' | 'tool'

/** How much of an extension Claude sees. Skills have all four; a server or a tool is on or off. */
export type Visibility = 'auto' | 'light' | 'manual' | 'off'

/** A project's choices (`ext.p.v1.<project>`), by id ("mcp:github", "skill:review", "tool:WebSearch"). */
export type Choices = {
  v: 1
  off: string[]
  light: string[]
  manual: string[]
  /** Servers not to connect at a session's start. */
  held: string[]
  /** Never recommended for hiding, and kept by every pack. */
  pinned: string[]
  /** Hidden from one kind of agent alone: its category or type, and the ids. */
  agents: { kind: string; off: string[] }[]
  /** The pack applied last, by its id; null after a change by hand. */
  pack: string | null
}

export const emptyChoices = (): Choices => ({ v: 1, off: [], light: [], manual: [], held: [], pinned: [], agents: [], pack: null })

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const ids = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && /^(mcp|skill|tool|plugin):.+/.test(x) && x.length <= 140))].slice(0, 300) : [])

export function choicesOf(raw: unknown): Choices {
  const r = isRecord(raw) ? raw : {}
  return {
    v: 1,
    off: ids(r.off),
    light: ids(r.light),
    manual: ids(r.manual),
    held: ids(r.held),
    pinned: ids(r.pinned),
    agents: (Array.isArray(r.agents) ? r.agents : [])
      .filter(isRecord)
      .map(a => ({ kind: typeof a.kind === 'string' ? a.kind.slice(0, 60) : '', off: ids(a.off) }))
      .filter(a => a.kind !== '' && a.off.length > 0)
      .slice(0, 24),
    pack: typeof r.pack === 'string' ? r.pack.slice(0, 40) : null,
  }
}

/** Tools no choice hides: without them Claude could not work, load what it needs, or keep the run. */
export const PROTECTED: ReadonlySet<string> = new Set(['Read', 'Edit', 'Write', 'Bash', 'PowerShell', 'Glob', 'Grep', 'ToolSearch', 'Skill', 'TaskStop', 'AskUserQuestion', 'ExitPlanMode'])
const OWN_PREFIX = 'mcp__project-sentinel__'

/** The MCP server a tool belongs to, as its name spells it; null for a built-in. */
export const serverOf = (tool: string): string | null => /^mcp__(.+?)__/.exec(tool)?.[1] ?? null

/** A server's name as tool names spell it ("claude.ai Gmail" → "claude_ai_Gmail"). */
export const spelled = (server: string): string => server.replace(/[^a-zA-Z0-9_-]/g, '_')

export const idOfServer = (server: string): string => `mcp:${spelled(server)}`

/** Whether a tool may be offered, by the choices in force: to the main conversation, or to an agent of this kind. */
export function isToolOffered(tool: string, choices: Choices, agent: { type: string; category: string } | null): boolean {
  if (PROTECTED.has(tool) || tool.startsWith(OWN_PREFIX)) return true
  const server = serverOf(tool)
  const isOff = (off: readonly string[]) => off.includes(`tool:${tool}`) || (server !== null && off.includes(`mcp:${server}`))
  if (isOff(choices.off)) return false
  if (agent === null) return true
  return !choices.agents.some(a => (a.kind.toLowerCase() === agent.type.toLowerCase() || a.kind === agent.category) && isOff(a.off))
}

/** Whether a server may connect at a session's start: one held or hidden here is not dialled. */
export const isServerHeld = (server: string, choices: Choices): boolean => choices.held.includes(idOfServer(server)) && !choices.pinned.includes(idOfServer(server))

// ---------------------------------------------------------------------------
// Skills: the list of them Claude is given, and Claude Code's own `skillOverrides` for one turned off whole

/** Where an entry of the listing begins: "- name: description", "- folder (name): description", or a name alone. */
const ENTRY = /^- (?:\S+(?: \([^()\n]*\))?(?:: |:?$)|[^:\n]{1,64}: )/

const isEntryOf = (line: string, name: string): boolean => line === `- ${name}` || line.startsWith(`- ${name}: `) || line === `- ${name}:` || line.startsWith(`- ${name} (`)

/**
 * The skill listing Claude Code is about to give a context, with this project's choices carried out: an entry that is the
 * person's alone or off is left out with its description, a light one keeps its name. Everything else stays as Claude Code
 * wrote it, and a listing with nothing to change comes back as it was. An entry ends where the next begins; the last one at
 * the first empty line, so a closing remark stays.
 */
export function narrowedListing(text: string, choices: Choices): string {
  const names = (list: readonly string[]) => list.filter(id => id.startsWith('skill:')).map(id => id.slice(6))
  const hidden = [...names(choices.off), ...names(choices.manual)]
  const light = names(choices.light)
  if (hidden.length + light.length === 0) return text
  const lines = text.split('\n')
  const starts = lines.map((l, i) => (ENTRY.test(l) ? i : -1)).filter(i => i >= 0)
  const last = starts.at(-1)
  const out: string[] = []
  let isChanged = false
  for (let i = 0; i < lines.length; ) {
    const line = lines[i]!
    const isHidden = hidden.some(n => isEntryOf(line, n))
    const lightName = isHidden ? undefined : light.find(n => isEntryOf(line, n))
    if (!isHidden && lightName === undefined) {
      out.push(line)
      i++
      continue
    }
    const empty = lines.indexOf('', i)
    const end = i === last ? (empty < 0 ? lines.length : empty) : (starts.find(s => s > i) ?? lines.length)
    const kept = lightName === undefined ? null : `- ${lightName}${/^ \([^()\n]*\)/.exec(line.slice(2 + lightName.length))?.[0] ?? ''}`
    if (kept !== null) out.push(kept)
    isChanged ||= kept !== line || end > i + 1
    i = end
  }
  return isChanged ? out.join('\n') : text
}

const STRICTEST = 'off'

/**
 * The settings with the skills turned off here added to `skillOverrides`, which also takes them out of the person's own
 * menu. Claude Code reads it when a session starts. Only ever stricter than what the settings say, so no one's own entry is
 * loosened; the same object comes back when there is nothing to add.
 */
export function withSkillsOff<T extends object>(settings: T, choices: Choices): T {
  const now = (settings as Record<string, unknown>).skillOverrides
  const has: Record<string, unknown> = isRecord(now) ? now : {}
  const more = choices.off.filter(id => id.startsWith('skill:')).map(id => id.slice(6)).filter(name => has[name] !== STRICTEST)
  return more.length === 0 ? settings : { ...settings, skillOverrides: { ...has, ...Object.fromEntries(more.map(name => [name, STRICTEST])) } }
}

// ---------------------------------------------------------------------------
// The inventory

export type InventoryInput = {
  tools: readonly { name: string; mcp?: boolean }[]
  commands: readonly { name: string; source: string; plugin?: string }[]
  /** Claude Code's own lists (2.1.333); null where it gives none. */
  servers: readonly { name: string; scope: string; state: string }[] | null
  plugins: readonly { name: string; scope: string; state: string }[] | null
  /** The local breakdown of the context (Claude Code's estimate); null when it could not be read. */
  breakdown: { mcpTools: readonly { name: string; serverName: string; tokens: number; isLoaded: boolean }[]; skills: readonly { name: string; source: string; pluginName?: string; tokens: number }[]; /** Claude Code's own tools that wait to be loaded; absent where it does not itemize them. */ deferredTools?: readonly { name: string; tokens: number; isLoaded: boolean }[] } | null
  /** `skillOverrides` as the settings hold it, and the names a managed policy sets. */
  overrides: Record<string, unknown>
  managed: readonly string[]
  /** Uses here ("mcp:github": 12), and in how many contexts this project was counted. */
  uses: Record<string, number>
  contexts: number
  choices: Choices
  /** Servers this session's start held back for a choice made earlier. */
  heldNow: readonly string[]
  /** Skills Claude Code left out altogether when this session started, for a choice made earlier. */
  offNow?: readonly string[]
}

export type ExtensionRow = {
  id: string
  kind: ExtensionKind
  name: string
  /** Where it comes from, in words ("your settings", "this project", "plugin easel", "claude.ai", "built in", "managed"). */
  origin: string
  /** How it stands, as Claude Code says it; null where it does not. */
  state: 'connected' | 'pending' | 'failed' | 'needs-auth' | 'disabled' | 'held' | 'enabled' | null
  visibility: Visibility
  isPinned: boolean
  /** A managed setting decides it: shown, never offered as a choice. */
  isManaged: boolean
  /** Only its plugin can be turned off, not it alone (Claude Code's rule for plugin skills). */
  isWholePlugin: boolean
  /** An MCP server's tools: how many, and how many are in the context now (the rest wait to be loaded). */
  tools: number | null
  loaded: number | null
  uses: number
  /** Claude Code's estimate of what it takes of every request now; null where it gives none. */
  tokens: number | null
  note: string | null
}

const SCOPE_WORDS: Record<string, string> = { user: 'your settings', project: 'this project', local: 'this project, yours alone', plugin: 'a plugin', managed: 'managed by your organization', builtin: 'built in', bundled: 'built in', synced: 'claude.ai', claudeai: 'claude.ai', connector: 'claude.ai', session: 'this session', policy: 'managed by your organization', dynamic: 'this session' }
const originWords = (scope: string): string => SCOPE_WORDS[scope.toLowerCase()] ?? SCOPE_WORDS[scope.toLowerCase().replace(/settings$/, '')] ?? clean(scope, 40)

const STATES = ['connected', 'pending', 'failed', 'needs-auth', 'disabled', 'enabled'] as const
const stateOf = (s: string): ExtensionRow['state'] => STATES.find(x => x === s) ?? null

export const visibilityOf = (id: string, c: Choices): Visibility => (c.off.includes(id) ? 'off' : c.manual.includes(id) ? 'manual' : c.light.includes(id) ? 'light' : 'auto')

export const BACK_LATER = 'It was off when this session started: it comes back with the next one'

/** Everything Claude Code lists, with the choices and the use of each. Nothing is listed that it does not name. */
export function inventory(i: InventoryInput): ExtensionRow[] {
  const c = i.choices
  const rows: ExtensionRow[] = []
  const base = (id: string, kind: ExtensionKind, name: string): ExtensionRow => ({ id, kind, name, origin: '', state: null, visibility: visibilityOf(id, c), isPinned: c.pinned.includes(id), isManaged: false, isWholePlugin: false, tools: null, loaded: null, uses: i.uses[id] ?? 0, tokens: null, note: null })

  // MCP servers: Claude Code's own list where it gives one, with every server a tool names that the list does not.
  const named = new Map<string, { name: string; scope: string; state: string | null }>()
  for (const s of i.servers ?? []) named.set(spelled(s.name), { name: s.name, scope: s.scope, state: s.state })
  for (const t of i.breakdown?.mcpTools ?? []) if (!named.has(spelled(t.serverName))) named.set(spelled(t.serverName), { name: t.serverName, scope: '', state: null })
  for (const t of i.tools) {
    const server = serverOf(t.name)
    if (server !== null && !named.has(server)) named.set(server, { name: server, scope: '', state: null })
  }
  for (const [key, s] of named) {
    if (key === 'project-sentinel') continue
    const id = `mcp:${key}`
    const own = (i.breakdown?.mcpTools ?? []).filter(t => spelled(t.serverName) === key)
    const count = own.length > 0 ? own.length : i.tools.filter(t => serverOf(t.name) === key).length
    const isHeld = i.heldNow.includes(id)
    rows.push({
      ...base(id, 'mcp', s.name),
      origin: s.scope === '' ? 'this session' : originWords(s.scope),
      state: isHeld ? 'held' : s.state === null ? null : stateOf(s.state),
      isManaged: /managed|policy/i.test(s.scope),
      tools: count === 0 ? null : count,
      loaded: own.length === 0 ? null : own.filter(t => t.isLoaded).length,
      tokens: own.length === 0 ? null : own.filter(t => t.isLoaded).reduce((n, t) => n + t.tokens, 0),
      note: isHeld ? 'not connected in this session' : s.state === 'needs-auth' ? 'Claude Code’s /mcp signs you in' : s.state === 'failed' ? 'Claude Code’s /mcp says why' : null,
    })
  }

  // Skills.
  const skills = new Map<string, { source: string; plugin?: string; tokens: number | null }>()
  for (const s of i.breakdown?.skills ?? []) skills.set(s.name, { source: s.source, ...(s.pluginName === undefined ? {} : { plugin: s.pluginName }), tokens: s.tokens })
  for (const id of [...c.off, ...c.manual, ...(i.offNow ?? [])]) if (id.startsWith('skill:') && !skills.has(id.slice(6))) skills.set(id.slice(6), { source: '', tokens: 0 })
  for (const [name, s] of skills) {
    const id = `skill:${name}`
    const set = i.overrides[name]
    const isManaged = i.managed.includes(name)
    const isPlugin = s.plugin !== undefined || s.source === 'plugin'
    rows.push({
      ...base(id, 'skill', name),
      origin: isPlugin ? `plugin ${s.plugin ?? ''}`.trim() : s.source === '' ? 'hidden here' : originWords(s.source),
      state: null,
      isManaged,
      isWholePlugin: isPlugin,
      tokens: s.tokens,
      note: isManaged ? 'Set by your organization' : i.offNow?.includes(id) === true && visibilityOf(id, c) !== 'off' ? BACK_LATER : isPlugin ? 'Comes with its plugin: turn the whole plugin off in /plugin' : typeof set === 'string' && set !== 'on' && visibilityOf(id, c) === 'auto' ? `Your settings already say ${set}` : null,
    })
  }

  // Plugins: shown with how they stand; Claude Code's own /plugin turns them on and off.
  for (const p of i.plugins ?? []) {
    if (p.name.startsWith('cc-plugin-') && p.scope === 'builtin') continue
    const isOwn = p.name === 'project-sentinel'
    rows.push({ ...base(`plugin:${p.name}`, 'plugin', p.name), origin: originWords(p.scope), state: stateOf(p.state), isManaged: p.scope === 'managed', isWholePlugin: true, uses: 0, note: isOwn ? 'This plugin' : p.state === 'failed' ? 'On, with an error: /plugin says why' : null })
  }

  // Single tools the person may hide: Claude Code's own, beyond the protected ones.
  for (const t of i.tools) {
    if (serverOf(t.name) !== null || PROTECTED.has(t.name)) continue
    const waits = i.breakdown?.deferredTools?.find(d => d.name === t.name)
    rows.push({ ...base(`tool:${t.name}`, 'tool', t.name), origin: 'built in', loaded: waits === undefined ? null : waits.isLoaded ? 1 : 0 })
  }
  for (const id of c.off) if (id.startsWith('tool:') && !rows.some(r => r.id === id)) rows.push({ ...base(id, 'tool', id.slice(5)), origin: 'hidden here' })
  return rows
}

// ---------------------------------------------------------------------------
// Changing a choice

/** The choices with one extension's visibility set. A change by hand leaves the pack. */
export function withVisibility(c: Choices, id: string, v: Visibility): Choices {
  const without = (list: readonly string[]) => list.filter(x => x !== id)
  const isSkill = id.startsWith('skill:')
  const to = isSkill ? v : v === 'auto' ? 'auto' : 'off'
  return {
    ...c,
    off: to === 'off' ? [...without(c.off), id] : without(c.off),
    light: to === 'light' ? [...without(c.light), id] : without(c.light),
    manual: to === 'manual' ? [...without(c.manual), id] : without(c.manual),
    pinned: to === 'auto' ? [...c.pinned] : without(c.pinned),
    pack: null,
  }
}

export const withPinned = (c: Choices, id: string, isPinned: boolean): Choices => ({ ...(isPinned ? withVisibility(c, id, 'auto') : c), pinned: isPinned ? [...c.pinned.filter(x => x !== id), id] : c.pinned.filter(x => x !== id), held: isPinned ? c.held.filter(x => x !== id) : c.held, pack: null })

export const withHeld = (c: Choices, id: string, isHeld: boolean): Choices => ({ ...c, held: isHeld ? [...c.held.filter(x => x !== id), id] : c.held.filter(x => x !== id), pinned: isHeld ? c.pinned.filter(x => x !== id) : c.pinned, pack: null })

/** One kind of agent may not use an extension (or may again). */
export function withAgentOff(c: Choices, kind: string, id: string, isOff: boolean): Choices {
  const own = c.agents.find(a => a.kind === kind)?.off ?? []
  const off = isOff ? [...own.filter(x => x !== id), id] : own.filter(x => x !== id)
  return { ...c, agents: [...c.agents.filter(a => a.kind !== kind), ...(off.length === 0 ? [] : [{ kind, off }])] }
}

/** What differs between two sets of choices, in words, one line each. */
export function choiceDiff(a: Choices, b: Choices): { id: string; label: string; from: string; to: string }[] {
  const words: Record<Visibility, string> = { auto: 'Auto', light: 'Light', manual: 'Manual', off: 'Off' }
  const all = [...new Set([a.off, a.light, a.manual, b.off, b.light, b.manual].flat())]
  const out = all.map(id => ({ id, label: labelOf(id), from: words[visibilityOf(id, a)], to: words[visibilityOf(id, b)] })).filter(d => d.from !== d.to)
  for (const id of new Set([...a.held, ...b.held])) if (a.held.includes(id) !== b.held.includes(id)) out.push({ id: `held:${id}`, label: `${labelOf(id)} connection`, from: a.held.includes(id) ? 'Held' : 'Connects', to: b.held.includes(id) ? 'Held' : 'Connects' })
  return out
}

/** What differs in the prompt itself: a held connection counts from the next session on, so it is no part of this one's. */
export const promptDiff = (a: Choices, b: Choices): ReturnType<typeof choiceDiff> => choiceDiff(a, b).filter(d => !d.id.startsWith('held:'))

/**
 * Whether a choice about this extension leaves a cached prompt as it is: its tools are not in the prompt (they wait to be
 * loaded, or it offers none), so Claude Code only adds a line saying they are gone or there. Seen in real requests (docs/CAPABILITIES.md).
 */
export const isFreeToChange = (row: Pick<ExtensionRow, 'kind' | 'loaded' | 'tools'> | undefined): boolean => row !== undefined && ((row.kind === 'mcp' && row.tools === null) || (row.kind !== 'skill' && row.loaded === 0))

/** The choices in force with these extensions brought to what was chosen, and nothing else of it. */
export const withItems = (inForce: Choices, desired: Choices, list: readonly string[]): Choices => ({ ...list.reduce((c, id) => withVisibility(c, id, visibilityOf(id, desired)), inForce), pack: desired.pack })

/** The choices that wait, dropped: what this context has stays, with the pins, limits and holds made since that do not argue with it. */
export const withoutPending = (inForce: Choices, desired: Choices): Choices => ({
  ...inForce,
  agents: desired.agents,
  held: desired.held,
  pinned: [...new Set([...inForce.pinned, ...desired.pinned])].filter(id => visibilityOf(id, inForce) === 'auto' && !desired.held.includes(id)),
})

/**
 * One change of many choices at once (a pack, Automatic), as what it did to each extension. Enough to take back that change
 * and nothing the person chose since.
 */
export type ManyChange = {
  what: string
  at: number
  /** Automatic made it: taken back, it is not made again. */
  isAutomatic: boolean
  pack: { from: string | null; to: string | null }
  items: { id: string; from: Visibility; to: Visibility }[]
  /** Servers it let connect again, which were held before it. */
  released: string[]
}

export function changeBetween(a: Choices, b: Choices, input: { what: string; at: number; isAutomatic: boolean }): ManyChange | null {
  const items = promptDiff(a, b).map(d => ({ id: d.id, from: visibilityOf(d.id, a), to: visibilityOf(d.id, b) }))
  const released = a.held.filter(id => !b.held.includes(id))
  if (items.length === 0 && released.length === 0 && a.pack === b.pack) return null
  return { ...input, pack: { from: a.pack, to: b.pack }, items, released }
}

/** The choices with that change taken back: an extension chosen otherwise since stays as it was chosen. */
export function takenBack(c: Choices, change: ManyChange): Choices {
  let out = c
  for (const i of change.items) if (visibilityOf(i.id, c) === i.to) out = withVisibility(out, i.id, i.from)
  for (const id of change.released) if (!c.held.includes(id) && !c.pinned.includes(id)) out = withHeld(out, id, true)
  return { ...out, pack: c.pack === change.pack.to ? change.pack.from : c.pack }
}

const VISIBILITIES: readonly Visibility[] = ['auto', 'light', 'manual', 'off']
const visibilityFrom = (v: unknown): Visibility => VISIBILITIES.find(x => x === v) ?? 'auto'

export function changeOf(raw: unknown): ManyChange | null {
  if (!isRecord(raw) || typeof raw.what !== 'string' || typeof raw.at !== 'number' || !Array.isArray(raw.items)) return null
  const pack = isRecord(raw.pack) ? raw.pack : {}
  const name = (v: unknown): string | null => (typeof v === 'string' ? v.slice(0, 40) : null)
  return {
    what: raw.what.slice(0, 200),
    at: raw.at,
    isAutomatic: raw.isAutomatic === true,
    pack: { from: name(pack.from), to: name(pack.to) },
    items: raw.items.filter(isRecord).filter(i => ids([i.id]).length === 1).map(i => ({ id: String(i.id), from: visibilityFrom(i.from), to: visibilityFrom(i.to) })).slice(0, 300),
    released: ids(raw.released),
  }
}

/** "github (MCP server)": an id as the person reads it. */
export function labelOf(id: string): string {
  const [kind, ...rest] = id.split(':')
  const name = rest.join(':')
  return kind === 'mcp' ? `${name} server` : kind === 'skill' ? `/${name}` : name
}

// ---------------------------------------------------------------------------
// Capability packs

type BuiltinPack = { id: string; name: string; tagline: string; match: RegExp | null }

/** The built-in packs, by what an extension's name says it is for. Nothing is assumed installed: a pack keeps what matches and is here. */
export const BUILTIN_PACKS: readonly BuiltinPack[] = [
  { id: 'everything', name: 'Everything', tagline: 'All that is installed, as Claude Code offers it', match: null },
  { id: 'minimal', name: 'Minimal coding', tagline: 'Claude Code’s own tools, and what you pinned', match: /(?!)/ },
  { id: 'frontend', name: 'Frontend', tagline: 'Browser, design and component tools', match: /browser|chrome|playwright|puppeteer|figma|design|storybook|tailwind|react|css|ui\b|frontend|stitch|lighthouse|context7|docs/i },
  { id: 'game', name: 'Game development', tagline: 'Engines, 3D, sound and asset tools', match: /unity|unreal|godot|blender|game|sound|audio|sprite|texture|asset|shader|context7|docs/i },
  { id: 'research', name: 'Research', tagline: 'Web, documentation and paper tools', match: /search|web|browse|fetch|docs|context7|wiki|arxiv|paper|research|notion|drive/i },
  { id: 'release', name: 'Release / QA', tagline: 'Code hosting, review, test and deploy tools', match: /git|review|qa|test|ci\b|deploy|release|ship|security|cso|audit|sentry|lint/i },
]

/** Words of an objective that say which built-in pack fits it; the first that match win. */
const PACK_WORDS: readonly { id: string; words: RegExp }[] = [
  { id: 'game', words: /\b(game|unity|unreal|godot|blender|sprite|shader|npc|gameplay|level design)\b/i },
  { id: 'release', words: /\b(release|publish|deploy\w*|ship|changelog|regression|qa)\b/i },
  { id: 'research', words: /\b(research|survey|literature|paper|compare|investigate|report on)\b/i },
  { id: 'frontend', words: /\b(ui|ux|frontend|front-end|css|react|vue|svelte|web ?page|website|landing page|component|dashboard|responsive)\b/i },
]

/** The pack the run's objective points at, by its words alone; null when none does. */
export const packFor = (objective: string | null): string | null => (objective === null ? null : (PACK_WORDS.find(p => p.words.test(objective))?.id ?? null))

export type PackPlan = { id: string; name: string; keep: string[]; hide: string[] }

/** A built-in pack against what is here: kept by name, by use of a pin, or hidden. Plugins, managed entries and plugin skills are left alone. */
export function resolvePack(pack: BuiltinPack | CapabilityPack, rows: readonly ExtensionRow[]): PackPlan {
  const subject = rows.filter(r => (r.kind === 'mcp' || r.kind === 'skill') && !r.isManaged && !(r.kind === 'skill' && r.isWholePlugin))
  if ('match' in pack) {
    if (pack.match === null) return { id: pack.id, name: pack.name, keep: subject.map(r => r.id), hide: [] }
    const isKept = (r: ExtensionRow) => r.isPinned || pack.match!.test(r.name)
    return { id: pack.id, name: pack.name, keep: subject.filter(isKept).map(r => r.id), hide: subject.filter(r => !isKept(r)).map(r => r.id) }
  }
  const pinned = new Set(rows.filter(r => r.isPinned).map(r => r.id))
  return { id: pack.id, name: pack.name, keep: pack.keep, hide: pack.hide.filter(id => !pinned.has(id)) }
}

/**
 * The choices a pack leaves: a server it hides is off, a skill it hides is the person's alone to call (one they turned off
 * stays off), what it keeps is back, pins and the agents' own limits stay.
 */
export function applyPack(c: Choices, plan: PackPlan): Choices {
  const keep = new Set(plan.keep)
  const hide = plan.hide.filter(id => !c.pinned.includes(id))
  const stay = (list: readonly string[]) => list.filter(id => !keep.has(id) && !hide.includes(id))
  const isManual = (id: string) => id.startsWith('skill:') && !c.off.includes(id)
  return { ...c, off: [...stay(c.off), ...hide.filter(id => !isManual(id))], light: stay(c.light), manual: [...stay(c.manual), ...hide.filter(isManual)], held: stay(c.held), pack: plan.id }
}

/** The choices now as a pack of the person's own. */
export const packFrom = (name: string, c: Choices, rows: readonly ExtensionRow[]): CapabilityPack => ({ id: '', name: clean(name, 40), tagline: 'Saved by you', keep: rows.filter(r => (r.kind === 'mcp' || r.kind === 'skill') && !c.off.includes(r.id) && !c.manual.includes(r.id)).map(r => r.id), hide: [...c.off, ...c.manual] })

// ---------------------------------------------------------------------------
// Smart Extensions

export type Recommendation = { id: string; action: 'hide' | 'light' | 'pin' | 'fix'; target: string; text: string; why: string }

/** So many contexts counted before "not used here" means anything. */
export const ENOUGH_CONTEXTS = 5
/** A skill's line in every request, worth shortening from here (Claude Code's estimate). */
const SKILL_TOKENS = 80

/**
 * What the record suggests. Only installed, unmanaged extensions the person has not decided about; a pin or a choice of
 * theirs is never argued with. Each says what it rests on, and no saving that was not measured.
 */
export function recommend(rows: readonly ExtensionRow[], input: { contexts: number; costly: readonly string[]; held?: readonly string[] }): Recommendation[] {
  const out: Recommendation[] = []
  const free = rows.filter(r => !r.isManaged && !r.isPinned && r.visibility === 'auto')
  for (const r of free) {
    if (r.kind === 'mcp' && (r.state === 'failed' || r.state === 'needs-auth')) {
      if (input.held?.includes(r.id) === true) continue
      out.push({ id: `fix:${r.id}`, action: 'fix', target: r.id, text: `${r.name} ${r.state === 'failed' ? 'cannot connect' : 'waits for a sign-in'}`, why: 'Fix it in /mcp, or hold it so it is not tried at every start' })
      continue
    }
    if (input.contexts < ENOUGH_CONTEXTS || r.uses > 0) continue
    if (r.kind === 'mcp' && (r.loaded ?? 0) > 0) out.push({ id: `hide:${r.id}`, action: 'hide', target: r.id, text: `Hide ${r.name} in this project`, why: `Not used in the ${input.contexts} contexts counted here; ${r.loaded === 1 ? 'one of its tools is' : `${r.loaded} of its tools are`} in every request${r.tokens === null ? '' : ` (about ${r.tokens} tokens, Claude Code’s estimate)`}` })
    else if (r.kind === 'skill' && !r.isWholePlugin && (r.tokens ?? 0) >= SKILL_TOKENS) out.push({ id: `light:${r.id}`, action: 'light', target: r.id, text: `List /${r.name} by name only`, why: `Not used in the ${input.contexts} contexts counted here; its description is in every request (about ${r.tokens} tokens, Claude Code’s estimate)` })
  }
  for (const tool of input.costly) {
    const server = serverOf(tool)
    const row = server === null ? undefined : rows.find(r => r.id === `mcp:${server}`)
    if (row !== undefined && !row.isPinned && row.visibility === 'auto' && input.held?.includes(row.id) !== true) out.push({ id: `pin:${row.id}`, action: 'pin', target: row.id, text: `Keep ${row.name} ready from the start`, why: `Loading ${tool.replace(/^mcp__.+?__/, '')} in mid-conversation rebuilt the cache here before: Claude is told to load it early` })
  }
  return out.slice(0, 12)
}

/** The recommendations Automatic may carry out by itself: hiding what is unused, never more, and only at the next fresh context. */
export const automatic = (list: readonly Recommendation[]): Recommendation[] => list.filter(r => r.action === 'hide' || r.action === 'light')

export const carryOut = (c: Choices, r: Recommendation): Choices => (r.action === 'hide' ? withVisibility(c, r.target, 'off') : r.action === 'light' ? withVisibility(c, r.target, 'light') : r.action === 'pin' ? withPinned(c, r.target, true) : withHeld(c, r.target, true))
