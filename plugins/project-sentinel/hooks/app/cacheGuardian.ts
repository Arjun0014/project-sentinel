/**
 * Cache Guardian: watches the main conversation's prompt cache and, when
 * asked to, keeps it warm while the person is away.
 *
 * It reads every main-thread request's usage (features/cache.ts decides what
 * it means), learns the cache's lifetime, explains misses, and schedules a
 * refresh before the cache lapses: one fork of the last request, which the
 * API serves from the cache and the transcript never sees. Each refresh is
 * checked, and the first request after the expiry it replaced must still
 * read the cache; if refreshes do not hold it, Keep warm turns itself off.
 *
 * It also keeps Control Room's own system-prompt section stable while the
 * cache is warm, so a setting changed mid-context reaches Claude as a note
 * instead of rebuilding the whole cache.
 */

import type { ModelForkResult, Timer } from 'claude-code'

import type { CacheMemo, CacheMissView, CacheView, HudModel, RefreshView } from '../../types'
import { STORE_ENTRIES } from '../constants'
import { fingerprint } from '../core/hash'
import type { Settings } from '../core/settings'
import * as Cache from '../features/cache'
import { KEEP_WARM_PROMPT } from '../features/prompts'
import type { Host } from '../host'

type Ctx = {
  host: () => Host | null
  /** Milliseconds since the epoch: the Runtime's clock (a test's manual one). */
  now: () => number
  settings: () => Settings
  isTurnRunning: () => boolean
  contextTokens: () => number
  /** Why a refresh is pointless now (a handoff about to clear the context), else null. */
  standDown: () => string | null
  changed: () => void
  /** A miss the person should hear about now. */
  missed: (miss: Cache.CacheMiss) => void
  /** Keep warm's verdict on itself, and why it paused when it did. */
  verdict: (verdict: 'yes' | 'no', reason: string | null) => void
  /** A watcher holding this cache until it wakes (its Keep warm strategy or Smart's hold), else null. */
  hold: () => { until: number; label?: string | null } | null
  /**
   * Claude Code's latest reading of the conversation's cache (`promptCache`, 2.1.333 and later), and when it was read; null
   * where it gives none. Optional: a test's runtime may leave it out.
   */
  native?: () => { expiresAt: number | null; ttl: '5m' | '1h' | null; at: number } | null
  /** Reads Claude Code's figures again (`$.session.usage()`): a timer that fires acts on what is true then, not when it was set. */
  readNative?: () => Promise<void>
}

const RECENT_MISS_MS = 5 * 60_000

export class CacheGuardian {
  state: Cache.CacheState = Cache.emptyCache()
  memory: Cache.CacheMemory = Cache.memoryOf(undefined)
  plan: Cache.RefreshPlan = { at: null, reason: 'Off' }
  /** When the last main turn ended: the person's idle time starts there. */
  idleSince: number | null = null
  isRefreshing = false
  lastError: string | null = null

  private timer: Timer | null = null
  /** The plan's last line in the debug log, so the same plan is not written twice in a row. */
  private lastPlanLine: string | null = null
  private steps = new Map<string, { at: number; effort: string | null }>()
  /** The policy text the system prompt last carried, while it is held stable. */
  private delivered: string | null = null
  private style: string | null | undefined = undefined
  private tools: string | null = null
  /** Fingerprint of the policy section the last composition sent (null: none sent, or not composed yet). */
  private sentPolicy: string | null = null

  constructor(private readonly ctx: Ctx) {}

  /** What earlier sessions learned (the TTL, Keep warm's verdict). */
  async load(): Promise<void> {
    const host = this.ctx.host()
    if (host === null) return
    this.memory = Cache.memoryOf(await host.storeGet(STORE_ENTRIES.cache).catch(() => undefined))
    this.configured = Cache.configuredTtl(await host.cacheTtlConfig().catch(() => ({})))
    this.state = this.fresh()
    this.ctx.changed()
  }

  /** The lifetime Claude Code is configured to use (an environment variable, `promptCacheTtl`), read at load; null when none is set. */
  configured: Cache.TtlValue | null = null

  /** True once the session reported a claude.ai plan's rate-limit windows: the one-hour cache is its default. */
  isPlan = false

