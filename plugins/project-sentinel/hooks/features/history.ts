/**
 * Analytics & History: what this machine's runs did, kept across contexts, handoffs, reloads, restarts and
 * projects, as counts. Never prompts, replies, tool input or output, paths of files read, or secrets.
 *
 * One record per project (`history.p.v1.<key>`):
 *   total     everything since the record began; a day or a context dropped by retention stays counted here
 *   days      one bucket per local day, for the charts
 *   contexts  one entry per context (a session between two clears): its size over time and its own counts
 *
 * Each thing is counted once, when it happens, by the session it happened in, and goes into the three places
 * together as a delta. Deltas add, so sessions writing at once never overwrite each other's counts (the store's
 * compare-and-set retries on a newer record). Nothing is worked out backwards: what happened before the record
 * began is missing, and is said to be.
 *
 * Pure: app/historian.ts gathers, batches and writes.
 */

import { fingerprint } from '../core/hash'

// ---------------------------------------------------------------------------
// Counts

/** Everything counted, in one flat shape, so adding two is the same for each. `max*` keeps the larger; all others add. */
export type Counts = {
  /** Requests of the main conversation answered, and their tokens as the API reported them. */
  requests: number
  read: number
  written: number
  uncached: number
  output: number
  /** A context's first request: the cache it had to write to begin. Expected, so apart from the rebuilds. */
  inits: number
  initTokens: number
  /** Rebuilds: requests that had to write again what the one before them had cached. */
  rebuilds: number
  rebuiltTokens: number
  /** Keep warm's refreshes, as its own log shows them: sent, read the cache, tokens read. */
  refreshes: number
  refreshHits: number
  refreshRead: number
  /** Claude Code's cost estimate. */
  usd: number
  turns: number
  contexts: number
  handoffs: number
  handoffsFailed: number
  compactions: number
  milestones: number
  agents: number
  agentsFailed: number
  /** Background tasks ended, and those that failed or were stopped. */
  tasks: number
  tasksFailed: number
  tools: number
  toolsFailed: number
  checksPassed: number
  checksFailed: number
  /** Security findings by weight, while the Security module is on. */
  findingsCritical: number
  findingsWarn: number
  /** Machine load, from the sampler when it already runs: samples, and sums for the mean. */
  loadSamples: number
  cpuSum: number
  ramSum: number
  maxCpu: number
  maxRam: number
  /** Project Sentinel's own overhead: model calls it made, notes it gave Claude and their size, time in its hooks. */
  auxCalls: number
  notes: number
  noteChars: number
  hookCalls: number
  hookMs: number
}

const COUNT_KEYS = [
  'requests', 'read', 'written', 'uncached', 'output', 'inits', 'initTokens', 'rebuilds', 'rebuiltTokens', 'refreshes', 'refreshHits', 'refreshRead', 'usd', 'turns', 'contexts',
  'handoffs', 'handoffsFailed', 'compactions', 'milestones', 'agents', 'agentsFailed', 'tasks', 'tasksFailed', 'tools', 'toolsFailed', 'checksPassed', 'checksFailed', 'findingsCritical',
  'findingsWarn', 'loadSamples', 'cpuSum', 'ramSum', 'maxCpu', 'maxRam', 'auxCalls', 'notes', 'noteChars', 'hookCalls', 'hookMs',
] as const satisfies readonly (keyof Counts)[]

type MissingKey = Exclude<keyof Counts, (typeof COUNT_KEYS)[number]>
const _everyKey: MissingKey extends never ? true : never = true
void _everyKey

/** Named tallies: rebuilds by cause, requests by model, calls by extension. */
export type Tally = Record<string, { n: number; tokens: number }>

export type Stats = {
  c: Counts
  /** Rebuilds by cause ("expired", "unexplained"): how many, and the tokens written again. */
  causes: Tally
  /** The main conversation's requests by model: how many, and the tokens they carried. */
  models: Tally
  /** Calls to extensions ("mcp:github", "skill:review"): how many; tokens unused. */
  extensions: Tally
}

