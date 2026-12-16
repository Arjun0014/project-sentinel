/**
 * The Cache Change Guard: before a change of Project Sentinel's own can rewrite a large warm prompt cache, it says what
 * changes and what that costs, once, for the whole change.
 *
 *   none       nothing Claude is sent changes (a threshold, a display choice, a permission)
 *   held       it reaches Claude as a note while the cached system prompt stays as it is (Keep policies stable)
 *   potential  Claude Code may rewrite the list of tools or agents it sends
 *   confirmed  the system prompt or the tool list is rewritten, so the cache is built again from there
 *
 * Only potential and confirmed changes ask, and only while a large cache is warm. The person applies them at the next
 * fresh context, now, or not at all. A change meant to restrict at once (Security, a Deny) is never held back for a
 * cache.
 *
 * Pure: the Runtime says what is cached, keeps what is staged, and applies it at the boundary.
 */

import { type SettingChange, diffSystems } from '../core/profiles'
import { type Settings, deepEqual, normalizeSettings, systemsOf } from '../core/settings'

export type CacheImpact = 'none' | 'held' | 'potential' | 'confirmed'

/** One setting's new value, by its path, so it can be applied later to the settings as they are then. */
export type Patch = { path: string; value: unknown }

export type PendingItem = {
  area: 'settings' | 'extensions'
  label: string
  from: string
  to: string
  impact: CacheImpact
  why: string
  patch: Patch
}

/** Settings whose text is part of Project Sentinel's section of the system prompt. */
const POLICY_PATHS = [/^frontier\.enabled$/, /^qa\.enabled$/, /^answers\.style$/, /^resources\.(level|cpu|ram|enforcement)$/, /^subagents\.(mode|limit)$/, /^autopilot\.(enabled|threshold|handoffFile)/, /^progress\.milestones$/]
/** Settings that add one of Project Sentinel's own tools to Claude's list, when it is not there yet. */
const TOOL_PATHS: Record<string, { tool: 'milestones' | 'decisions'; why: string }> = {
  'progress.milestones': { tool: 'milestones', why: 'Adds the milestones tool' },
  'ops.decisions': { tool: 'decisions', why: 'Adds the decision tool' },
}

const rank: Record<CacheImpact, number> = { none: 0, held: 1, potential: 2, confirmed: 3 }
export const worst = (items: readonly { impact: CacheImpact }[]): CacheImpact => items.reduce<CacheImpact>((w, i) => (rank[i.impact] > rank[w] ? i.impact : w), 'none')

export const valueAt = (root: unknown, path: string): unknown => path.split('.').reduce<unknown>((v, k) => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>)[k] : undefined), root)

export type AssessInput = {
  /** Project Sentinel's section as it would be composed before and after. */
  policy: { before: string | null; after: string | null }
  /** Keep policies stable holds the section while the cache is warm (with the setting as it would be after). */
  isHolding: boolean
  /** The cached section already differs from the settings: changes reached Claude as notes, and letting go rewrites it. */
  isHeldApart?: boolean
  /** Project Sentinel's own tools that Claude Code lists already: turning one off leaves it listed, on again adds nothing. */
  listed?: { milestones: boolean; decisions: boolean }
}

/** A change that may rewrite the cache: the kind that is asked about, and that can wait for a fresh context. */
export const isCostly = (i: { impact: CacheImpact }): boolean => rank[i.impact] >= rank.potential

/** Each setting that differs, with what its change does to a warm cache. */
export function assess(before: Settings, after: Settings, input: AssessInput): PendingItem[] {
  const isPolicyChanged = (input.policy.before ?? '') !== (input.policy.after ?? '')
  const isBlockFlipped = (before.subagents.mode === 'block') !== (after.subagents.mode === 'block')
  return diffSystems(systemsOf(before), systemsOf(after)).map((c: SettingChange): PendingItem => {
    const isPolicy = isPolicyChanged && POLICY_PATHS.some(p => p.test(c.path))
    const impacts: { impact: CacheImpact; why: string }[] = [{ impact: 'none', why: 'Nothing Claude is sent changes' }]
    if (isPolicy) impacts.push(input.isHolding ? { impact: 'held', why: 'Reaches Claude as a note; the cached system prompt stays' } : { impact: 'confirmed', why: 'Rewrites the system prompt, and everything cached after it' })
    const adds = TOOL_PATHS[c.path]
    if (adds !== undefined && valueAt(after, c.path) === true && input.listed?.[adds.tool] !== true) impacts.push({ impact: 'potential', why: `${adds.why}: where Claude Code lists tools in full, that rewrites the cache` })
    if (c.path === 'cache.stablePolicies' && !after.cache.stablePolicies && input.isHeldApart === true) impacts.push({ impact: 'confirmed', why: 'Lets go of the held system prompt, so the changes it was holding back rewrite it' })
    if (c.path === 'subagents.mode' && isBlockFlipped) impacts.push({ impact: 'potential', why: 'Changes the agents Claude is offered, which may rewrite the tool list' })
    const lead = impacts.reduce((a, b) => (rank[b.impact] > rank[a.impact] ? b : a))
    return { area: 'settings', label: c.label, from: c.from, to: c.to, ...lead, patch: { path: c.path, value: valueAt(after, c.path) } }
  })
}

