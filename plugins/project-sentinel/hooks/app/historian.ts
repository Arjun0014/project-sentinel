/**
 * The historian: what outlives a context. It counts what happens, where it happens, once; explains a costly cache
 * rebuild from the evidence on this machine; and keeps incidents until the person has seen to them.
 *
 * It watches and writes, and changes nothing Claude reads or does. Counts are gathered in memory as one batch and
 * written at a turn's end, at a handoff, and at most LIMITS.historyFlushMs after the first of them (one timer, set
 * only while something waits). Every write goes through compare-and-set, so sessions open at once add up instead of
 * overwriting each other. Keep warm is only read (its own refresh log).
 *
 * With Analytics off nothing is counted or stored but incidents, which are always kept.
 */

import type { Timer } from 'claude-code'

import { LIMITS, STORE_ENTRIES, VERSION } from '../constants'
import { fingerprint } from '../core/hash'
import * as fmt from '../core/format'
import { clean } from '../core/text'
import { type CacheMiss, TTL_MS, isRebuild, shortModel } from '../features/cache'
import * as Chain from '../features/chain'
import * as History from '../features/history'
import * as Incidents from '../features/incidents'
import * as Rebuild from '../features/rebuild'
import { configDirFromEnv, configDirOf } from './formerStore'
import { updateStore } from './persist'
import type { Runtime } from './runtime'

/** The evidence is read this long after the answer: Claude Code has written its records by then, and said what came beside. */
const EVIDENCE_AFTER_MS = 1_500
/** How much of the transcript's end is read for the request's record, smallest first; the last is the engine's limit. */
const TAIL_STEPS = [512 * 1024, 4 * 1024 * 1024 - 1024] as const
/** One reading of the machine's load a minute is enough for a mean. */
const LOAD_EVERY_MS = 60_000
/** Every project's record is read again for All time at most this often. */
const ALL_FRESH_MS = 60_000

type LiveContext = Omit<History.ContextEntry, 'stats'>

/** What the Runtime knows of a main-conversation request once it is answered. */
export type AnsweredRequest = {
  /** The turn and the step: the same request told twice is counted once. */
  key: string
  read: number
  written: number
  input: number
  output: number
  model: string
  /** The context's size after it. */
  tokens: number
  /** The prompt the request before it had cached; 0 when none is known. */
  expected: number
  /** The context's first request, whose cache had to be written to begin with. */
  isInit: boolean
  /**
   * When the request was sent (its step began); null when not seen. What was loaded before then went with it; a load after it
   * waits for the next one, for Claude Code may answer a request after a tool it asked for has run.
   */
  startedAt: number | null
}

export class Historian {
  /** Every incident kept on this machine, newest first. */
  incidents: Incidents.Incident[] = []
  /** This project's record as it was last read or written; null before the load, or with nothing recorded. */
  record: History.ProjectHistory | null = null
  /** Every project's record, read when All time is looked at. */
  all: History.ProjectHistory[] = []
  loads: History.ToolLoads = {}
  /** The transcript's path as `classic.SessionStart` named it (an engine without `$.session.info`). */
  transcript: string | null = null
  isLoaded = false

  private allAt = 0
  private trail: Incidents.TrailEvent[] = []
  private pending: History.Delta | null = null
  private pendingLoads: History.ToolLoads = {}
  private context: LiveContext | null = null
  /** This context answered a request: one opened and left unused is not recorded. */
  private isUsed = false
  /** The contexts that ended last, as they ended: what is learned of them a moment later still belongs to them. */
  private ended = new Map<string, LiveContext>()
  private seen = new Set<string>()
  private endedTasks = new Set<string>()
  /** Tools loaded through ToolSearch and not yet sent with a request: each with when it was loaded. */
  private loaded: { name: string; at: number }[] = []
  private timer: Timer | null = null
  private writing: Promise<void> = Promise.resolve()
  private batches = 0
  private hooks = { calls: 0, ms: 0 }
  private loadAt = 0
  /** The session's cost figure as last read, the part of it already counted, and the last context's final figure. */
  private usd: { seen: number | null; counted: number; echo: number | null } = { seen: null, counted: 0, echo: null }
  /** Keep warm's refreshes up to this time are counted. */
  private refreshedAt = 0
  private isTidied = false

  constructor(private readonly rt: Runtime) {}

  // -------------------------------------------------------------------------
  // Loading, and the context under way

  key(): string {
    return History.projectKey(this.rt.root)
  }

  isCounting(): boolean {
    return this.rt.settings.analytics.enabled
  }