const TALLY_MAX = { causes: 16, models: 12, extensions: 40 } as const

export function emptyCounts(): Counts {
  return Object.fromEntries(COUNT_KEYS.map(k => [k, 0])) as Counts
}

export const emptyStats = (): Stats => ({ c: emptyCounts(), causes: {}, models: {}, extensions: {} })

const isMax = (k: string): boolean => k === 'maxCpu' || k === 'maxRam'

/** A tally past its size folds its smallest entries into "other", so a count is never lost. */
function capped(t: Tally, max: number): Tally {
  const entries = Object.entries(t)
  if (entries.length <= max) return t
  const sorted = entries.filter(([k]) => k !== 'other').sort((a, b) => b[1].n - a[1].n || b[1].tokens - a[1].tokens)
  const other = { ...(t.other ?? { n: 0, tokens: 0 }) }
  for (const [, v] of sorted.slice(max - 1)) {
    other.n += v.n
    other.tokens += v.tokens
  }
  return { ...Object.fromEntries(sorted.slice(0, max - 1)), other }
}

function addTally(a: Tally, b: Tally, max: number): Tally {
  const out: Tally = { ...a }
  for (const [k, v] of Object.entries(b)) {
    const was = out[k]
    out[k] = was === undefined ? { ...v } : { n: was.n + v.n, tokens: was.tokens + v.tokens }
  }
  return capped(out, max)
}

export function addStats(a: Stats, b: Stats): Stats {
  const c = emptyCounts()
  for (const k of COUNT_KEYS) c[k] = isMax(k) ? Math.max(a.c[k], b.c[k]) : a.c[k] + b.c[k]
  return {
    c,
    causes: addTally(a.causes, b.causes, TALLY_MAX.causes),
    models: addTally(a.models, b.models, TALLY_MAX.models),
    extensions: addTally(a.extensions, b.extensions, TALLY_MAX.extensions),
  }
}

export const sumStats = (list: readonly Stats[]): Stats => list.reduce(addStats, emptyStats())

export const isEmpty = (s: Stats): boolean => COUNT_KEYS.every(k => s.c[k] === 0) && Object.keys(s.causes).length + Object.keys(s.models).length + Object.keys(s.extensions).length === 0

// ---------------------------------------------------------------------------
// As stored: zeros and empty tallies are left out, numbers are rounded

/** Stats as the store keeps them: only what is not zero. */
export type Packed = { c?: Partial<Counts>; w?: Record<string, [number, number]>; m?: Record<string, [number, number]>; x?: Record<string, number> }

const round = (k: string, v: number): number => (k === 'usd' ? Math.round(v * 10_000) / 10_000 : Math.round(v))

export function pack(s: Stats): Packed {
  const c: Partial<Counts> = {}
  for (const k of COUNT_KEYS) {
    const v = round(k, s.c[k])
    if (v !== 0) c[k] = v
  }
  const pairs = (t: Tally) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, [v.n, Math.round(v.tokens)] as [number, number]]))
  return {
    ...(Object.keys(c).length === 0 ? {} : { c }),
    ...(Object.keys(s.causes).length === 0 ? {} : { w: pairs(s.causes) }),
    ...(Object.keys(s.models).length === 0 ? {} : { m: pairs(s.models) }),
    ...(Object.keys(s.extensions).length === 0 ? {} : { x: Object.fromEntries(Object.entries(s.extensions).map(([k, v]) => [k, v.n])) }),
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v !== '' ? v.slice(0, max) : null)