  private fresh(): Cache.CacheState {
    const m = this.memory
    const fresh = Cache.emptyCache({ ttl: m.ttl === null ? null : { value: m.ttl, source: 'stored' }, verified: m.verified })
    // What Claude Code is configured to use outranks a remembered lifetime and the plan's default.
    if (this.configured !== null) return Cache.withTtl(fresh, this.configured, 'config')
    return this.isPlan ? Cache.withTtl(fresh, '1h', 'plan') : fresh
  }

  /**
   * The session reports a claude.ai plan's rate-limit windows (five-hour, seven-day): Claude Code
   * gives its main conversation the one-hour cache by default. A hint, below anything learned or
   * remembered; a miss after more than five idle minutes corrects it.
   */
  notePlan(): void {
    if (this.isPlan) return
    this.isPlan = true
    const next = Cache.withTtl(this.state, '1h', 'plan')
    if (next === this.state) return
    this.state = next
    this.ctx.changed()
  }

  private remember(patch: Partial<Cache.CacheMemory> = {}): void {
    const s = this.state
    const next: Cache.CacheMemory = {
      v: 1,
      // What this install learned is remembered; the plan's default and the configured lifetime are read again each session.
      ttl: s.ttl !== null && s.ttl.source !== 'plan' && s.ttl.source !== 'config' ? s.ttl.value : this.memory.ttl,
      ttlSource: s.ttl !== null && !Cache.isTtlHint(s.ttl.source) && s.ttl.source !== 'config' ? s.ttl.source : this.memory.ttlSource,
      verified: s.keepWarm.verified === 'unknown' ? this.memory.verified : s.keepWarm.verified,
      verifiedAt: s.keepWarm.verified !== this.memory.verified && s.keepWarm.verified !== 'unknown' ? this.ctx.now() : this.memory.verifiedAt,
      effortRebuilds: this.memory.effortRebuilds,
      writeRates: this.memory.writeRates,
      ...patch,
    }
    if (JSON.stringify(next) === JSON.stringify(this.memory)) return
    this.memory = next
    void this.ctx.host()?.storeSet(STORE_ENTRIES.cache, next).catch(() => undefined)
  }

  /** The last request as a reload must keep knowing it (`$.state`): when it went, how large, on which model, the lifetime. */
  memoOf(sessionId: string | null): CacheMemo | null {
    const s = this.state
    if (sessionId === null || s.lastRequestAt === null || s.lastPrefix < Cache.MIN_PREFIX) return null
    return { sessionId, lastRequestAt: s.lastRequestAt, lastPrefix: s.lastPrefix, model: s.model, ttl: s.ttl?.value ?? null, lastMainAt: s.lastMainAt, lastMainInput: s.lastMainInput }
  }

  /**
   * After a reload of the plugin in the same context: the cache is the one the runtime before this
   * one saw, so its expiry is still known (the Cold Resume Guard, Keep warm under a watcher).
   */
  restoreMemo(memo: CacheMemo, sessionId: string | null): void {
    if (memo.sessionId !== sessionId || this.state.lastRequestAt !== null) return
    // A memo from before 2.1 holds the last use alone, which may have been a refresh: the conversation's own request stays unknown.
    const main = typeof memo.lastMainAt === 'number' && memo.lastMainAt <= memo.lastRequestAt ? memo.lastMainAt : null
    let next: Cache.CacheState = { ...this.state, lastRequestAt: memo.lastRequestAt, lastMainAt: main, lastPrefix: memo.lastPrefix, lastMainInput: typeof memo.lastMainInput === 'number' && memo.lastMainInput >= 0 ? memo.lastMainInput : 0, model: memo.model }
    if (memo.ttl !== null) next = Cache.withTtl(next, memo.ttl, 'stored')
    this.state = next
    // Idle since the conversation's own last request: a refresh after it is no turn of the person's.
    if (!this.ctx.isTurnRunning()) this.idleSince = main ?? memo.lastRequestAt
    this.ctx.changed()
  }

  /**
   * When Claude Code last sent a request of its own while the conversation was idle (its away
   * summary or prompt suggestion: the session's cost grew with no turn running). Such a request
   * reads this conversation's cache (seen live: an away summary read all 184k tokens three idle
   * minutes in), so the cache may be warm past the expiry derived from the conversation's own
   * requests: nothing calls it surely lapsed before this plus its lifetime. Keep warm does not plan
   * on it (it may not have read the cache).
   */
  sideRequestAt: number | null = null