  /** At a session's start or a reload: what is kept on this machine, and this context's entry if it has one. */
  async load(): Promise<void> {
    const host = this.rt.host
    if (host === null) return
    const [record, incidents, loads] = await Promise.all([
      host.storeGet(`${STORE_ENTRIES.historyPrefix}${this.key()}`).catch(() => undefined),
      host.storeGet(STORE_ENTRIES.incidents).catch(() => undefined),
      host.storeGet(STORE_ENTRIES.toolLoads).catch(() => undefined),
    ])
    this.record = History.unpackProject(record)
    this.incidents = Incidents.incidentsOf(incidents)
    this.loads = History.toolLoadsOf(loads)
    // The record kept to 2.1.0 counted loads against the wrong request: never read, and gone once.
    void host.storeDelete(STORE_ENTRIES.formerToolLoads).catch(() => undefined)
    this.isLoaded = true
    this.opened()
    this.changed()
  }

  /** The context the conversation is in now, as the run describes it (a reload goes on with the same entry). */
  opened(): void {
    const rt = this.rt
    const session = rt.run === null ? undefined : Chain.currentSession(rt.run)
    if (rt.sessionId === null || session === undefined || session.id !== rt.sessionId) {
      this.context = null
      return
    }
    const kept = this.record?.contexts.find(c => c.id === rt.sessionId)
    this.context = { id: rt.sessionId, runId: rt.run?.id ?? null, run: rt.run?.number ?? null, index: session.index, startedAt: session.startedAt, endedAt: null, start: session.start, end: null, model: null, window: null, baseline: null, peak: 0, last: 0, growth: [] }
    this.isUsed = kept !== undefined
    this.usd = { seen: null, counted: kept?.stats.c.usd ?? 0, echo: this.usd.echo }
    this.loaded = []
    this.refreshedAt = rt.clock()
  }

  /** The context ended (a handoff, a clear, the session's end): its entry is closed, and everything counted is written. */
  closed(input: { end: string; at: number; isHandoff?: boolean }): Promise<void> {
    const context = this.context
    if (context !== null && this.isUsed) {
      this.context = { ...context, endedAt: input.at, end: input.end }
      this.ended.set(context.id, this.context)
      if (this.ended.size > 4) this.ended.delete(this.ended.keys().next().value as string)
      this.add(input.isHandoff === true ? { handoffs: 1 } : {})
    }
    this.usd = { seen: null, counted: 0, echo: this.usd.seen }
    this.context = null
    this.isUsed = false
    return this.flush()
  }

  // -------------------------------------------------------------------------
  // Counting

  private batch(at: number): History.Delta {
    this.pending ??= History.emptyDelta(`${fingerprint(`${this.rt.sessionId ?? ''}${at}`)}-${(this.batches += 1)}`, this.key(), History.projectLabel(this.rt.root), at)
    return this.pending
  }

  /** Counts something once, for its day and its context. `contextId`: the context it belongs to, which may have ended since. */
  add(change: Partial<History.Counts>, tally: Partial<Pick<History.Stats, 'causes' | 'models' | 'extensions'>> = {}, contextId: string | null = this.context?.id ?? null): void {
    if (!this.isCounting()) return
    const at = this.rt.clock()
    const empty = History.emptyStats()
    const stats: History.Stats = { ...empty, ...tally, c: { ...empty.c, ...change } }
    const batch = this.batch(at)
    if (!History.isEmpty(stats)) {
      const day = History.dayOf(at)
      batch.days[day] = History.addStats(batch.days[day] ?? empty, stats)
    }
    const into = contextId === null ? null : contextId === this.context?.id ? (this.isUsed ? this.context : null) : (this.ended.get(contextId) ?? null)
    if (into !== null) {
      const i = batch.contexts.findIndex(c => c.id === into.id)
      const was = batch.contexts[i]
      if (was === undefined) batch.contexts.push({ ...into, add: stats })
      else batch.contexts[i] = { ...into, add: History.addStats(was.add, stats) }
    }
    this.later()
  }

  /** A request of the main conversation answered in this context. */
  answered(r: AnsweredRequest): void {
    if (this.seen.has(r.key)) return
    this.seen.add(r.key)
    if (this.seen.size > 400) this.seen.delete(this.seen.values().next().value as string)
    const rt = this.rt
    this.isUsed = true
    if (this.context !== null) {
      const minute = Math.max(0, Math.floor((rt.clock() - this.context.startedAt) / 60_000))
      this.context = {
        ...this.context,
        model: r.model === '' ? this.context.model : r.model,
        window: rt.ctx.window ?? this.context.window,
        baseline: this.context.baseline ?? rt.ctx.baseline,
        peak: Math.max(this.context.peak, r.tokens),
        last: r.tokens,
        growth: History.withGrowth(this.context.growth, [minute, Math.round(r.tokens / 1000)]),
      }
    }
    const prompt = r.read + r.written + r.input
    this.add(
      { requests: 1, read: r.read, written: r.written, uncached: r.input, output: r.output, ...(r.isInit ? { inits: 1, initTokens: r.written } : {}) },
      { models: r.model === '' ? {} : { [shortModel(r.model)]: { n: 1, tokens: prompt } } },
    )
    this.learnLoads(r)
  }