/** Whatever the store holds, as Stats: unknown keys are dropped, anything that is no number counts nothing. */
export function unpack(raw: unknown): Stats {
  const r = isRecord(raw) ? raw : {}
  const c = emptyCounts()
  if (isRecord(r.c)) for (const k of COUNT_KEYS) c[k] = count(r.c[k])
  const tally = (v: unknown, max: number): Tally => {
    if (!isRecord(v)) return {}
    const out: Tally = {}
    for (const [k, x] of Object.entries(v).slice(0, max)) {
      const n = Array.isArray(x) ? count(x[0]) : count(x)
      if (n > 0 && k.length <= 80) out[k] = { n, tokens: Array.isArray(x) ? count(x[1]) : 0 }
    }
    return out
  }
  return { c, causes: tally(r.w, TALLY_MAX.causes), models: tally(r.m, TALLY_MAX.models), extensions: tally(r.x, TALLY_MAX.extensions) }
}

// ---------------------------------------------------------------------------
// A project's record

/** How a context grew: minutes since it began, and its size in thousands of tokens. */
export type GrowthPoint = [minute: number, kTokens: number]

export type ContextEntry = {
  /** The session id: one entry per context, whichever runtime or reload wrote it. */
  id: string
  runId: string | null
  run: number | null
  /** Its place in the run, from 1. */
  index: number
  startedAt: number
  endedAt: number | null
  /** How it began and ended, in the run's words ("handoff", "clear", "startup"). */
  start: string
  end: string | null
  model: string | null
  window: number | null
  /** Its size at the first proven request, its largest, and its last. */
  baseline: number | null
  peak: number
  last: number
  growth: GrowthPoint[]
  stats: Stats
}

export type ProjectHistory = {
  v: 1
  key: string
  label: string
  /** When counting began here: anything before it was not recorded. */
  since: number
  updatedAt: number
  total: Stats
  days: Record<string, Stats>
  contexts: ContextEntry[]
  /** The latest batches added, by id: one written twice (a write whose answer was lost) is counted once. */
  batches: string[]
}

const BATCHES_KEPT = 24

export const GROWTH_POINTS = 24
export const CONTEXTS_KEPT = 120
export const DAYS_KEPT = 400

/** A project is told apart by a fingerprint of its root, so two spellings of one Windows path are one project. */
export function projectKey(root: string): string {
  const norm = root.replace(/\\/g, '/').replace(/\/+$/, '')
  return fingerprint(/^[a-z]:/i.test(norm) ? norm.toLowerCase() : norm)
}

/** The folder's own name: what the person reads; the path is not kept. */
export function projectLabel(root: string): string {
  const parts = root.replace(/\\/g, '/').replace(/\/+$/, '').split('/')
  return (parts.at(-1) ?? '').slice(0, 60) || 'project'
}