  noteSideRequest(at: number): void {
    if (this.state.lastRequestAt !== null && at <= this.state.lastRequestAt) return
    this.sideRequestAt = at
  }

  /** A fresh context (/clear): its cache starts empty; the system prompt may change freely. */
  resetForContext(): void {
    this.cancel()
    this.sideRequestAt = null
    this.state = this.fresh()
    this.steps.clear()
    this.delivered = null
    this.sentPolicy = null
    this.isHeldNoteSent = false
    this.idleSince = null
    this.plan = { at: null, reason: 'Nothing cached yet' }
    this.ctx.changed()
  }

  /** Keep warm turned on again: whatever it concluded about itself before is forgotten, so it tries afresh. */
  resetVerdict(): void {
    this.state = Cache.withVerdictReset(this.state)
    this.remember({ verified: 'unknown', verifiedAt: null })
    this.lastError = null
    // Planned again at once: a refresh is owed now, not at the next turn's end.
    if (!this.ctx.isTurnRunning()) this.schedule()
    this.ctx.changed()
  }

  /** Claude Code's estimate of re-caching a context on a model (a model switch, a resume): its price per token, remembered. */
  noteWriteRate(input: { model: string; ttl: '5m' | '1h' | null; usd: number; tokens: number; pricing: string | undefined }): void {
    const writeRates = Cache.withWriteRate(this.memory.writeRates, { ...input, at: this.ctx.now() })
    if (JSON.stringify(writeRates) === JSON.stringify(this.memory.writeRates)) return
    this.remember({ writeRates })
  }

  /** Claude Code's cache-write price for this model and lifetime, if it gave one lately; null otherwise. */
  writeRate(model: string, ttl: '5m' | '1h' | null): Cache.WriteRate | null {
    return Cache.writeRateFor(this.memory.writeRates, model, ttl, this.ctx.now())
  }

  /** True when a change of effort was seen to rebuild the cache on this model (learned from earlier misses). */
  isEffortRebuilding(model: string | null): boolean {
    const m = model ?? this.state.model
    return m !== null && this.memory.effortRebuilds.includes(Cache.shortModel(m))
  }

  // ---------------------------------------------------------------------------
  // Requests

  stepStarted(key: string, effort: string | null): void {
    this.steps.set(key, { at: this.ctx.now(), effort })
    if (this.steps.size > 50) this.steps.delete(this.steps.keys().next().value as string)
  }

  /** A request of the conversation answered: weighed against the one before. Resolves to when it was sent, if that was seen. */
  stepAnswered(key: string, usage: { input_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number; model: string }): number | null {
    const start = this.steps.get(key)
    this.steps.delete(key)
    const effort = start?.effort ?? null
    this.observe({
      at: start?.at ?? this.ctx.now(),
      input: usage.input_tokens,
      read: usage.cache_read_input_tokens,
      written: usage.cache_creation_input_tokens,
      model: usage.model,
      effort,
      fingerprint: { model: usage.model, effort, tools: this.tools === null ? null : fingerprint(this.tools), policy: this.sentPolicy, style: this.style === undefined ? null : (this.style ?? 'default') },
    })
    return start?.at ?? null
  }

  /**
   * Claude Code reported that the conversation's earlier part no longer matched what the API had
   * cached (a `thinking_drop` row: the thinking made over it was dropped). Proof that the next
   * rebuild is a history change, not the cache's lifetime and not Keep warm.
   */
  noteHistoryChanged(now: number): void {
    this.state = Cache.noteChange(this.state, { cause: 'history', at: now, detail: 'Claude Code reported that the earlier conversation no longer matched the cache' })
    this.ctx.host()?.trace?.('cache: Claude Code reported a prefix change (thinking_drop): the next request rebuilds from it')
    this.ctx.changed()
  }