  /**
   * The tools that went with a request sent at `at`: those loaded before it was sent. Claude Code may answer a request after a
   * tool it asked for has run (ToolSearch answers at once), so a load is the next request's, never the one being answered.
   */
  private carried(at: number | null): string[] {
    const sent = at === null ? this.loaded : this.loaded.filter(l => l.at <= at)
    return [...new Set(sent.map(l => l.name))]
  }

  /** What loading each tool did to the cache: told only by a request over a prompt large enough to see it. */
  private learnLoads(r: AnsweredRequest): void {
    const names = this.carried(r.startedAt)
    this.loaded = r.startedAt === null ? [] : this.loaded.filter(l => l.at > r.startedAt!)
    if (names.length === 0 || r.expected < History.LOAD_LEARN_TOKENS) return
    const rebuilt = isRebuild(r.expected, r.read) && r.expected - r.read >= LIMITS.incidentTokens ? 1 : 0
    const learned = Object.fromEntries(names.map(n => [n, { loads: 1, rebuilt, at: this.rt.clock() }]))
    this.loads = History.addToolLoads(this.loads, learned)
    this.pendingLoads = History.addToolLoads(this.pendingLoads, learned)
    this.later()
  }

  /** Tools Claude loaded through ToolSearch: they are part of the next request. */
  toolsLoaded(names: readonly string[]): void {
    const own = names.filter(n => n !== '' && n.length <= 120)
    if (own.length === 0) return
    const at = this.rt.clock()
    this.loaded = [...this.loaded.filter(l => !own.includes(l.name)), ...own.map(name => ({ name, at }))].slice(-200)
    this.mark(own.length === 1 ? `Claude loaded the tool ${own[0]}` : `Claude loaded ${own.length} tools (${own.slice(0, 3).join(', ')}${own.length > 3 ? ', …' : ''})`)
  }

  /** The session's cost as Claude Code reports it: what it grew by since it was last counted. */
  cost(usd: number | undefined): void {
    if (usd === undefined || !Number.isFinite(usd) || usd < 0 || !this.isLoaded || this.context === null || !this.isUsed) return
    const u = this.usd
    // The context before this one's last figure, read again after the boundary: not this context's.
    if (u.echo !== null && u.seen === null && usd === u.echo) return
    // Below what was counted: the session's own count began again (a resume in a new process).
    const from = u.seen ?? (usd >= u.counted ? u.counted : 0)
    const grown = usd - (usd >= from ? from : 0)
    this.usd = { seen: usd, counted: u.counted + grown, echo: null }
    if (grown > 0) this.add({ usd: grown })
  }

  /** A background task ended, as Claude Code reported it (its notification and a stop may both say so). */
  taskEnded(id: string, status: string | null): void {
    if (this.endedTasks.has(id)) return
    this.endedTasks.add(id)
    if (this.endedTasks.size > 400) this.endedTasks.delete(this.endedTasks.values().next().value as string)
    const isFailed = status !== null && status !== 'completed'
    this.add({ tasks: 1, ...(isFailed ? { tasksFailed: 1 } : {}) })
    this.mark(`A background task ended${status === null ? '' : ` (${status})`}`)
  }

  /** A tool call ended. An MCP server or a skill it belongs to is counted by name. */
  toolEnded(tool: string, input: Record<string, unknown>, isFailed: boolean): void {
    const server = /^mcp__(.+?)__/.exec(tool)?.[1]
    const skill = tool === 'Skill' && typeof input.skill === 'string' ? clean(input.skill, 60) : ''
    const name = server !== undefined ? `mcp:${server.slice(0, 60)}` : skill !== '' ? `skill:${skill}` : null
    this.add({ tools: 1, ...(isFailed ? { toolsFailed: 1 } : {}) }, name === null ? {} : { extensions: { [name]: { n: 1, tokens: 0 } } })
  }

  /** The machine's load, from the sampler when it already runs: one reading a minute. */
  machine(cpu: number | null, ram: number | null): void {
    const now = this.rt.clock()
    if (cpu === null || ram === null || now - this.loadAt < LOAD_EVERY_MS) return
    this.loadAt = now
    this.add({ loadSamples: 1, cpuSum: cpu, ramSum: ram, maxCpu: cpu, maxRam: ram })
  }

  /** Time one of the plugin's own hooks took: kept apart until a write, so counting it costs nothing. */
  hookTime(ms: number): void {
    this.hooks.calls += 1
    this.hooks.ms += Math.max(0, ms)
  }