/** The machine's own day, as `2026-12-16`. */
export function dayOf(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Adds a reading of the context's size. At the limit every second point goes, never the first, the last or the largest. */
export function withGrowth(points: readonly GrowthPoint[], at: GrowthPoint): GrowthPoint[] {
  const last = points.at(-1)
  // The same minute, or the same size: the newer reading replaces it.
  const base = last !== undefined && (last[0] === at[0] || (last[1] === at[1] && points.length > 1)) ? points.slice(0, -1) : [...points]
  const next = [...base, at]
  if (next.length <= GROWTH_POINTS) return next
  const top = next.reduce((m, p) => (p[1] > m[1] ? p : m), next[0]!)
  return next.filter((p, i) => i === 0 || i === next.length - 1 || p === top || i % 2 === 0)
}

export const emptyProject = (key: string, label: string, now: number): ProjectHistory => ({ v: 1, key, label, since: now, updatedAt: now, total: emptyStats(), days: {}, contexts: [], batches: [] })

/** One batch of what happened since the last write, from one session. */
export type Delta = {
  /** Its own id: adding the same batch again changes nothing. */
  id: string
  key: string
  label: string
  at: number
  days: Record<string, Stats>
  /** Each context touched: its description as it is now, and what to add to its counts. */
  contexts: (Omit<ContextEntry, 'stats'> & { add: Stats })[]
}

export const emptyDelta = (id: string, key: string, label: string, at: number): Delta => ({ id, key, label, at, days: {}, contexts: [] })

/** Two batches of one session as one (a write that failed, and what happened since); the newer description of a context stands. */
export function mergeDelta(older: Delta, newer: Delta): Delta {
  const days = { ...older.days }
  for (const [d, s] of Object.entries(newer.days)) days[d] = addStats(days[d] ?? emptyStats(), s)
  const contexts = older.contexts.filter(o => !newer.contexts.some(n => n.id === o.id))
  for (const n of newer.contexts) {
    const was = older.contexts.find(o => o.id === n.id)
    contexts.push(was === undefined ? n : { ...n, add: addStats(was.add, n.add) })
  }
  return { ...newer, id: older.id, at: Math.min(older.at, newer.at), days, contexts }
}

export const hasNews = (d: Delta): boolean => Object.values(d.days).some(s => !isEmpty(s)) || d.contexts.length > 0

/** The record with a batch added. Order does not matter, and a context keeps its earliest start and largest peak. */
export function applyDelta(record: ProjectHistory | null, d: Delta): ProjectHistory {
  const p = record ?? emptyProject(d.key, d.label, d.at)
  if (p.batches.includes(d.id)) return p
  const days = { ...p.days }
  let total = p.total
  for (const [day, stats] of Object.entries(d.days)) {
    days[day] = addStats(days[day] ?? emptyStats(), stats)
    total = addStats(total, stats)
  }
  const contexts = [...p.contexts]
  for (const { add, ...entry } of d.contexts) {
    const i = contexts.findIndex(c => c.id === entry.id)
    const was = contexts[i]
    if (was === undefined) {
      // A context counts once: the first time its project's record hears of it.
      const first = { ...emptyStats(), c: { ...emptyCounts(), contexts: 1 } }
      const day = dayOf(d.at)
      days[day] = addStats(days[day] ?? emptyStats(), first)
      total = addStats(total, first)
      contexts.push({ ...entry, stats: addStats(add, first) })
    } else {
      contexts[i] = {
        ...entry,
        runId: entry.runId ?? was.runId,
        run: entry.run ?? was.run,
        startedAt: Math.min(was.startedAt, entry.startedAt),
        // A context reopened after a reload is under way again; one closed stays closed unless the entry is newer.
        endedAt: entry.endedAt,
        baseline: was.baseline ?? entry.baseline,
        peak: Math.max(was.peak, entry.peak),
        // A runtime that loaded mid-context has only its own readings: they go on from the ones kept.
        growth: entry.growth.length >= was.growth.length && (entry.growth[0]?.[0] ?? 0) <= (was.growth[0]?.[0] ?? 0) ? entry.growth : entry.growth.filter(g => g[0] > (was.growth.at(-1)?.[0] ?? -1)).reduce((list, g) => withGrowth(list, g), was.growth),
        stats: addStats(was.stats, add),
      }
    }
  }
  contexts.sort((a, b) => a.startedAt - b.startedAt)
  return { ...p, label: d.label, since: Math.min(p.since, d.at), updatedAt: Math.max(p.updatedAt, d.at), total, days, contexts, batches: [...p.batches, d.id].slice(-BATCHES_KEPT) }
}

/** Retention: days and contexts older than `keepDays` go, and the oldest past the limits. The total keeps counting them. */
export function trim(p: ProjectHistory, input: { now: number; keepDays: number; contexts?: number }): ProjectHistory {
  const from = dayOf(input.now - input.keepDays * 86_400_000)
  const days = Object.fromEntries(
    Object.entries(p.days)
      .filter(([d]) => d >= from)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .slice(-DAYS_KEPT),
  )
  const oldest = input.now - input.keepDays * 86_400_000
  const contexts = p.contexts.filter(c => (c.endedAt ?? c.startedAt) >= oldest).slice(-(input.contexts ?? CONTEXTS_KEPT))
  return { ...p, days, contexts }
}

// ---------------------------------------------------------------------------
// Stored form

export function packProject(p: ProjectHistory): unknown {
  return {
    v: 1,
    key: p.key,
    label: p.label,
    since: p.since,
    updatedAt: p.updatedAt,
    total: pack(p.total),
    days: Object.fromEntries(Object.entries(p.days).map(([d, s]) => [d, pack(s)])),
    contexts: p.contexts.map(c => ({ ...c, stats: pack(c.stats) })),
    batches: p.batches,
  }
}

export function unpackContext(raw: unknown): ContextEntry | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id === '' || count(raw.startedAt) === 0) return null
  const growth = Array.isArray(raw.growth)
    ? raw.growth.filter((g): g is GrowthPoint => Array.isArray(g) && g.length === 2 && g.every(x => typeof x === 'number' && Number.isFinite(x))).slice(-GROWTH_POINTS)
    : []
  const nullable = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  return {
    id: raw.id.slice(0, 80),
    runId: text(raw.runId, 60),
    run: nullable(raw.run),
    index: Math.max(1, Math.round(count(raw.index))),
    startedAt: count(raw.startedAt),
    endedAt: nullable(raw.endedAt),
    start: text(raw.start, 30) ?? 'startup',
    end: text(raw.end, 80),
    model: text(raw.model, 80),
    window: nullable(raw.window),
    baseline: nullable(raw.baseline),
    peak: count(raw.peak),
    last: count(raw.last),
    growth,
    stats: unpack(raw.stats),
  }
}