  private observe(req: Parameters<typeof Cache.observeRequest>[1]): void {
    const model = this.state.model
    const before = this.state.keepWarm.log
    const result = Cache.observeRequest(this.state, req)
    this.state = result.state
    this.traceSettled(before, result.state.keepWarm.log)
    if (result.miss !== null) this.ctx.missed(result.miss)
    if (result.verdict !== null) this.ctx.verdict(result.verdict, result.state.keepWarm.pausedReason)
    // An effort change followed by a miss: on this model effort is part of what the cache keys on.
    const short = model === null ? null : Cache.shortModel(model)
    const isEffortMiss = result.miss !== null && result.miss.cause === 'effort' && short !== null && !this.memory.effortRebuilds.includes(short)
    this.remember(isEffortMiss && short !== null ? { effortRebuilds: [...this.memory.effortRebuilds, short].slice(-12) } : {})
    this.keepTicking()
    this.ctx.changed()
  }

  /** One line in the debug log for each refresh the conversation's request just settled. */
  private traceSettled(before: readonly Cache.RefreshRecord[], after: readonly Cache.RefreshRecord[]): void {
    const host = this.ctx.host()
    if (host?.trace === undefined) return
    for (const r of after) {
      const was = before.find(b => b.at === r.at)
      if (was === undefined || was.status === r.status || r.main === null) continue
      const iso = (ms: number | null) => (ms === null ? '?' : new Date(ms).toISOString())
      host.trace(
        `keep warm: refresh of ${iso(r.at)} checked by the conversation's request of ${iso(r.main.at)} (${r.main.phase}; old expiry ${iso(r.oldExpiry)}, refreshed expiry ${iso(r.newExpiry)}): ${r.status.toUpperCase()} · read ${r.main.read}, wrote ${r.main.written}, uncached ${r.main.input}${r.main.changed.length > 0 ? ` · changed: ${r.main.changed.join(', ')}` : ''}`,
      )
    }
  }

  turnStarted(): void {
    this.idleSince = null
    // A refresh still out when the conversation's next request goes compares nothing (features/cache.ts withOverlappedRefresh).
    if (this.isRefreshing) this.isOverlapped = true
    this.cancel()
    this.plan = { at: null, reason: 'Claude is working: its requests keep the cache warm' }
    this.ctx.changed()
  }

  turnEnded(now: number): void {
    this.idleSince = now
    this.schedule()
  }

  // ---------------------------------------------------------------------------
  // Changes that rebuild the cache

  noteCompact(now: number): void {
    this.state = Cache.noteChange(this.state, { cause: 'compact', at: now, detail: 'The conversation was compacted' })
    this.delivered = null
    this.ctx.changed()
  }

  /** The cache lifetime as the engine reported it before a model switch. */
  noteTtl(ttl: '5m' | '1h'): void {
    this.state = Cache.withTtl(this.state, ttl, 'engine')
    this.remember()
    this.ctx.changed()
  }

  /** A model switch the engine reported: its TTL, and the rebuild it means. */
  noteModelSwitch(input: { from: string; to: string; ttl: '5m' | '1h'; now: number; by: Cache.ChangeBy }): void {
    this.state = Cache.withTtl(this.state, input.ttl, 'engine')
    if (input.from !== input.to) {
      const how = input.by === 'engine' ? 'Claude Code switched models' : 'Model changed'
      this.state = Cache.noteChange(this.state, { cause: 'model', at: input.now, detail: `${how}: ${Cache.shortModel(input.from)} → ${Cache.shortModel(input.to)}`, by: input.by })
    }
    this.remember()
    this.ctx.changed()
  }

  /** The tools offered (by name): a new or removed tool rewrites the start of every request. */
  noteTools(names: readonly string[]): void {
    const key = [...names].sort().join('\n')
    if (this.tools !== null && this.tools !== key) {
      const before = new Set(this.tools.split('\n'))
      const after = new Set(names)
      const added = names.filter(n => !before.has(n))
      const removed = [...before].filter(n => !after.has(n))
      const what = [added.length > 0 ? `${added.length} added` : '', removed.length > 0 ? `${removed.length} removed` : ''].filter(Boolean).join(', ')
      this.state = Cache.noteChange(this.state, { cause: 'tools', at: this.ctx.now(), detail: `Tools changed (${what || 'reordered'})` })
      this.ctx.changed()
    }
    this.tools = key
  }