  /** Keep warm's refreshes, read from its own log: each counted once, never influenced. */
  refreshes(): void {
    const log = this.rt.cache.state.keepWarm.log.filter(r => r.at > this.refreshedAt)
    if (log.length === 0) return
    this.refreshedAt = Math.max(...log.map(r => r.at))
    this.add({ refreshes: log.length, refreshHits: log.filter(r => r.isHit).length, refreshRead: log.reduce((n, r) => n + r.read, 0) })
    for (const r of log) this.mark(`Keep warm refreshed the cache (${r.isHit ? 'read it' : 'found it gone'})`, r.at)
  }

  /** A moment worth setting beside an incident: what kind of thing happened, never what was said or read. */
  mark(text: string, at: number = this.rt.clock()): void {
    this.trail = Incidents.withTrail(this.trail, { at, text: clean(text, 160) })
  }

  // -------------------------------------------------------------------------
  // Rebuilds

  /**
   * The main conversation wrote again what it had cached. Counted at once; one that cost enough is explained a moment
   * later from the evidence, and kept as an incident. Keep warm's own misses are its log's business.
   */
  missed(miss: CacheMiss, facts: { model: string | null; effort: string | null; ttl: '5m' | '1h' | null; written: number }): void {
    if (miss.isRefresh) return
    this.isUsed = true
    this.add({ rebuilds: 1, rebuiltTokens: miss.recached })
    const contextId = this.context?.id ?? null
    const tally = (cause: string) => this.add({}, { causes: { [cause]: { n: 1, tokens: miss.recached } } }, contextId)
    const host = this.rt.host
    if (host === null || miss.recached < LIMITS.incidentTokens || miss.kind === 'lifecycle') {
      tally(miss.cause)
      return
    }
    // The tools sent with the rebuilt request: loaded before it went (`miss.at`), whenever the request before it was answered.
    const names = this.carried(miss.at)
    const tools = names.length === 0 ? null : { names, before: History.worstLoad(this.loads, names) }
    const where = this.where()
    const answeredAt = this.rt.clock()
    // The record is in this context's transcript: named now, for a handoff may start another before it is read.
    const known = this.transcript
    const sessionId = this.rt.sessionId
    const transcript = host.transcriptPath().catch(() => null).then(path => path ?? known)
    host.after(EVIDENCE_AFTER_MS, () => {
      void this.explain(miss, { ...facts, tools, answeredAt, transcript, sessionId })
        .catch(error => {
          this.rt.trace(`incident: the evidence could not be read: ${error instanceof Error ? clean(error.message, 120) : String(error)}`)
          return null
        })
        .then(verdict => {
          tally(History.countedCause(miss.cause, verdict?.causes[0]?.id ?? null))
          return this.incidentOfMiss(miss, facts, verdict, where)
        })
    })
  }

  private async explain(miss: CacheMiss, input: { ttl: '5m' | '1h' | null; tools: Rebuild.RebuildInput['toolsLoaded']; answeredAt: number; transcript: Promise<string | null>; sessionId: string | null }): Promise<Rebuild.RebuildVerdict & { diagnosis: Rebuild.ApiDiagnosis | null }> {
    const host = this.rt.host
    const [usage, found, signInAt] = await Promise.all([host?.usage().catch(() => null) ?? null, this.requestPair(await input.transcript, miss.at, input.answeredAt), this.signInAt()])
    const r = miss.refresh ?? null
    const verdict = Rebuild.judgeRebuild({
      at: miss.at,
      gapMs: miss.gapMs,
      ttlMs: input.ttl === null ? null : TTL_MS[input.ttl],
      own: { cause: miss.cause, certainty: miss.certainty, detail: miss.detail },
      // Claude Code's own word is about the context it is in now: after a handoff, not this rebuild's.
      native: this.rt.sessionId === input.sessionId ? Rebuild.nativeCacheOf(usage) : null,
      read: miss.read,
      prefix: miss.prefix,
      pair: found.pair,
      toolsLoaded: input.tools,
      pairMissing: found.why,
      signInAt,
      isRefresh: false,
      mainGapMs: miss.mainGapMs ?? null,
      refresh: r === null ? null : { at: r.at, read: r.read, reusable: r.reusable, coverage: r.coverage, isInTime: r.isInTime, oldExpiry: r.oldExpiry, newExpiry: r.newExpiry, nativeExpiry: r.nativeExpiry },
      diagnosis: found.diagnosis,
    })
    return { ...verdict, diagnosis: found.diagnosis }
  }