/** A project's record as the store holds it, or null when it is none (an unknown version is left alone, never overwritten as empty). */
export function unpackProject(raw: unknown): ProjectHistory | null {
  if (!isRecord(raw) || raw.v !== 1 || typeof raw.key !== 'string') return null
  const days: Record<string, Stats> = {}
  if (isRecord(raw.days)) for (const [d, s] of Object.entries(raw.days)) if (/^\d{4}-\d{2}-\d{2}$/.test(d)) days[d] = unpack(s)
  return {
    v: 1,
    key: raw.key,
    label: text(raw.label, 60) ?? 'project',
    since: count(raw.since),
    updatedAt: count(raw.updatedAt),
    total: unpack(raw.total),
    days,
    contexts: Array.isArray(raw.contexts) ? raw.contexts.map(unpackContext).filter((c): c is ContextEntry => c !== null) : [],
    batches: Array.isArray(raw.batches) ? raw.batches.filter((b): b is string => typeof b === 'string' && b.length <= 60).slice(-BATCHES_KEPT) : [],
  }
}

// ---------------------------------------------------------------------------
// Rebuilds by cause

/** Rebuilds that come with something the person or the run did on purpose: counted, never called unexpected. */
export const EXPECTED_CAUSES: readonly string[] = ['compact', 'resume', 'model', 'effort', 'policy', 'style', 'expired']

const CAUSE_WORDS: Record<string, string> = {
  compact: 'Compaction',
  resume: 'Resumed after the cache lapsed',
  model: 'Model changed',
  effort: 'Effort changed',
  policy: 'Policies changed',
  style: 'Output style changed',
  tools: 'Tools changed',
  history: 'Earlier messages changed',
  expired: 'Lapsed while idle',
  refresh: 'Keep warm did not hold it',
  unexplained: 'No cause found',
  shape: 'System prompt or tools changed',
  markers: 'Cache lifetime or scope changed',
  account: 'Signed-in account changed',
  betas: 'Beta flags changed',
  thinking: 'Thinking settings changed',
  version: 'Claude Code updated',
  'sign-in': 'New sign-in, suspected',
  resend: 'Request sent twice, suspected',
  server: 'Server side, suspected',
  'tool-load': 'Tool loaded, suspected',
  'near-expiry': 'Close to its expiry, suspected',
  other: 'Other causes',
}