  /**
   * The policy section for this request. While the cache is warm and worth
   * keeping, and the person asked for stable policies, the text the system
   * prompt already carries is sent again; the change went to Claude as a note.
   */
  policyText(text: string | null, outputStyle: string | null, reason: string | null): { text: string | null; isHeld: boolean } {
    if (this.style !== undefined && this.style !== outputStyle) {
      this.state = Cache.noteChange(this.state, { cause: 'style', at: this.ctx.now(), detail: `Output style changed to ${outputStyle ?? 'default'}` })
    }
    this.style = outputStyle
    const sent = (out: string | null, isHeld: boolean) => {
      this.sentPolicy = out === null ? null : fingerprint(out)
      return { text: out, isHeld }
    }
    const current = text ?? ''
    if (this.delivered === null) {
      this.delivered = current
      return sent(text, false)
    }
    if (current === this.delivered) {
      this.isHeldNoteSent = false
      return sent(text, false)
    }
    if (this.isHoldingPolicies()) return sent(this.delivered === '' ? null : this.delivered, true)
    // A cold cache is rebuilt anyway: only a warm one is lost to the change.
    if (Cache.warmthOf(this.state, this.ctx.now(), this.ctx.isTurnRunning()) === 'warm') {
      this.state = Cache.noteChange(this.state, { cause: 'policy', at: this.ctx.now(), detail: reason === null ? 'Project Sentinel policies changed' : `Project Sentinel policies changed: ${reason}`, by: 'person' })
    }
    this.delivered = current
    this.isHeldNoteSent = false
    this.ctx.changed()
    return sent(text, false)
  }

  /** The section the system prompt carries now, as last sent ('' for none); null before the first composition of this context. */
  deliveredPolicy(): string | null {
    return this.delivered
  }

  /**
   * A reload of the plugin mid-context: the system prompt still carries the section the runtime
   * before the reload sent. Taken as delivered, so a held section stays held instead of the new
   * runtime rewriting the system prompt (and rebuilding the whole cache) at its first request.
   */
  restoreDelivered(text: string): void {
    if (this.delivered !== null) return
    this.delivered = text
  }

  /** True once Claude was told, by a note, that policies other than its system prompt's apply. */
  isHeldNoteSent = false

  /** True while setting changes are told to Claude as notes, so the cached system prompt stays as it is. */
  isHoldingPolicies(): boolean {
    const s = this.ctx.settings().cache
    return s.stablePolicies && this.delivered !== null && Cache.warmthOf(this.state, this.ctx.now(), this.ctx.isTurnRunning()) === 'warm' && this.state.lastPrefix >= s.minTokens
  }

  /** True when the system prompt carries other policies than the settings now say (held stable). */
  isPolicyHeld(current: string | null): boolean {
    return this.delivered !== null && this.delivered !== (current ?? '')
  }

  // ---------------------------------------------------------------------------
  // Keep warm

  cancel(): void {
    this.timer?.cancel()
    this.timer = null
  }

  /** The session ends: no refresh, no countdown. */
  stop(): void {
    this.cancel()
    this.ticker?.cancel()
    this.ticker = null
  }

  /** Keep warm's two clocks now (features/cache.ts keepWarmTiming): the allowance from the idle start, the cache's lifetime. */
  timing(now: number): Cache.KeepWarmTiming {
    const s = this.ctx.settings().cache
    const hold = this.ctx.hold()
    return Cache.keepWarmTiming(this.state, {
      now,
      isOn: s.keepWarm || hold !== null,
      isTurnRunning: this.ctx.isTurnRunning(),
      idleSince: this.idleSince,
      maxIdleMinutes: s.maxIdleMinutes,
      hold,
      plan: this.plan,
    })
  }

  refreshPlan(now: number): Cache.RefreshPlan {
    const s = this.ctx.settings().cache
    const hold = this.ctx.hold()
    return Cache.nextRefresh(this.state, {
      now,
      isOn: s.keepWarm || hold !== null,
      isTurnRunning: this.ctx.isTurnRunning(),
      contextTokens: Math.max(this.ctx.contextTokens(), this.state.lastPrefix),
      minTokens: s.minTokens,
      idleSince: this.idleSince,
      maxIdleMs: s.maxIdleMinutes * 60_000,
      standDown: this.ctx.standDown(),
      holdUntil: hold?.until ?? null,
    })
  }

  /** A turn began while the refresh in flight was out. */
  private isOverlapped = false
  /** The last time Claude Code's later use of the cache was taken over, so the debug log says it once. */
  private adoptedAt: number | null = null