  /**
   * Claude Code's record of the rebuilt request and the one before it, from the transcript's end, and the API's own diagnosis
   * of the rebuilt one where its answer carries one. Fingerprints and the diagnosis's kind leave here, text never does.
   */
  private async requestPair(path: string | null, sentAt: number, answeredAt: number): Promise<{ pair: Rebuild.RequestPair | null; why: string | null; diagnosis: Rebuild.ApiDiagnosis | null }> {
    const host = this.rt.host
    if (host === null) return { pair: null, why: 'not connected to Claude Code', diagnosis: null }
    if (path === null || path === '') return { pair: null, why: 'this session keeps no transcript on this machine', diagnosis: null }
    const stat = await host.stat(path, false).catch(() => null)
    if (stat === null || stat.kind !== 'file') return { pair: null, why: 'the transcript could not be found', diagnosis: null }
    let hasRecords = false
    for (const step of TAIL_STEPS) {
      const length = Math.min(step, stat.size)
      const text = await host.readRange(path, stat.size - length, length).catch(() => null)
      if (text === null) return { pair: null, why: 'the transcript could not be read', diagnosis: null }
      // An engine from before ranges answers the whole file.
      const piece = text.length > length ? text.slice(-length) : text
      const facts = Rebuild.requestFacts(piece)
      hasRecords ||= facts.length > 0
      const pair = Rebuild.pairFor(facts, { sentAt, answeredAt })
      if (pair !== null) return { pair, why: null, diagnosis: Rebuild.diagnosisFor(piece, pair.sends.at(-1)!.id) }
      if (length === stat.size) break
    }
    return { pair: null, why: hasRecords ? 'its record was not found at the end of the transcript' : 'this Claude Code keeps no record of its requests', diagnosis: null }
  }

  /** When Claude Code's saved sign-in last changed: the file's time, never its content. Null where there is no such file. */
  private async signInAt(): Promise<number | null> {
    const host = this.rt.host
    if (host === null) return null
    const env = await host.configEnv().catch(() => null)
    const dir = (env === null ? null : configDirFromEnv(env)) ?? configDirOf(this.transcript ?? undefined)
    if (dir === null) return null
    const stat = await host.stat(`${dir}${dir.includes('\\') ? '\\' : '/'}.credentials.json`, false).catch(() => null)
    return stat === null || stat.kind !== 'file' || stat.mtimeMs <= 0 ? null : stat.mtimeMs
  }

  /**
   * Keep warm's part in a rebuild, kept with its incident: the conversation's request before and its own expiry, the last
   * refresh between the two and what the conversation's request then showed of it. Null where no refresh went between them.
   */
  keepWarmFacts(miss: CacheMiss, ttl: '5m' | '1h' | null, apiReason: string | null = null): Incidents.KeepWarmFacts | null {
    const r = miss.refresh ?? null
    if (r === null) return null
    const mainAt = miss.mainGapMs == null ? null : miss.at - miss.mainGapMs
    const settled = this.rt.cache.state.keepWarm.log.find(x => x.at === r.at)
    return {
      mainAt,
      mainExpiry: mainAt === null || ttl === null ? null : mainAt + TTL_MS[ttl],
      refreshAt: r.at,
      answeredAt: r.answeredAt,
      read: r.read,
      written: r.written,
      reusable: r.reusable,
      coverage: r.coverage,
      isInTime: r.isInTime,
      oldExpiry: r.oldExpiry,
      newExpiry: r.newExpiry,
      count: r.count,
      nativeExpiry: r.nativeExpiry,
      outcome: settled === undefined || settled.status === 'awaiting' ? null : settled.status,
      apiReason,
    }
  }

  /** The moments Keep warm's facts name, for an incident's timeline: the conversation's request before, the refresh. */
  private static keepWarmMoments(k: Incidents.KeepWarmFacts | null): { at: number; text: string }[] {
    if (k === null) return []
    const read = k.coverage === 'full' ? `read all ${fmt.tokens(k.reusable)}` : k.coverage === 'partial' ? `read ${fmt.tokens(k.read)} of ${fmt.tokens(k.reusable)}` : 'found the cache gone'
    return [
      ...(k.mainAt === null ? [] : [{ at: k.mainAt, text: 'The conversation’s request before it' }]),
      { at: k.refreshAt, text: `Keep warm refreshed the cache (${read}${k.count > 1 ? `, the last of ${k.count}` : ''})` },
    ]
  }

