/**
 * The Cache Change Guard at work (features/cacheChange.ts decides, this class keeps and applies).
 *
 * Every control of the panel, every profile and every `/cr` setting goes through `request`. A change that costs the
 * cache nothing takes effect at once. One that may rewrite a large warm cache is shown once, whole, with three ways on:
 * at the next fresh context (recommended: it costs nothing there), now, or not at all. What waits for a fresh context is
 * kept in the store, so a reload or a restart does not lose it; it is checked again at the boundary, applied once before
 * the first request, and what did not take is said.
 *
 * Only Project Sentinel's own settings are held here. Nothing that restricts waits: a permission, an agent limit's
 * refusal or a Security block costs the cache nothing, so it is part of what applies at once.
 */

import { STORE_ENTRIES } from '../constants'
import * as fmt from '../core/format'
import { policySections, policyText } from '../core/policy'
import { type Settings, clone, deepEqual, normalizeSettings } from '../core/settings'
import * as Change from '../features/cacheChange'
import { warmthOf } from '../features/cache'
import type { Runtime } from './runtime'

type Draft = (draft: Settings) => Settings | void

export type ChangeOutcome = 'applied' | 'asking' | 'staged'

export class ChangeGuard {
  /** A change shown to the person and not chosen on yet (memory only: a reload asks nothing it cannot explain). */
  asking: { change: Draft; items: Change.PendingItem[]; tokens: number; what: string; at: number } | null = null
  /** Changes waiting for the next fresh context. */
  staged: Change.Staged | null = null
  /** What the latest boundary applied, and what did not take. */
  last: { at: number; what: string; applied: string[]; failed: string[] } | null = null
  /** This session staged them (another one's are read again at the boundary: they may be gone). */
  private isOwn = false

  constructor(private readonly rt: Runtime) {}

  /** What is cached and warm now: Claude Code's own reading where it gives one, beside the figures derived here. */
  cached(): { isWarm: boolean; tokens: number } {
    const rt = this.rt
    const native = rt.nativeCache
    const own = warmthOf(rt.cache.state, rt.clock(), rt.turn.isRunning)
    return { isWarm: own === 'warm' || native?.isWarm === true, tokens: Math.max(rt.cache.state.lastPrefix, native?.recacheTokens ?? 0) }
  }

  /** Each setting a change touches, with what it does to the cache. */
  private assess(before: Settings, after: Settings): Change.PendingItem[] {
    const rt = this.rt
    const live = { milestonesTool: rt.milestonesTool, nativeOutputStyle: rt.nativeOutputStyle }
    const text = (s: Settings) => policyText(policySections(s, rt.autopilot.threshold, live))
    return Change.assess(before, after, {
      policy: { before: text(before), after: text(after) },
      isHolding: rt.cache.isHoldingPolicies() && after.cache.stablePolicies,
      isHeldApart: rt.cache.isPolicyHeld(text(before)),
      listed: { milestones: rt.milestonesTool !== null || rt.planSource === 'tasks', decisions: rt.decisionsTool !== null },
    })
  }