  /**
   * Claude Code's own expiry, where it knows of a later use of the cache than this runtime saw (features/cache.ts
   * withNativeTouch): the last use moves to it, and the plan with it. Only a reading taken after the last use seen here is
   * weighed; one that says less changes nothing.
   */
  private adoptNative(): void {
    const native = this.ctx.native?.() ?? null
    const s = this.state
    if (native === null || s.lastRequestAt === null || native.at < s.lastRequestAt) return
    const next = Cache.withNativeTouch(s, native, this.ctx.now())
    if (next === s) return
    this.state = next
    if (this.adoptedAt !== next.lastRequestAt) {
      this.adoptedAt = next.lastRequestAt
      const iso = (ms: number | null) => (ms === null ? '?' : new Date(ms).toISOString())
      this.ctx.host()?.trace?.(`keep warm: Claude Code reports the cache used at ${iso(next.lastRequestAt)}, after the last use seen here (${iso(s.lastRequestAt)}): its expiry is ${iso(native.expiresAt)}`)
    }
  }

  /** Plans the next refresh (or says why there is none) and sets its timer. */
  schedule(): void {
    this.cancel()
    const host = this.ctx.host()
    if (host === null) return
    this.adoptNative()
    this.plan = this.refreshPlan(this.ctx.now())
    this.ctx.changed()
    const plan = this.plan
    // One line per plan: a turn's end and the step it moves Autopilot to both plan again, often to the same.
    const line = plan.at === null ? `keep warm: no refresh planned (${plan.reason})` : `keep warm: next refresh at ${new Date(plan.at).toISOString()}${plan.isProbe ? ' (probe)' : ''}`
    if (line !== this.lastPlanLine) host.trace?.(line)
    this.lastPlanLine = line
    if (plan.at === null) return
    this.timer = host.after(Math.max(1000, plan.at - this.ctx.now()), () => {
      this.timer = null
      void this.refresh(plan.isProbe, plan.at)
    })
  }

  private async refresh(isProbe: boolean, plannedAt: number | null): Promise<void> {
    const host = this.ctx.host()
    if (host === null || this.isRefreshing) return
    // Held from here, so a plan made while Claude Code's figures are read again cannot send a second refresh beside this one.
    this.isRefreshing = true
    this.isOverlapped = false
    // The world may have moved since the timer was set: Claude Code's own figures are read again, and the plan made anew.
    await this.ctx.readNative?.().catch(() => undefined)
    this.adoptNative()
    const plan = this.refreshPlan(this.ctx.now())
    if (plan.at === null || plan.at > this.ctx.now() + 5000 || this.ctx.isTurnRunning()) {
      this.isRefreshing = false
      this.schedule()
      return
    }
    const at = this.ctx.now()
    const oldExpiry = Cache.expiresAt(this.state)
    const mainExpiry = Cache.mainExpiresAt(this.state)
    const reusable = Cache.reusableOf(this.state)
    const iso = (ms: number | null) => (ms === null ? '?' : new Date(ms).toISOString())
    host.trace?.(
      `keep warm: refresh sent at ${iso(at)} (planned ${iso(plannedAt)}; ttl ${this.state.ttl?.value ?? '?'}; old expiry ${iso(oldExpiry)}; the conversation's last request ${iso(this.state.lastMainAt)}, its own expiry ${iso(mainExpiry)}; expects ${reusable} of ${this.state.lastPrefix} cached)`,
    )
    let result: ModelForkResult | null = null
    try {
      result = await host.fork(KEEP_WARM_PROMPT)
    } catch (error) {
      this.lastError = error instanceof Error ? error.message.slice(0, 120) : String(error).slice(0, 120)
    }
    const endAt = this.ctx.now()
    // What Claude Code's own clock says once the fork is answered (on 2.1.345 to 2.1.352 the fork moves it): kept beside the record.
    if (result !== null) await this.ctx.readNative?.().catch(() => undefined)
    const native = this.ctx.native?.() ?? null
    const nativeExpiry = native !== null && native.at >= endAt ? native.expiresAt : null
    const isOverlapped = this.isOverlapped || this.ctx.isTurnRunning()
    this.isRefreshing = false
    this.isOverlapped = false
    if (result !== null && (result.isAnswered || result.reason !== 'nothing-to-fork')) {
      const u = result.usage
      const answered = u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens > 0
      if (answered) {
        this.lastError = null
        this.observe({ at, endAt, input: u.input_tokens, read: u.cache_read_input_tokens, written: u.cache_creation_input_tokens, model: null, effort: null, isRefresh: true, isProbe: plan.isProbe || isProbe, plannedAt, reusable, isOverlapped, nativeExpiry })
        const r = this.state.keepWarm.log[0]
        const verdict = r === undefined ? '?' : r.status === 'untested' ? 'OVERLAPPED' : !r.isHit ? 'MISS' : r.coverage === 'full' ? 'HIT' : 'PARTIAL HIT'
        host.trace?.(
          `keep warm: fork ${verdict} · read ${u.cache_read_input_tokens} of ${reusable}, wrote ${u.cache_creation_input_tokens}, uncached ${u.input_tokens} · answered ${iso(endAt)} · Claude Code's expiry now ${iso(nativeExpiry)} · ${r?.newExpiry != null ? `refreshed expiry ${iso(r.newExpiry)} · awaiting the conversation's next request` : (r?.note ?? 'no new expiry')}`,
        )
      } else if (!result.isAnswered) {
        this.lastError = result.reason === 'api-error' ? `The API refused the refresh${result.error === undefined || result.error === 'unknown' ? '' : ` (${result.error})`}` : `No reply (${result.reason})`
      }
    }
    // A failed attempt tries again in two minutes while the cache can still be saved.
    if (this.lastError !== null && host !== null) {
      host.trace?.(`keep warm: refresh failed (${this.lastError}); trying again in 2 min`)
      this.cancel()
      this.timer = host.after(120_000, () => {
        this.timer = null
        this.schedule()
      })
      this.ctx.changed()
      return
    }
    this.schedule()
  }