  private incidentOfMiss(miss: CacheMiss, facts: { model: string | null; effort: string | null; ttl: '5m' | '1h' | null; written: number }, evidence: (Rebuild.RebuildVerdict & { diagnosis?: Rebuild.ApiDiagnosis | null }) | null, where: Incidents.IncidentWhere): Promise<void> {
    const rt = this.rt
    const diagnosis = evidence?.diagnosis ?? null
    const judged: Rebuild.RebuildVerdict =
      evidence === null
        ? Rebuild.judgeRebuild({ at: miss.at, gapMs: miss.gapMs, ttlMs: null, own: { cause: miss.cause, certainty: miss.certainty, detail: miss.detail }, native: null, read: miss.read, prefix: miss.prefix, pair: null, toolsLoaded: null, pairMissing: 'the evidence could not be read', signInAt: null, isRefresh: false, mainGapMs: miss.mainGapMs ?? null })
        : { level: evidence.level, headline: evidence.headline, causes: evidence.causes, ruledOut: evidence.ruledOut, unknown: evidence.unknown, advice: evidence.advice, sources: evidence.sources }
    const status = Incidents.rebuildStatus({ cause: miss.cause, verdict: judged, rebuilt: miss.recached, by: miss.by })
    const rate = facts.model === null ? null : rt.cache.writeRate(facts.model, facts.ttl)
    const keepWarm = this.keepWarmFacts(miss, facts.ttl, diagnosis?.type ?? null)
    const moments = Historian.keepWarmMoments(keepWarm)
    const incident: Incidents.Incident = {
      id: Incidents.incidentId('cache', where.sessionId, miss.at),
      kind: 'cache',
      at: miss.at,
      severity: status === 'noted' ? 'info' : miss.recached >= 300_000 ? 'critical' : 'warn',
      title: `${fmt.tokens(miss.recached)}-token cache rebuild`,
      status,
      ackAt: null,
      where,
      verdict: judged,
      timeline: [...moments, ...Incidents.trailAround(this.trail, miss.at, { max: 12 - moments.length })].sort((a, b) => a.at - b.at),
      cache: {
        model: facts.model,
        effort: facts.effort,
        ttl: facts.ttl,
        gapMs: miss.gapMs,
        prefix: miss.prefix,
        read: miss.read,
        written: facts.written,
        rebuilt: miss.recached,
        usd: rate === null ? null : (miss.recached * rate.usdPerMTok) / 1_000_000,
        cause: miss.cause,
        mainGapMs: miss.mainGapMs ?? null,
        keepWarm,
      },
      detail: null,
    }
    rt.trace(`incident: ${incident.title} (${status})\n${Rebuild.verdictLines(judged).join('\n')}`)
    if (rt.settings.ui.toasts && miss.severity === 'warn') rt.host?.toast(`${incident.title}. ${clean(judged.headline, 150)}`, 8000)
    return this.put(incident)
  }

  // -------------------------------------------------------------------------
  // Incidents

  where(): Incidents.IncidentWhere {
    const rt = this.rt
    const session = rt.run === null ? undefined : Chain.currentSession(rt.run)
    return { project: this.key(), projectLabel: History.projectLabel(rt.root), runId: rt.run?.id ?? null, run: rt.run?.number ?? null, session: session?.index ?? 1, sessionId: rt.sessionId }
  }

  /** Something other than a rebuild worth remembering: a handoff that failed, a loop prevented, a window that changed. */
  report(kind: Incidents.IncidentKind, title: string, detail: string | null, options: { severity?: Incidents.Incident['severity']; status?: Incidents.IncidentStatus; cache?: Incidents.CacheFacts | null } = {}): void {
    const at = this.rt.clock()
    const where = this.where()
    const moments = Historian.keepWarmMoments(options.cache?.keepWarm ?? null)
    const timeline = [...moments, ...Incidents.trailAround(this.trail, at, { max: 12 - moments.length })].sort((a, b) => a.at - b.at)
    void this.put({ id: Incidents.incidentId(kind, where.sessionId, at), kind, at, severity: options.severity ?? 'warn', title: clean(title, 160), status: options.status ?? 'open', ackAt: null, where, verdict: null, timeline, cache: options.cache ?? null, detail: detail === null ? null : clean(detail, 400) })
  }

  /** What an incident of this run was about went on after all: it stays in the list and asks for nothing more. */
  settle(kind: Incidents.IncidentKind, how: string): void {
    const runId = this.rt.run?.id ?? null
    if (!this.incidents.some(i => i.kind === kind && i.status === 'open' && i.where.runId === runId)) return
    void this.change(list => list.map(i => (i.kind === kind && i.status === 'open' && i.where.runId === runId ? { ...i, status: 'noted' as const, detail: clean([i.detail, how].filter(Boolean).join(' · '), 400) } : i)))
  }

  acknowledge(id: string | 'all'): void {
    const at = this.rt.clock()
    void this.change(list => Incidents.acknowledge(list, id, at))
  }

  /** The open incidents of this project: what the status bar counts. */
  openHere(): Incidents.Incident[] {
    const key = this.key()
    return Incidents.openOf(this.incidents).filter(i => i.where.project === key)
  }