  /**
   * A change the person asked for. 'applied': it is in force. 'asking': it may rewrite a large warm cache, and waits for
   * their choice. 'staged': exactly this already waits for the next fresh context, so it is not asked about again.
   */
  request(change: Draft, named: string | null): ChangeOutcome {
    const rt = this.rt
    const before = rt.settings
    const result = (draft: Draft): Settings => {
      const s = clone(before)
      return normalizeSettings(draft(s) ?? s)
    }
    const items = this.assess(before, result(change))
    const costly = items.filter(Change.isCostly)
    const what = named ?? costly.map(i => i.label).join(', ')
    const cache = this.cached()
    if (!Change.needsAsking(items, cache)) {
      this.forget(items.map(i => i.patch.path))
      rt.update(change)
      return 'applied'
    }
    const waiting = this.staged?.items ?? []
    const isStaged = costly.every(i => waiting.some(w => w.patch.path === i.patch.path && deepEqual(w.patch.value, i.patch.value)))
    if (isStaged && items.length === costly.length) {
      rt.trace(`change guard: ${what} already waits for the next fresh context`)
      rt.publisher.mark('pane', 'hud')
      return 'staged'
    }
    // Made on top of one still being asked about: one question for both, or none when it takes the first one back.
    const open = this.asking
    const whole: Draft =
      open === null
        ? change
        : s => {
            const first = normalizeSettings(open.change(s) ?? s)
            return change(first) ?? first
          }
    const all = open === null ? items : this.assess(before, result(whole))
    if (!all.some(Change.isCostly)) {
      this.asking = null
      rt.publisher.mark('pane', 'hud')
      if (all.length > 0) rt.update(whole)
      rt.trace(`change guard: ${what} takes back what was being asked about`)
      return 'applied'
    }
    this.asking = { change: whole, items: all, tokens: cache.tokens, what: open === null ? what : `${open.what}, ${what}`, at: rt.clock() }
    rt.trace(`change guard: asking about ${what} over ${cache.tokens} warm cached tokens (${all.map(i => `${i.patch.path} ${i.impact}`).join(', ')})`)
    rt.publisher.mark('pane', 'hud')
    return 'asking'
  }

  /** "At the next fresh context": what costs nothing applies now, the rest waits. */
  later(): string {
    const a = this.asking
    if (a === null) return this.staged === null ? 'No change waits for your choice.' : this.words()
    const rt = this.rt
    const costly = a.items.filter(Change.isCostly)
    const before = rt.settings
    this.asking = null
    const held = costly.map(i => ({ path: i.patch.path, value: Change.valueAt(before, i.patch.path) }))
    const own = new Set(costly.map(i => i.patch.path))
    this.forget(a.items.map(i => i.patch.path).filter(p => !own.has(p)))
    rt.update(s => Change.withPatches(normalizeSettings(a.change(s) ?? s), held))
    const merged = Change.mergeItems(this.staged?.items ?? [], costly)
    this.keep(merged.length === 0 ? null : { status: 'staged', at: rt.clock(), items: merged, tokens: a.tokens, what: a.what })
    this.isOwn = true
    rt.trace(`change guard: ${a.what} waits for the next fresh context (${costly.map(i => i.patch.path).join(', ')})`)
    return `${this.words()} ${a.items.length > costly.length ? 'The rest is in force now.' : ''}`.trim()
  }

  /** "Now": the person takes the rebuild. */
  now(): string {
    const a = this.asking
    const rt = this.rt
    if (a !== null) {
      this.asking = null
      this.forget(a.items.map(i => i.patch.path))
      rt.update(a.change)
      rt.trace(`change guard: ${a.what} applied now, by the person's choice, over ${a.tokens} warm cached tokens`)
      return `Applied: ${a.items.map(Change.itemWords).join('; ')}.`
    }
    const staged = this.staged
    if (staged === null) return 'No change waits.'
    const items = Change.stillPending(staged, rt.settings)
    this.keep(null)
    rt.update(s => Change.withPatches(s, items.map(i => i.patch)))
    rt.trace(`change guard: staged changes applied now, by the person's choice (${items.map(i => i.patch.path).join(', ')})`)
    return items.length === 0 ? 'Those changes are already in force.' : `Applied: ${items.map(Change.itemWords).join('; ')}.`
  }

  /** "Cancel": nothing of the change being asked about is applied; with none, what was staged is dropped. */
  cancel(): string {
    const a = this.asking
    if (a !== null) {
      this.asking = null
      this.rt.publisher.mark('pane', 'hud')
      return `Nothing was changed (${a.what}).`
    }
    if (this.staged === null) return 'No change waits.'
    const words = this.staged.items.map(Change.itemWords).join('; ')
    this.keep(null)
    return `Dropped: ${words}. The settings stay as they are.`
  }