  // ---------------------------------------------------------------------------
  // Views

  view(now: number): CacheView {
    const s = this.state
    const settings = this.ctx.settings().cache
    const plan = this.plan
    return {
      warmth: Cache.warmthOf(s, now, this.ctx.isTurnRunning()),
      ttl: s.ttl?.value ?? null,
      ttlSource: s.ttl?.source ?? null,
      expiresAt: Cache.expiresAt(s),
      lastRequestAt: s.lastRequestAt,
      mainRequestAt: s.lastMainAt,
      mainExpiresAt: Cache.mainExpiresAt(s),
      cachedTokens: s.lastPrefix,
      requests: s.requests,
      hitRatio: Cache.hitRatio(s),
      read: s.read,
      written: s.written,
      model: s.model,
      keepWarm: {
        isOn: settings.keepWarm,
        nextAt: plan.at,
        isProbe: plan.at !== null && plan.isProbe,
        reason: plan.at === null ? plan.reason : null,
        refreshes: s.keepWarm.refreshes,
        lastAt: s.keepWarm.lastAt,
        lastRead: s.keepWarm.lastRead,
        lastHit: s.keepWarm.lastHit,
        verified: s.keepWarm.verified,
        maxIdleMinutes: settings.maxIdleMinutes,
        isRefreshing: this.isRefreshing,
        error: this.lastError,
        main: Cache.mainVerification(s.keepWarm),
        pausedReason: s.keepWarm.pausedReason,
        log: s.keepWarm.log.slice(0, 6).map(refreshView),
        timing: this.timing(now),
      },
      misses: s.misses.slice(0, 8).map(m => missView(m, settings)),
      policies: { isStable: settings.stablePolicies, isHolding: this.isHoldingPolicies() },
      guardModelSwitch: settings.guardModelSwitch,
      native: null,
    }
  }