  private put(incident: Incidents.Incident): Promise<void> {
    // Security writes its own line, with what was done about it.
    if (incident.status === 'open' && incident.kind !== 'security') this.rt.journal.add({ type: incident.kind === 'cache' || incident.kind === 'keep-warm' ? 'cache' : 'handoff', outcome: 'warn', title: incident.title, detail: incident.verdict?.headline ?? incident.detail })
    return this.change(list => Incidents.upsert(list, incident))
  }

  /** Changes the list here at once, and in the store over whatever other sessions put there. */
  private async change(change: (list: readonly Incidents.Incident[]) => Incidents.Incident[]): Promise<void> {
    const host = this.rt.host
    this.incidents = change(this.incidents)
    this.changed()
    if (host === null) return
    try {
      const keep = this.rt.settings.analytics.keepDays
      const stored = await updateStore(host, STORE_ENTRIES.incidents, raw => Incidents.trimIncidents(change(Incidents.incidentsOf(raw)), this.rt.clock(), keep))
      this.incidents = Incidents.incidentsOf(stored)
      this.changed()
    } catch (error) {
      this.rt.trace(`incident: not stored (${error instanceof Error ? clean(error.message, 120) : String(error)}); kept in this session`)
    }
  }

  private changed(): void {
    this.rt.publisher.mark('hud', 'pane', 'history')
  }

  // -------------------------------------------------------------------------
  // Writing

  private later(): void {
    const host = this.rt.host
    if (host === null || this.timer !== null) return
    this.timer = host.after(LIMITS.historyFlushMs, () => {
      this.timer = null
      void this.flush()
    })
  }

  /** Writes what waits. One write at a time; a write that fails keeps its batch, and a batch written twice counts once. */
  flush(): Promise<void> {
    this.timer?.cancel()
    this.timer = null
    if (this.hooks.calls > 0 && (this.pending !== null || this.isUsed)) {
      const { calls, ms } = this.hooks
      this.hooks = { calls: 0, ms: 0 }
      this.add({ hookCalls: calls, hookMs: ms })
      ;(this.timer as Timer | null)?.cancel()
      this.timer = null
    }
    const batch = this.pending
    const loads = this.pendingLoads
    this.pending = null
    this.pendingLoads = {}
    if ((batch === null || !History.hasNews(batch)) && Object.keys(loads).length === 0) return this.writing
    this.writing = this.writing.then(() => this.write(batch, loads))
    return this.writing
  }

  private async write(batch: History.Delta | null, loads: History.ToolLoads): Promise<void> {
    const host = this.rt.host
    if (host === null) return
    if (batch !== null && History.hasNews(batch)) {
      const keepDays = this.rt.settings.analytics.keepDays
      try {
        const stored = await updateStore(host, `${STORE_ENTRIES.historyPrefix}${batch.key}`, raw => {
          const was = History.unpackProject(raw)
          // A record of a version this one does not know is left alone.
          if (was === null && raw !== undefined && raw !== null) return undefined
          return History.packProject(History.trim(History.applyDelta(was, batch), { now: this.rt.clock(), keepDays }))
        })
        if (batch.key === this.key()) this.record = History.unpackProject(stored)
      } catch (error) {
        this.rt.trace(`history: a batch was not stored (${error instanceof Error ? clean(error.message, 120) : String(error)}); it goes with the next`)
        this.pending = this.pending === null ? batch : History.mergeDelta(batch, this.pending)
      }
    }
    if (Object.keys(loads).length > 0) {
      await updateStore(host, STORE_ENTRIES.toolLoads, raw => History.addToolLoads(History.toolLoadsOf(raw), loads))
        .then(stored => void (this.loads = History.toolLoadsOf(stored)))
        .catch(() => void (this.pendingLoads = History.addToolLoads(this.pendingLoads, loads)))
    }
    this.rt.publisher.mark('history')
    if (!this.isTidied) {
      this.isTidied = true
      await this.tidy().catch(() => undefined)
    }
  }

  stop(): void {
    this.timer?.cancel()
    this.timer = null
  }

  /** Keeps everything recorded within its budget: the projects not touched for longest give up detail first, never their totals. */
  private async tidy(): Promise<void> {
    const host = this.rt.host
    if (host === null) return
    const own = `${STORE_ENTRIES.historyPrefix}${this.key()}`
    const held: { key: string; size: number; updatedAt: number }[] = []
    for (const key of (await host.storeKeys()).filter(k => k.startsWith(STORE_ENTRIES.historyPrefix))) {
      const raw = await host.storeGet(key)
      held.push({ key, size: JSON.stringify(raw ?? null).length, updatedAt: History.unpackProject(raw)?.updatedAt ?? 0 })
    }
    let total = held.reduce((n, h) => n + h.size, 0)
    for (const { key, size } of held.filter(h => h.key !== own).sort((a, b) => a.updatedAt - b.updatedAt)) {
      if (total <= LIMITS.historyBudget) return
      const stored = await updateStore(host, key, raw => {
        const p = History.unpackProject(raw)
        return p === null ? undefined : History.packProject(History.trim(p, { now: p.updatedAt, keepDays: 30, contexts: 10 }))
      })
      const after = JSON.stringify(stored ?? null).length
      this.rt.trace(`history: ${key} trimmed to its last month (${size} → ${after} characters): the store's budget`)
      total -= size - after
    }
  }