export const causeWords = (cause: string): string => CAUSE_WORDS[cause] ?? cause.replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase())

/** Claude Code's own names for a cause, as the ones counted here. */
const NATIVE_CAUSE: Record<string, string> = { model_changed: 'model', effort_changed: 'effort', tools_changed: 'tools', system_prompt_changed: 'shape', cache_scope_or_ttl_changed: 'markers', betas_changed: 'betas', messages_rewritten: 'history', ttl_expired_5m: 'expired', ttl_expired_1h: 'expired', thinking_mode_changed: 'thinking', thinking_display_changed: 'thinking' }

/** The cause a rebuild is counted under: what was seen before the request, else what the evidence leads with. */
export function countedCause(own: string, leading: string | null): string {
  if (own !== 'unexplained' || leading === null) return own
  return leading.startsWith('native:') ? (NATIVE_CAUSE[leading.slice(7)] ?? 'other') : leading
}

/** How many of these rebuilds nobody chose, and the tokens they wrote again. */
export function unexpectedOf(causes: Tally): { n: number; tokens: number } {
  return Object.entries(causes)
    .filter(([k]) => !EXPECTED_CAUSES.includes(k))
    .reduce((sum, [, v]) => ({ n: sum.n + v.n, tokens: sum.tokens + v.tokens }), { n: 0, tokens: 0 })
}

// ---------------------------------------------------------------------------
// Tools whose loading cost the cache

/** Each tool loaded through ToolSearch in a context large enough to tell: how often, and how often a rebuild followed. */
export type ToolLoads = Record<string, { loads: number; rebuilt: number; at: number }>

/** Below this much cached prompt a load says nothing: the rebuild could not be told from noise. */
export const LOAD_LEARN_TOKENS = 60_000
const LOADS_KEPT = 80

export function toolLoadsOf(raw: unknown): ToolLoads {
  if (!isRecord(raw)) return {}
  const out: ToolLoads = {}
  for (const [k, v] of Object.entries(raw)) if (isRecord(v) && k !== '' && k.length <= 120 && count(v.loads) > 0) out[k] = { loads: count(v.loads), rebuilt: Math.min(count(v.rebuilt), count(v.loads)), at: count(v.at) }
  return out
}

export function addToolLoads(a: ToolLoads, b: ToolLoads): ToolLoads {
  const out: ToolLoads = { ...a }
  for (const [k, v] of Object.entries(b)) {
    const was = out[k]
    out[k] = was === undefined ? v : { loads: was.loads + v.loads, rebuilt: was.rebuilt + v.rebuilt, at: Math.max(was.at, v.at) }
  }
  const entries = Object.entries(out)
  if (entries.length <= LOADS_KEPT) return out
  // The ones that cost something are what the record is for: they stay longest.
  return Object.fromEntries(entries.sort((x, y) => Number(y[1].rebuilt > 0) - Number(x[1].rebuilt > 0) || y[1].at - x[1].at).slice(0, LOADS_KEPT))
}

/** The record of the loaded tools that says most: the one whose loading rebuilt the cache most often. */
export function worstLoad(loads: ToolLoads, names: readonly string[]): { loads: number; rebuilt: number } | null {
  const known = names.map(n => loads[n]).filter(x => x !== undefined).sort((a, b) => b.rebuilt / b.loads - a.rebuilt / a.loads || b.loads - a.loads)[0]
  return known === undefined ? null : { loads: known.loads, rebuilt: known.rebuilt }
}

/** Tools worth loading early: loading them rebuilt the cache most of the times it was tried here, at least twice. */
export const costlyLoads = (loads: ToolLoads): string[] =>
  Object.entries(loads)
    .filter(([, v]) => v.rebuilt >= 2 && v.rebuilt / v.loads >= 0.5)
    .sort((a, b) => b[1].rebuilt - a[1].rebuilt)
    .map(([k]) => k)