  /**
   * The cache for the status bar: whether it is warm, and for how long. It shows while it can matter: when the person is away
   * and the cache is worth keeping (its time left, or that it lapsed); while Claude works, its requests keep the cache warm and
   * the reading would only be noise. A costly rebuild is no state of the cache: it is said in the bar's top line (its incident,
   * or `recentMiss` until there is one) and in the reading's card, never in place of warm or cold.
   */
  hud(now: number, isTurnRunning = false): HudModel['cache'] {
    const s = this.state
    // While a turn runs, its requests keep the cache warm: on time alone it is never called lapsed then.
    const warmth = Cache.warmthOf(s, now, isTurnRunning)
    if (warmth === 'none') return null
    const latest = s.misses[0]
    // Only a costly rebuild is worth the status bar's attention, and only for a few minutes.
    const recent = latest !== undefined && now - latest.at < RECENT_MISS_MS && latest.kind !== 'lifecycle' && latest.severity === 'warn' ? latest : null
    const expiresAt = Cache.expiresAt(s)
    const ttl = Cache.ttlMs(s)
    const leftMs = warmth === 'warm' && expiresAt !== null ? Math.max(0, expiresAt - now) : null
    const fraction = leftMs !== null && ttl !== null ? leftMs / ttl : warmth === 'warm' ? 1 : 0
    // Near the expiry with no refresh coming before it: amber, worth a look.
    const isRefreshing = this.plan.at !== null && expiresAt !== null && this.plan.at < expiresAt
    const isNear = leftMs !== null && ttl !== null && leftMs <= Cache.leadMs(ttl) && !isRefreshing
    const text = warmth === 'warm' ? (leftMs === null ? 'warm' : leftWords(leftMs)) : warmth === 'cold' ? 'cold' : 'lapsed?'
    return {
      warmth,
      ttl: s.ttl?.value ?? null,
      expiresAt,
      leftMs,
      fraction,
      text,
      tone: isNear ? 'warn' : warmth === 'warm' ? 'normal' : 'muted',
      cachedTokens: s.lastPrefix,
      keepWarm: (this.ctx.settings().cache.keepWarm || this.ctx.hold() !== null) && s.keepWarm.verified !== 'no',
      nextRefreshAt: this.plan.at,
      recentMiss: recent === null ? null : { label: Cache.CAUSE_LABEL[recent.cause], recached: recent.recached, severity: recent.severity, at: recent.at },
      isShown: !isTurnRunning && s.lastPrefix >= this.ctx.settings().cache.minTokens,
      isInUse: isTurnRunning,
    }
  }

  // ---------------------------------------------------------------------------
  // The countdown

  private ticker: Timer | null = null

  /**
   * While the cache is warm, the status bar's countdown and the panel's
   * expiry move on once a minute (one republish; nothing is sent anywhere).
   * The tick stops once the cache is cold.
   */
  private keepTicking(): void {
    const host = this.ctx.host()
    if (host === null || this.ticker !== null) return
    this.ticker = host.every(60_000, () => {
      const warmth = Cache.warmthOf(this.state, this.ctx.now(), this.ctx.isTurnRunning())
      this.ctx.changed()
      if (warmth !== 'warm') {
        this.ticker?.cancel()
        this.ticker = null
      }
    })
  }
}

/** "52m", "1h", "<1m": the time a warm cache has left, as the status bar says it. */
export function leftWords(ms: number): string {
  if (ms < 60_000) return '<1m'
  const m = Math.ceil(ms / 60_000)
  return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 === 0 ? '' : ` ${m % 60}m`}` : `${m}m`
}

export function missView(m: Cache.CacheMiss, settings: Settings['cache']): CacheMissView {
  return {
    at: m.at,
    cause: m.cause,
    label: Cache.CAUSE_LABEL[m.cause],
    kind: m.kind,
    severity: m.severity,
    certainty: m.certainty,
    recached: m.recached,
    read: m.read,
    prefix: m.prefix,
    isPartial: m.isPartial,
    detail: m.detail,
    advice: Cache.adviceFor(m, { keepWarm: settings.keepWarm, stablePolicies: settings.stablePolicies }),
    isRefresh: m.isRefresh,
    verdict: null, incidentId: null,
  }
}

export function refreshView(r: Cache.RefreshRecord): RefreshView {
  return {
    at: r.at,
    isHit: r.isHit,
    read: r.read,
    written: r.written,
    input: r.input,
    status: r.status,
    oldExpiry: r.oldExpiry,
    newExpiry: r.newExpiry,
    main: r.main === null ? null : { at: r.main.at, read: r.main.read, written: r.main.written, phase: r.main.phase, changed: r.main.changed, coverage: r.main.coverage ?? null },
    note: r.note,
    reusable: r.reusable ?? r.expected,
    coverage: r.coverage ?? null,
    answeredAt: r.answeredAt ?? null,
    nativeExpiry: r.nativeExpiry ?? null,
  }
}
