/**
 * Keep warm, around the Cache Guardian, whose refreshing and judging it leaves alone (app/cacheGuardian.ts): how far a pause
 * of its own reaches (features/keepWarmScope.ts), whose word the cache's lifetime is, and what was decided when, for
 * /cr diagnostics. It sends nothing and sets no timer.
 */

import { STORE_ENTRIES } from '../constants'
import * as fmt from '../core/format'
import { type CarriedPause, type KeepWarmRecord, NO_FAILURES, carriedFrom, recordOf, withFailure } from '../features/keepWarmScope'
import { updateStore } from './persist'
import type { Runtime } from './runtime'

const DECISIONS = 12

export class KeepWarmScope {
  private record: KeepWarmRecord = NO_FAILURES
  /** The pause this context was begun with, and what became of it; null where there was none, or once this context has a verdict of its own. */
  carried: CarriedPause | null = null
  /** What was decided about the next refresh, and when: newest first, this load only. */
  readonly decisions: { at: number; text: string }[] = []

  constructor(private readonly rt: Runtime) {}

  async load(): Promise<void> {
    const raw = await this.rt.host?.storeGet(STORE_ENTRIES.keepWarm).catch(() => undefined)
    this.record = recordOf(raw)
  }

  /** A context begins, or the plugin was loaded again in one, and the guardian took up what the install remembers: is that pause this chat's? */
  began(): void {
    const { cache, sessionId } = this.rt
    const kw = cache.state.keepWarm
    this.carried = null
    // A pause with a reason is this context's own, reached just now.
    if (kw.verified !== 'no' || kw.pausedReason !== null) return
    this.carried = carriedFrom(this.record, { sessionId, now: this.rt.clock(), verifiedAt: cache.memory.verifiedAt })
    if (this.carried.kind !== 'elsewhere') return
    this.decided('it paused itself in another chat; this one starts afresh')
    cache.resetVerdict()
  }

  /** Keep warm judged itself in this context. */
  judged(verdict: 'yes' | 'no', reason: string | null): void {
    this.carried = null
    const failure = { at: this.rt.clock(), sessionId: this.rt.sessionId ?? '', reason }
    this.decided(verdict === 'yes' ? 'the conversation read the cache a refresh had kept: it works' : `paused itself: ${reason ?? 'its last check failed'}`)
    this.keep(verdict === 'yes' ? () => NO_FAILURES : record => withFailure(record, failure))
  }

  /** The person turned it on again: whatever it concluded before, in this chat or others, is over. */
  again(): void {
    this.carried = null
    this.decided('turned on: it starts afresh')
    this.rt.cache.resetVerdict()
    this.keep(() => NO_FAILURES)
  }

  private keep(change: (record: KeepWarmRecord) => KeepWarmRecord): void {
    const before = JSON.stringify(this.record)
    this.record = change(this.record)
    const host = this.rt.host
    if (host === null || (before === JSON.stringify(this.record) && this.record.failures.length === 0)) return
    // Another chat may have failed since this one read the list.
    void updateStore(host, STORE_ENTRIES.keepWarm, raw => change(recordOf(raw)))
      .then(kept => void (this.record = recordOf(kept)))
      .catch(() => undefined)
  }

  /**
   * How long Claude Code says the conversation's cache lives (`promptCache.ttl`, 2.1.333): it asks for it, so its word goes
   * before anything worked out here. Without it a refresh that read only part of a one-hour cache was taken for proof of the
   * five-minute one, which called a warm cache lapsed, ended Keep warm at 45 minutes and was remembered for every later chat.
   */
  lifetime(ttl: '5m' | '1h' | null): void {
    const { cache } = this.rt
    const known = cache.state.ttl
    if (ttl === null || (known?.source === 'engine' && known.value === ttl)) return
    cache.noteTtl(ttl)
    if (known?.value === ttl) return
    this.decided(`Claude Code keeps this cache ${ttl === '1h' ? '1 hour' : '5 minutes'}${known === null ? '' : `, not the ${known.value === '1h' ? 'hour' : '5 minutes'} ${known.source === 'stored' ? 'remembered' : 'thought'}`}`)
    if (!this.rt.turn.isRunning) cache.schedule()
  }

  /** The plan as it now stands, noted when it says something else than before. */
  planned(): void {
    const plan = this.rt.cache.plan
    if (!this.rt.settings.cache.keepWarm && plan.at === null) return
    this.decided(plan.at === null ? `no refresh: ${plan.reason}` : `next refresh at ${fmt.clockSeconds(plan.at)}${plan.isProbe ? ', to learn the lifetime' : ''}`, true)
  }

  private lastPlan: string | null = null

  private decided(text: string, isPlan = false): void {
    if (isPlan && this.lastPlan === text) return
    if (isPlan) this.lastPlan = text
    this.decisions.unshift({ at: this.rt.clock(), text })
    if (this.decisions.length > DECISIONS) this.decisions.pop()
    if (!isPlan) this.rt.trace(`keep warm: ${text}`)
  }
}