/** From this much cached and warm, a change that may rewrite it is asked about. */
export const GUARD_TOKENS = 50_000

export const needsAsking = (items: readonly PendingItem[], cache: { isWarm: boolean; tokens: number }): boolean => cache.isWarm && cache.tokens >= GUARD_TOKENS && items.some(isCostly)

/** What a change costs, in one sentence: only Claude Code's figure of what is cached, and "may" where it may not happen. */
export function costWords(items: readonly PendingItem[], tokens: string): string {
  return worst(items) === 'confirmed' ? `Claude’s next request would send the ${tokens} cached tokens again, uncached.` : `Claude’s next request may send the ${tokens} cached tokens again, uncached.`
}

/** "Release check: Off → On": each change, in the panel's words. */
export const itemWords = (i: Pick<PendingItem, 'label' | 'from' | 'to'>): string => `${i.label}: ${i.from} → ${i.to}`

/** The settings with patches applied, each checked by the normaliser: a path that no longer exists changes nothing. */
export function withPatches(settings: Settings, patches: readonly Patch[]): Settings {
  const draft = JSON.parse(JSON.stringify(settings)) as Record<string, unknown>
  for (const { path, value } of patches) {
    const keys = path.split('.')
    const last = keys.pop()
    const at = keys.reduce<unknown>((v, k) => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>)[k] : undefined), draft)
    if (last !== undefined && typeof at === 'object' && at !== null && last in at) (at as Record<string, unknown>)[last] = value
  }
  return normalizeSettings(draft)
}

/** Staged changes: waiting for the person's choice (`asking`), or for the next fresh context (`staged`). */
export type Staged = { status: 'asking' | 'staged'; at: number; items: PendingItem[]; tokens: number; what: string }

/** A newer change to the same thing replaces the older; one set back to what is in force now is no change. */
export function mergeItems(older: readonly PendingItem[], newer: readonly PendingItem[]): PendingItem[] {
  const keyOf = (i: PendingItem) => `${i.area}:${i.patch.path}`
  const out = new Map(older.map(i => [keyOf(i), i]))
  for (const i of newer) {
    const was = out.get(keyOf(i))
    out.set(keyOf(i), was === undefined ? i : { ...i, from: was.from })
  }
  return [...out.values()].filter(i => i.from !== i.to)
}

/** What staged changes still mean for the settings as they are now: one made meanwhile by hand drops out. */
export const stillPending = (staged: Staged, settings: Settings): PendingItem[] => staged.items.filter(i => i.area !== 'settings' || !deepEqual(valueAt(settings, i.patch.path), i.patch.value))

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Staged changes as the store holds them (a reload or a restart keeps them until the next fresh context). */
export function stagedOf(raw: unknown): Staged | null {
  if (!isRecord(raw) || raw.status !== 'staged' || typeof raw.at !== 'number' || !Array.isArray(raw.items)) return null
  const items = raw.items
    .filter(isRecord)
    .filter(i => isRecord(i.patch) && typeof i.patch.path === 'string' && i.patch.path.length <= 160 && typeof i.label === 'string')
    .map((i): PendingItem => ({
      area: i.area === 'extensions' ? 'extensions' : 'settings',
      label: String(i.label).slice(0, 80),
      from: String(i.from ?? '').slice(0, 80),
      to: String(i.to ?? '').slice(0, 80),
      impact: i.impact === 'confirmed' || i.impact === 'held' || i.impact === 'none' ? i.impact : 'potential',
      why: String(i.why ?? '').slice(0, 200),
      patch: { path: (i.patch as Patch).path, value: (i.patch as Patch).value },
    }))
    .slice(0, 60)
  return items.length === 0 ? null : { status: 'staged', at: raw.at, items, tokens: typeof raw.tokens === 'number' ? raw.tokens : 0, what: String(raw.what ?? 'Changes').slice(0, 80) }
}