// ---------------------------------------------------------------------------
// Reading it

export type Scope = 'context' | 'run' | 'project' | 'all'

/** Share of the prompt tokens the conversation read from the cache; null before any. */
export function hitRatio(c: Counts): number | null {
  const total = c.read + c.written + c.uncached
  return total === 0 ? null : c.read / total
}

/** One value per day over the last `days`, oldest first; a day with no record is null when it is before `since`, else 0. */
export function dailySeries(days: Record<string, Stats>, input: { now: number; days: number; since: number; pick: (c: Counts) => number }): { day: string; value: number | null }[] {
  const out: { day: string; value: number | null }[] = []
  const first = dayOf(input.since)
  // Noon, so a clock change never skips or repeats a day.
  const noon = new Date(input.now)
  noon.setHours(12, 0, 0, 0)
  for (let i = input.days - 1; i >= 0; i--) {
    const day = dayOf(noon.getTime() - i * 86_400_000)
    const s = days[day]
    out.push({ day, value: s !== undefined ? input.pick(s.c) : day < first ? null : 0 })
  }
  return out
}

/** Every project's days added up, for All time. */
export function mergeDays(projects: readonly ProjectHistory[]): Record<string, Stats> {
  const out: Record<string, Stats> = {}
  for (const p of projects) for (const [d, s] of Object.entries(p.days)) out[d] = addStats(out[d] ?? emptyStats(), s)
  return out
}

/** A run's contexts, in order, from its project's record. */
export const runContexts = (p: ProjectHistory | null, runId: string | null): ContextEntry[] => (p === null || runId === null ? [] : p.contexts.filter(c => c.runId === runId))

/**
 * What deserves a look in these contexts, from the counts alone. Each names what it saw, never a saving it did not
 * measure.
 */
export function observations(contexts: readonly ContextEntry[]): { id: string; text: string; advice: string | null }[] {
  const out: { id: string; text: string; advice: string | null }[] = []
  const s = sumStats(contexts.map(c => c.stats))
  const k = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : `${Math.round(n / 1000)}k`)
  const unexpected = unexpectedOf(s.causes)
  if (unexpected.n >= 1) out.push({ id: 'rebuilds', text: `${unexpected.n === 1 ? 'An unexpected cache rebuild' : `${unexpected.n} unexpected cache rebuilds`} wrote ${k(unexpected.tokens)} tokens again`, advice: unexpected.n === 1 ? 'Its incident has the evidence.' : 'Their incidents have the evidence.' })
  const based = contexts.filter(c => c.baseline !== null && c.window !== null && c.window > 0)
  const heavy = based.filter(c => c.baseline! / c.window! >= 0.1)
  if (based.length >= 2 && heavy.length === based.length) {
    const mean = based.reduce((n, c) => n + c.baseline!, 0) / based.length
    out.push({ id: 'startup', text: `Fresh contexts begin at about ${k(mean)} tokens before any work`, advice: 'Extensions shows what is loaded in every conversation.' })
  }
  const spikes = contexts.flatMap(c => c.growth.slice(1).map((g, i) => ({ c, jump: g[1] - c.growth[i]![1], minutes: Math.max(1, g[0] - c.growth[i]![0]) }))).filter(x => x.jump >= 100 && x.minutes <= 5)
  if (spikes.length > 0) {
    const top = spikes.reduce((a, b) => (b.jump > a.jump ? b : a))
    out.push({ id: 'spike', text: `A context grew by ${Math.round(top.jump)}k tokens within ${top.minutes} min`, advice: 'Large reads and long command output do this: read the part that is needed, or hand the search to an agent.' })
  }
  if (s.c.tools >= 50 && s.c.toolsFailed / s.c.tools >= 0.2) out.push({ id: 'failures', text: `${Math.round((100 * s.c.toolsFailed) / s.c.tools)}% of tool calls failed or were refused`, advice: null })
  return out
}