  /** What waits, in a sentence. */
  words(): string {
    const a = this.asking
    if (a !== null) return `Not applied yet: ${a.items.filter(Change.isCostly).map(Change.itemWords).join('; ')}. ${Change.costWords(a.items, fmt.tokens(a.tokens))} /cr change later (at the next fresh context, recommended), /cr change now, or /cr change cancel.`
    if (this.staged !== null) return `Waits for the next fresh context: ${this.staged.items.map(Change.itemWords).join('; ')}.`
    return 'No change waits.'
  }

  // -------------------------------------------------------------------------
  // The boundary

  /** At the load: what an earlier runtime or session staged. A session starting fresh takes it at once. */
  async load(isFresh: boolean): Promise<void> {
    const host = this.rt.host
    if (host === null) return
    this.staged = Change.stagedOf(await host.storeGet(STORE_ENTRIES.staged).catch(() => undefined))
    this.isOwn = false
    if (isFresh) await this.atBoundary('a new session began')
  }

  /**
   * A fresh context (or a compacted one) begins: what waited is checked against the settings as they are now and applied,
   * once, before the first request. A change still being asked about costs nothing any more, so it goes too.
   */
  async atBoundary(why: string): Promise<void> {
    const rt = this.rt
    const host = rt.host
    const a = this.asking
    this.asking = null
    if (host === null) return
    // Staged by another session, and gone from the store since: that session applied or dropped it.
    if (this.staged !== null && !this.isOwn) this.staged = Change.stagedOf(await host.storeGet(STORE_ENTRIES.staged).catch(() => undefined))
    const staged = this.staged
    if (a === null && staged === null) return
    // The whole change still being asked about (a profile with its name), then what was staged before it and still differs.
    const draft = clone(rt.settings)
    const base = a === null ? rt.settings : normalizeSettings(a.change(draft) ?? draft)
    const asked = new Set((a?.items ?? []).map(i => i.patch.path))
    const items = [...(a?.items ?? []), ...(staged === null ? [] : Change.stillPending(staged, rt.settings).filter(i => !asked.has(i.patch.path)))]
    this.keep(null)
    if (items.length === 0) return
    const next = Change.withPatches(base, items.map(i => i.patch))
    const isIn = (i: Change.PendingItem) => deepEqual(Change.valueAt(next, i.patch.path), i.patch.value)
    const applied = items.filter(isIn).map(Change.itemWords)
    const failed = items.filter(i => !isIn(i)).map(Change.itemWords)
    this.last = { at: rt.clock(), what: a?.what ?? staged?.what ?? 'Changes', applied, failed }
    rt.applyQuietly(next)
    rt.trace(`change guard: ${why}: applied ${applied.length === 0 ? 'nothing' : applied.join('; ')}${failed.length === 0 ? '' : `; not taken: ${failed.join('; ')}`}`)
    if (applied.length > 0) rt.announce(`Applied with this fresh context: ${applied.join('; ')}`)
    if (failed.length > 0) rt.note(`Could not be applied at the fresh context: ${failed.join('; ')}. Set it again in Control Room.`)
  }

  /** A newer choice of the person's about the same setting: the staged one is dropped. */
  private forget(paths: readonly string[]): void {
    const s = this.staged
    if (s === null || !s.items.some(i => paths.includes(i.patch.path))) return
    const items = s.items.filter(i => !paths.includes(i.patch.path))
    this.keep(items.length === 0 ? null : { ...s, items })
  }

  private keep(staged: Change.Staged | null): void {
    const had = this.staged !== null
    this.staged = staged
    this.rt.publisher.mark('pane', 'hud')
    const host = this.rt.host
    if (host === null) return
    if (staged !== null) void host.storeSet(STORE_ENTRIES.staged, staged).catch(() => undefined)
    else if (had) void host.storeDelete(STORE_ENTRIES.staged).catch(() => undefined)
  }
}