  // -------------------------------------------------------------------------
  // Reading, exporting, deleting

  /** This project's record with what waits to be written added. */
  project(): History.ProjectHistory | null {
    return this.pending === null ? this.record : History.applyDelta(this.record, this.pending)
  }

  /** The context under way as its entry stands now; null before its first request. */
  current(): History.ContextEntry | null {
    const id = this.context?.id
    return id === undefined ? null : (this.project()?.contexts.find(c => c.id === id) ?? null)
  }

  /** Every project's record, for All time: read again when the last look is older than a minute. */
  async loadAll(isNow = false): Promise<void> {
    const host = this.rt.host
    if (host === null || (!isNow && this.rt.clock() - this.allAt < ALL_FRESH_MS && this.allAt > 0)) return
    this.allAt = this.rt.clock()
    const keys = (await host.storeKeys().catch(() => [])).filter(k => k.startsWith(STORE_ENTRIES.historyPrefix))
    const read = await Promise.all(keys.map(k => host.storeGet(k).catch(() => undefined)))
    this.all = read.map(History.unpackProject).filter((p): p is History.ProjectHistory => p !== null)
    this.incidents = Incidents.incidentsOf(await host.storeGet(STORE_ENTRIES.incidents).catch(() => this.incidents))
    this.changed()
  }

  /** All projects, this one as it stands now. */
  projects(): History.ProjectHistory[] {
    const here = this.project()
    return here === null ? this.all : [here, ...this.all.filter(p => p.key !== here.key)]
  }

  /** Everything recorded (or this project's part) as one JSON text: counts and evidence, as stored. */
  async exportText(scope: 'project' | 'all'): Promise<string> {
    await this.flush()
    if (scope === 'all') await this.loadAll(true)
    const key = this.key()
    const projects = scope === 'all' ? this.projects() : this.projects().filter(p => p.key === key)
    return JSON.stringify({ exportedBy: `Project Sentinel ${VERSION}`, exportedAt: new Date(this.rt.clock()).toISOString(), projects: projects.map(History.packProject), incidents: this.incidents.filter(i => scope === 'all' || i.where.project === key) }, null, 1)
  }

  /** Saves the export as a file in Claude Code's configuration folder. Resolves to where, or why not. */
  async exportFile(scope: 'project' | 'all'): Promise<{ path: string } | { error: string }> {
    const host = this.rt.host
    if (host === null) return { error: 'not connected to Claude Code' }
    const env = await host.configEnv().catch(() => null)
    const dir = (env === null ? null : configDirFromEnv(env)) ?? configDirOf(this.transcript ?? undefined)
    if (dir === null) return { error: 'Claude Code’s configuration folder is not known here' }
    const sep = dir.includes('\\') ? '\\' : '/'
    const label = scope === 'all' ? 'all' : History.projectLabel(this.rt.root).replace(/[^\w.-]+/g, '-')
    const path = [dir, 'project-sentinel', `history-${label}-${History.dayOf(this.rt.clock())}.json`].join(sep)
    try {
      await host.writeText(path, await this.exportText(scope))
      return { path }
    } catch (error) {
      return { error: error instanceof Error ? clean(error.message, 160) : String(error) }
    }
  }

  /** Forgets what is recorded of this project, or of every project, incidents included. Counting goes on from nothing. */
  async forget(scope: 'project' | 'all'): Promise<void> {
    const host = this.rt.host
    if (host === null) return
    await this.writing
    const key = this.key()
    this.pending = null
    const keys = scope === 'all' ? (await host.storeKeys()).filter(k => k.startsWith(STORE_ENTRIES.historyPrefix)) : [`${STORE_ENTRIES.historyPrefix}${key}`]
    for (const k of keys) await host.storeDelete(k)
    if (scope === 'all') {
      this.loads = {}
      this.pendingLoads = {}
      await host.storeDelete(STORE_ENTRIES.toolLoads)
    }
    this.record = null
    this.all = scope === 'all' ? [] : this.all.filter(p => p.key !== key)
    await this.change(list => (scope === 'all' ? [] : list.filter(i => i.where.project !== key)))
    this.rt.trace(`history: ${scope === 'all' ? 'everything recorded' : `what was recorded of ${this.key()}`} was deleted by the person`)
  }
}
