/**
 * Why the prompt cache was rebuilt, from evidence: what is confirmed, what is only suspected, what was ruled out,
 * and what nothing on this machine can show.
 *
 * Four sources, strongest first. None is a guess, and each says what it is:
 *   1. Claude Code's own comparison (`$.session.usage().promptCache.lastMissCauses`, 2.1.333 and later): what the
 *      client changed in the cached prefix. A named change confirms; `likely_server_side` is Claude Code's own guess,
 *      so it only suspects.
 *   2. Claude Code's record of each request (the transcript's `api-request` lines): hashes, the model, the beta
 *      flags, the effort, the cache markers, the message thread, and how many earlier messages were kept. It shows
 *      whether the prompt changed, from which message, and whether one request had to be sent twice.
 *   3. What Project Sentinel saw itself: a switch, a compaction, a lifetime passed, its own policy section.
 *   4. Timing beside it: a sign-in saved again, a setting changed, the moments before the request.
 *
 * The records hold no prompt text, and only fingerprints of them are kept here. They are Claude Code's own, not a
 * documented format: a line that does not read as one is skipped, and evidence that is missing is said to be.
 *
 * Pure: the Runtime reads (the transcript's tail, once, at a rebuild worth explaining), this decides.
 */

import { fingerprint } from '../core/hash'

// ---------------------------------------------------------------------------
// Claude Code's own reading of its prompt cache

export type NativeCache = {
  isWarm: boolean
  expiresAt: number | null
  ttl: '5m' | '1h' | null
  /** The likely causes of the latest miss, in Claude Code's words; empty when it named none. */
  causes: string[]
  /** What the next request caches again if the cache is cold. */
  recacheTokens: number | null
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** `promptCache` of a usage reading; null on a Claude Code that reports none (before 2.1.333), or before the first answer. */
export function nativeCacheOf(usage: unknown): NativeCache | null {
  const p = isRecord(usage) ? usage.promptCache : undefined
  if (!isRecord(p) || typeof p.isWarm !== 'boolean') return null
  return {
    isWarm: p.isWarm,
    expiresAt: num(p.expiresAt),
    ttl: p.ttl === '5m' || p.ttl === '1h' ? p.ttl : null,
    causes: Array.isArray(p.lastMissCauses) ? p.lastMissCauses.filter((c): c is string => typeof c === 'string' && c.length <= 60).slice(0, 8) : [],
    recacheTokens: num(p.recacheTokens),
  }
}

/** Claude Code's cause names, in words. A name not here is shown as it is: the set grows with Claude Code. */
const NATIVE_WORDS: Record<string, string> = {
  system_prompt_changed: 'the system prompt changed',
  tools_changed: 'the tool definitions changed',
  model_changed: 'the model changed',
  fast_mode_changed: 'fast mode was turned on or off',
  cache_scope_or_ttl_changed: 'the cache lifetime or scope changed',
  betas_changed: 'Claude Code’s beta flags changed',
  effort_changed: 'the effort changed',
  thinking_mode_changed: 'the thinking mode changed',
  thinking_display_changed: 'how thinking is shown changed',
  auto_mode_changed: 'auto mode was turned on or off',
  overage_changed: 'usage moved to or from credits past the plan’s limit',
  extra_body_changed: 'extra request settings changed',
  defer_loading_changed: 'deferred tool loading changed',
  messages_rewritten: 'earlier messages were rewritten',
  ttl_expired_5m: 'the 5-minute cache had expired',
  ttl_expired_1h: 'the 1-hour cache had expired',
}

export const nativeWords = (cause: string): string => NATIVE_WORDS[cause] ?? cause.replace(/_/g, ' ')

// ---------------------------------------------------------------------------
// Claude Code's record of each request

/** One request as Claude Code recorded it, reduced to what decides a cache read. Fingerprints, never text. */
export type RequestFact = {
  id: string
  at: number
  version: string | null
  /** A subagent's request: never the main conversation's. */
  isAgent: boolean
  model: string | null
  effort: string | null
  thinking: string | null
  /** The beta flags by name (feature names, not content), sorted. */
  betas: string[]
  contextManagement: string | null
  /** The system prompt and the tool definitions, as one fingerprint. */
  shape: string | null
  /** The whole request, as one fingerprint. */
  digest: string | null
  account: string | null
  /** Each cache marker's lifetime and scope, in order ("1h/global, 1h, 1h"). */
  markers: string | null
  thread: 'create' | 'continue' | null
  base: string | null
  /** How many of the request before it's messages it kept as they were, and how many it added. */
  kept: number | null
  added: number
}

const short = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v : v === undefined || v === null ? null : JSON.stringify(v)
  return s === null || s === '' ? null : fingerprint(s)
}

/** One transcript line as a request, or null when it is none. */
export function requestFactOf(line: string): RequestFact | null {
  if (!line.startsWith('{"type":"api-request"')) return null
  let raw: unknown
  try {
    raw = JSON.parse(line)
  } catch {
    return null
  }
  if (!isRecord(raw) || raw.type !== 'api-request') return null
  const at = typeof raw.timestamp === 'string' ? Date.parse(raw.timestamp) : NaN
  const id = str(raw.id)
  if (id === null || !Number.isFinite(at)) return null
  const p = isRecord(raw.params) ? raw.params : {}
  const output = isRecord(p.output_config) ? p.output_config : {}
  const markers = Array.isArray(raw.cacheControl)
    ? raw.cacheControl
        .filter(isRecord)
        .map(c => (isRecord(c.value) ? c.value : {}))
        .map(v => `${str(v.ttl) ?? '5m'}${str(v.scope) === null ? '' : `/${str(v.scope)}`}`)
    : []
  const thread = isRecord(raw.thread) ? raw.thread.type : undefined
  return {
    id,
    at,
    version: str(raw.version),
    isAgent: raw.agentId !== undefined,
    model: str(p.model),
    effort: str(output.effort),
    thinking: short(p.thinking),
    betas: Array.isArray(p.betas) ? p.betas.filter((b): b is string => typeof b === 'string' && b.length <= 80).sort() : [],
    contextManagement: short(p.context_management),
    shape: short(raw.shapeHash),
    digest: short(raw.requestDigest),
    account: short(raw.account),
    markers: markers.length === 0 ? null : markers.join(', '),
    thread: thread === 'create' || thread === 'continue' ? thread : null,
    base: str(raw.base),
    kept: num(raw.keep),
    added: Array.isArray(raw.tail) ? raw.tail.length : 0,
  }
}

/** The main conversation's requests in a piece of the transcript, oldest first. A line cut at the piece's start is skipped. */
export function requestFacts(text: string): RequestFact[] {
  const out: RequestFact[] = []
  for (const line of text.split('\n')) {
    const fact = requestFactOf(line.trimEnd())
    if (fact !== null && !fact.isAgent) out.push(fact)
  }
  return out
}

// ---------------------------------------------------------------------------
// The API's own diagnosis

/**
 * Why the API itself says the prompt cache could not reuse the previous request's prefix: the `diagnostics.cache_miss_reason`
 * of a response, which Claude Code keeps on the answer's transcript line (seen from 2.1.330). Its kind and the tokens it
 * names, nothing else. `previous_message_not_found`: the API holds no record of the request it would compare with, which
 * (Anthropic's words) does not mean this request changed; `unavailable`: it cannot say.
 */
export type ApiDiagnosis = { requestId: string; type: string; missed: number | null }

const API_CHANGES = new Set(['model_changed', 'system_changed', 'tools_changed', 'messages_changed'])

/** The API's diagnosis on one transcript line, or null where the line carries none. Never reads the message itself. */
export function diagnosisOf(line: string): ApiDiagnosis | null {
  if (!line.includes('"cache_miss_reason"') || !line.includes('"type":"assistant"')) return null
  let raw: unknown
  try {
    raw = JSON.parse(line)
  } catch {
    return null
  }
  if (!isRecord(raw) || raw.type !== 'assistant' || raw.isSidechain === true) return null
  const message = isRecord(raw.message) ? raw.message : {}
  const d = isRecord(message.diagnostics) ? message.diagnostics : {}
  const reason = isRecord(d.cache_miss_reason) ? d.cache_miss_reason : null
  const type = reason === null ? null : str(reason.type)
  const requestId = str(raw.requestRef)
  if (type === null || requestId === null || type.length > 60) return null
  return { requestId, type, missed: reason === null ? null : num(reason.cache_missed_input_tokens) }
}

/** The API's diagnosis of the request recorded as `requestId`, from a piece of the transcript; null where it gave none. */
export function diagnosisFor(text: string, requestId: string): ApiDiagnosis | null {
  for (const line of text.split('\n')) {
    const d = diagnosisOf(line.trimEnd())
    if (d !== null && d.requestId === requestId) return d
  }
  return null
}

/** The API's change kinds, in words. */
const API_WORDS: Record<string, string> = {
  model_changed: 'The model differed from the request before',
  system_changed: 'The system prompt differed from the request before',
  tools_changed: 'The tool definitions differed from the request before',
  messages_changed: 'An earlier message differed from the request before',
}

const API_ADVICE: Record<string, string> = { model_changed: 'model', system_changed: 'shape', tools_changed: 'tools' }

/** The rebuilt request among the records: each time it was sent (more than once when a send was not answered), and the request before it. */
export type RequestPair = { before: RequestFact; sends: RequestFact[] }

/** Clocks and the order of writes differ by a little between a hook and the record. */
const SLACK_MS = 3_000

/**
 * The sends of the request that went out at `sentAt` and was answered at `answeredAt`, with the one before them.
 * Null when the records do not reach back far enough (more of the transcript is needed) or hold no such request.
 */
export function pairFor(facts: readonly RequestFact[], input: { sentAt: number; answeredAt: number }): RequestPair | null {
  const until = facts.filter(f => f.at <= input.answeredAt + SLACK_MS)
  const last = until.at(-1)
  if (last === undefined || last.at < input.sentAt - SLACK_MS) return null
  let first = until.length - 1
  // Every send of one request carries the same content; a request of its own before it differs.
  while (first > 0 && until[first - 1]!.at >= input.sentAt - SLACK_MS && (last.digest === null || until[first - 1]!.digest === last.digest)) first -= 1
  const before = until[first - 1]
  return before === undefined ? null : { before, sends: until.slice(first) }
}

export type RequestChangeFact = { id: string; text: string }

/** What differs between the request before and the rebuilt one, in the parts a cache read depends on. */
export function compareRequests(pair: RequestPair): {
  changes: RequestChangeFact[]
  /** From which earlier message the conversation differs, and how many there were; null when it was kept whole (or cannot be told). */
  rewrittenFrom: { message: number; of: number } | null
  /** The earlier conversation was kept as it was. Null when the records do not say. */
  isHistoryKept: boolean | null
  /** It went out more than once, with the same content each time. */
  resend: { times: number; afterMs: number; isNewThread: boolean } | null
} {
  const { before, sends } = pair
  const first = sends[0]!
  const last = sends.at(-1)!
  const changes: RequestChangeFact[] = []
  const word = (v: string | null) => v ?? 'none'
  if (before.model !== last.model) changes.push({ id: 'model', text: `model ${word(before.model)} → ${word(last.model)}` })
  if (before.effort !== last.effort) changes.push({ id: 'effort', text: `effort ${word(before.effort)} → ${word(last.effort)}` })
  if (before.thinking !== last.thinking) changes.push({ id: 'thinking', text: 'the thinking settings' })
  if (before.contextManagement !== last.contextManagement) changes.push({ id: 'context-management', text: 'Claude Code’s context editing settings' })
  const added = last.betas.filter(b => !before.betas.includes(b))
  const removed = before.betas.filter(b => !last.betas.includes(b))
  if (added.length + removed.length > 0) changes.push({ id: 'betas', text: `beta flags (${[...added.map(b => `+${b}`), ...removed.map(b => `−${b}`)].slice(0, 4).join(', ')})` })
  if (before.shape !== last.shape) changes.push({ id: 'shape', text: 'the system prompt or the tool definitions' })
  if (before.markers !== last.markers) changes.push({ id: 'markers', text: `the cache markers (${word(before.markers)} → ${word(last.markers)})` })
  if (before.account !== last.account) changes.push({ id: 'account', text: 'the signed-in account' })
  if (before.version !== last.version) changes.push({ id: 'version', text: `Claude Code ${word(before.version)} → ${word(last.version)}` })

  // `kept` counts against the request named as its base: the history is whole when all of that one's messages were kept.
  const total = (f: RequestFact): number | null => (f.kept === null ? null : f.kept + f.added)
  const baseTotal = first.base === before.id ? total(before) : null
  const isHistoryKept = baseTotal === null || first.kept === null ? null : first.kept >= baseTotal
  const rewrittenFrom = isHistoryKept === false ? { message: (first.kept ?? 0) + 1, of: baseTotal ?? 0 } : null
  const isSame = sends.length > 1 && first.digest !== null && sends.every(s => s.digest === first.digest)
  return {
    changes,
    rewrittenFrom,
    isHistoryKept,
    resend: isSame ? { times: sends.length, afterMs: last.at - first.at, isNewThread: first.thread !== null && last.thread === 'create' && first.thread !== 'create' } : null,
  }
}

// ---------------------------------------------------------------------------
// The verdict

/** Confirmed: a source shows the change. Suspected: something happened that can do it. Unobservable: the prompt did not change, and nothing here can say more. */
export type RebuildLevel = 'confirmed' | 'suspected' | 'unobservable'

export type RebuildCause = {
  id: string
  level: 'confirmed' | 'suspected'
  text: string
  /** Who says so. */
  source: 'Claude Code' | 'the request record' | 'Project Sentinel' | 'timing' | 'the API'
}

export type RebuildVerdict = {
  level: RebuildLevel
  /** One line for a card or a toast. */
  headline: string
  causes: RebuildCause[]
  /** What the evidence shows did not change. */
  ruledOut: string[]
  /** What cannot be known from here, when that matters. */
  unknown: string[]
  /** What to do about it, when there is something. */
  advice: string | null
  /** Where the evidence came from, for a reader who wants to weigh it. */
  sources: string[]
}

export type RebuildInput = {
  at: number
  gapMs: number
  ttlMs: number | null
  /** The rebuild came with nothing Project Sentinel had seen change (its own cause: `unexplained`, `refresh`). */
  own: { cause: string; certainty: 'proven' | 'likely' | 'unknown'; detail: string }
  native: NativeCache | null
  /** What the request read from the cache, of the prompt the one before it sent: where the two stopped matching. */
  read: number
  prefix: number
  pair: RequestPair | null
  /** Tools loaded through ToolSearch since the request before, and how often loading them rebuilt the cache here before. */
  toolsLoaded: { names: readonly string[]; before: { loads: number; rebuilt: number } | null } | null
  /** Why there is no pair, in words ("no transcript on this machine"); null when there is one. */
  pairMissing: string | null
  /** When Claude Code's saved sign-in last changed (its file's time, never its content); null when it cannot be told. */
  signInAt: number | null
  isRefresh: boolean
  /**
   * Time since the conversation's own request before this one. `gapMs` counts from the last use of the cache, which a Keep
   * warm refresh moves; Claude Code's miss causes count from here. Absent or null: the same as `gapMs`.
   */
  mainGapMs?: number | null
  /** The last Keep warm refresh between the two requests: when it went, what it read, the expiries before and after. */
  refresh?: {
    at: number
    read: number
    reusable: number
    coverage: 'full' | 'partial' | 'none'
    isInTime: boolean
    oldExpiry: number | null
    newExpiry: number | null
    nativeExpiry: number | null
  } | null
  /** The API's own diagnosis of the request (`diagnostics.cache_miss_reason`); null where it gave none. */
  diagnosis?: Pick<ApiDiagnosis, 'type' | 'missed'> | null
}

/** A sign-in saved this long before a request may still be the one that request first met. */
const SIGN_IN_WINDOW_MS = 10 * 60_000
/** A rebuild this close to the end of the lifetime may be the expiry itself, a few seconds of clock apart. */
const NEAR_EXPIRY_MS = 3 * 60_000

const tokensWords = (n: number): string => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))

const secondsWords = (ms: number): string => (ms < 1000 ? `${Math.round(ms)} ms` : ms < 90_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`)

const ADVICE: Record<string, string> = {
  'sign-in': 'Do not run /login while another session with a large context is working: let it finish or hand off first.',
  model: 'Switch models at the start of a fresh context.',
  effort: 'Change the effort at the start of a fresh context: this model keeps one cache per level.',
  tools: 'Connect MCP servers and plugins before the work starts.',
  shape: 'Connect MCP servers and plugins, and change settings that reach the system prompt, before the work starts.',
  'tool-load': 'Load the tools a run needs at its start, before its context grows, or after a handoff: a tool loaded later can write the whole cache again.',
  fast: 'Turn fast mode on or off at the start of a fresh context.',
  expired: 'Keep warm holds the cache while you are away; or hand off before a long break.',
  overage: 'Past the plan’s limit Claude Code uses the 5-minute cache: set promptCacheTtl to 1h to keep the hour.',
  version: 'Claude Code applied an update: the first request after one builds the cache anew.',
  refresh: 'Keep warm paused itself in this chat: turn it on again to retry. Context → Cache has each refresh and the request that tested it.',
}

/** A time of day as the panel says it, 04:05. */
const clockWords = (ms: number): string => {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Claude Code's cause names against the advice they call for. */
const NATIVE_ADVICE: Record<string, string> = { model_changed: 'model', effort_changed: 'effort', tools_changed: 'tools', system_prompt_changed: 'shape', fast_mode_changed: 'fast', overage_changed: 'overage', ttl_expired_5m: 'expired', ttl_expired_1h: 'expired' }

/**
 * The recorded changes that decide a cache read by themselves: each model, lifetime and organization has a cache of
 * its own. The rest may or may not be part of what this model's cache keys on, so they only suspect (a system prompt
 * or tools changed confirms when nothing at all was read: see judgeRebuild).
 */
const CONFIRMS = new Set(['model', 'markers', 'account'])

/** At most this share of the prompt read: not even its start matched. */
const NOTHING_READ = 0.01

/** Weighs the evidence. Never blames what no source shows, and never calls a guess confirmed. */
export function judgeRebuild(input: RebuildInput): RebuildVerdict {
  const causes: RebuildCause[] = []
  const ruledOut: string[] = []
  const unknown: string[] = []
  const sources: string[] = []
  let advice: string | null = null
  const add = (cause: RebuildCause, tip?: string) => {
    if (causes.some(c => c.id === cause.id)) return
    causes.push(cause)
    if (advice === null && tip !== undefined) advice = ADVICE[tip] ?? null
  }

  // Project Sentinel's own proof (a switch Claude Code reported, a compaction, a lifetime known to have passed).
  const isOwnExplained = input.own.cause !== 'unexplained' && input.own.cause !== 'refresh'
  if (isOwnExplained) {
    sources.push('what Project Sentinel saw before the request')
    add({ id: input.own.cause, level: input.own.certainty === 'proven' ? 'confirmed' : 'suspected', text: input.own.detail, source: 'Project Sentinel' }, input.own.cause)
  }

  const cmp = input.pair === null ? null : compareRequests(input.pair)
  const readShare = input.prefix > 0 ? input.read / input.prefix : 0
  const isNothingRead = readShare <= NOTHING_READ
  // Tools Claude loaded through ToolSearch before this request was sent: their definitions went with it. Where Claude Code or the
  // API says the tool definitions differed, that load is what changed them, and the advice is about loading, not connecting.
  const loaded = input.toolsLoaded === null ? null : loadWords(input.toolsLoaded.names)

  // Two clocks, never mixed. Since the conversation's own request before this one: Claude Code's causes count from there.
  // Since the cache was last used, a Keep warm refresh included: the cache's lifetime runs from there, if the refresh renewed it.
  const ttl = input.ttlMs
  const mainGap = input.mainGapMs ?? input.gapMs
  const refresh = input.refresh ?? null
  const isMainPast = ttl !== null && mainGap > ttl
  const isTouchPast = ttl !== null && input.gapMs > ttl
  // A refresh read the cache before it lapsed, and this request came before the expiry that read set: by the refresh's clock
  // the cache had time left, whatever the conversation's own clock says.
  const isRefreshHeld = refresh !== null && refresh.isInTime && refresh.coverage !== 'none' && refresh.newExpiry !== null && input.at < refresh.newExpiry

  // Claude Code's own comparison.
  if (input.native !== null) {
    sources.push('Claude Code’s own cache reading')
    for (const cause of input.native.causes) {
      if (cause === 'unknown' || cause === 'likely_server_side') continue
      const isExpiry = cause.startsWith('ttl_expired')
      if (isExpiry && isRefreshHeld && isMainPast) {
        // Claude Code counts the lifetime from the conversation's own request: it leaves the refresh out. Not wrong by its
        // clock, not the whole story either: said with its clock, and weighed against the refresh below.
        add({ id: `native:${cause}`, level: 'suspected', text: `${capital(nativeWords(cause))}, counting from the conversation’s own request before it, ${secondsWords(mainGap)} earlier`, source: 'Claude Code' })
        continue
      }
      // An expiry is Claude Code's inference from the time passed: confirmed only when the time really has passed, by the
      // clock that held the cache (the refresh's, where one read it in time; else the conversation's).
      const isPast = refresh !== null && refresh.isInTime ? isTouchPast : isMainPast
      const isLoad = cause === 'tools_changed' && loaded !== null
      add({ id: `native:${cause}`, level: isExpiry && !isPast ? 'suspected' : 'confirmed', text: `${capital(nativeWords(cause))}${isLoad ? `: ${loaded} just before it` : ''}`, source: 'Claude Code' }, isLoad ? 'tool-load' : NATIVE_ADVICE[cause])
    }
  }

  // The API's own diagnosis. A change it names confirms, unless Claude Code's record of the two requests says the same part
  // was sent as before: then both are said, and neither is taken over the other.
  const diagnosis = input.diagnosis ?? null
  if (diagnosis !== null) {
    sources.push('the API’s own diagnosis')
    if (API_CHANGES.has(diagnosis.type)) {
      const isContradicted =
        cmp !== null &&
        ((diagnosis.type === 'messages_changed' && cmp.isHistoryKept === true && cmp.rewrittenFrom === null) ||
          (diagnosis.type === 'model_changed' && !cmp.changes.some(c => c.id === 'model')) ||
          ((diagnosis.type === 'system_changed' || diagnosis.type === 'tools_changed') && !cmp.changes.some(c => c.id === 'shape')))
      const missed = diagnosis.missed === null ? '' : ` (about ${tokensWords(diagnosis.missed)} tokens would have been read)`
      const isLoad = diagnosis.type === 'tools_changed' && loaded !== null
      add(
        { id: `api:${diagnosis.type}`, level: isContradicted ? 'suspected' : 'confirmed', text: `${API_WORDS[diagnosis.type]}${missed}${isLoad ? `: ${loaded} just before it` : ''}`, source: 'the API' },
        isLoad ? 'tool-load' : API_ADVICE[diagnosis.type],
      )
      if (isContradicted) unknown.push('The API says this part of the request differed from the one before; Claude Code’s record of the two says it was sent as before')
    } else if (diagnosis.type === 'previous_message_not_found') {
      unknown.push('The API’s own diagnosis: it no longer held a record of the conversation’s request before this one, which, Anthropic says, does not mean this request changed')
    }
  }

  // Claude Code's record of the request.
  if (cmp !== null) {
    sources.push('Claude Code’s record of the two requests')
    for (const c of cmp.changes) {
      // Tools loaded through ToolSearch change the tool definitions too: the load is named for what it is, above where Claude
      // Code or the API says the definitions differed, below where nothing confirms a cause.
      if (c.id === 'shape' && input.toolsLoaded !== null) continue
      const isConfirmed = CONFIRMS.has(c.id) || (c.id === 'shape' && isNothingRead)
      add({ id: c.id, level: isConfirmed ? 'confirmed' : 'suspected', text: `Changed with this request: ${c.text}`, source: 'the request record' }, c.id)
    }
    if (cmp.rewrittenFrom !== null) {
      const { message, of } = cmp.rewrittenFrom
      // A rewrite loses what comes after it, never what came before: one near the end cannot have lost it all.
      const isFitting = readShare >= (message - 1) / Math.max(1, of) - 0.25
      if (isFitting) add({ id: 'history', level: 'confirmed', text: `Earlier messages were rewritten, from message ${message} of ${of}`, source: 'the request record' })
      else ruledOut.push(`Messages were rewritten only from ${message} of ${of}: that cannot have lost what came before them`)
    }
    const same = [
      ['model', 'the model'],
      ['effort', 'the effort'],
      ['shape', 'the system prompt and tools'],
      ['betas', 'the beta flags'],
      ['markers', 'the cache lifetime and markers'],
    ].filter(([id]) => !cmp.changes.some(c => c.id === id))
    if (same.length > 0) ruledOut.push(`${capital(listWords(same.map(([, w]) => w!)))} stayed the same`)
    if (cmp.isHistoryKept === true) ruledOut.push('The earlier conversation was sent exactly as before')
  } else if (input.pairMissing !== null) {
    unknown.push(`Whether the request itself changed: ${input.pairMissing}`)
  }

  const isPromptSame = cmp !== null && cmp.changes.length === 0 && cmp.rewrittenFrom === null && cmp.isHistoryKept === true
  // Time left by both clocks: only then is an expiry ruled out, and the nearer deadline is the one that counts.
  if (ttl !== null && !isMainPast && !isTouchPast) {
    const left = ttl - Math.max(mainGap, input.gapMs)
    const before = refresh === null ? `the request before was ${secondsWords(mainGap)} earlier` : `the conversation’s request before was ${secondsWords(mainGap)} earlier`
    if (left > NEAR_EXPIRY_MS) ruledOut.push(`The cache had not expired: ${before}`)
    else if (causes.length === 0) add({ id: 'near-expiry', level: 'suspected', text: `The cache was within ${secondsWords(left)} of its expiry: it may have lapsed first`, source: 'timing' }, 'expired')
  }
  // The clocks disagree: past the lifetime by the conversation's own request, not by the refresh that read the cache since.
  if (isRefreshHeld && isMainPast && refresh !== null) {
    const read = refresh.coverage === 'full' ? `all ${tokensWords(refresh.reusable)} tokens` : `${tokensWords(refresh.read)} of ${tokensWords(refresh.reusable)} tokens`
    const native = refresh.nativeExpiry === null ? '' : `, and Claude Code’s own expiry then said ${clockWords(refresh.nativeExpiry)}`
    unknown.push(
      `Whether that refresh renewed the cache: the conversation’s request before was ${secondsWords(mainGap)} earlier, past the lifetime, but Keep warm read ${read} at ${clockWords(refresh.at)}, ${secondsWords(input.at - refresh.at)} before this request, which keeps a cache to ${clockWords(refresh.newExpiry!)}${native}`,
    )
  }

  // Tools Claude loaded just before, where nothing confirms a cause: what earlier loads of the same tools did here is said with it.
  if (input.toolsLoaded !== null && loaded !== null && !causes.some(c => c.level === 'confirmed')) {
    const { names, before } = input.toolsLoaded
    const record = before === null || before.loads === 0 ? '' : `; loading ${names.length === 1 ? 'it' : 'one of them'} rebuilt the cache ${before.rebuilt} of ${before.loads} times before on this machine`
    const isUsual = before !== null && before.loads >= 3 && before.rebuilt === 0
    if (isUsual) ruledOut.push(`${capital(loaded)} just before: ${before.loads} earlier loads kept the cache`)
    else add({ id: 'tool-load', level: 'suspected', text: `${capital(loaded)} just before this request${record}`, source: 'Project Sentinel' }, 'tool-load')
  }

  // A request sent twice, and what happened just before: only for a rebuild nothing above confirmed.
  const isConfirmed = causes.some(c => c.level === 'confirmed')
  if (!isConfirmed) {
    const sentAt = input.pair?.sends[0]?.at ?? input.at
    const signedIn = input.signInAt !== null && input.signInAt <= sentAt + SLACK_MS && sentAt - input.signInAt <= SIGN_IN_WINDOW_MS && input.signInAt > (input.pair?.before.at ?? input.at - input.gapMs) - SLACK_MS
    if (signedIn) {
      sources.push('the time Claude Code’s sign-in was last saved')
      add({ id: 'sign-in', level: 'suspected', text: `Claude Code’s saved sign-in changed ${secondsWords(Math.max(0, sentAt - input.signInAt!))} before this request: a /login or a token renewal while the session ran`, source: 'timing' }, 'sign-in')
    }
    if (cmp?.resend != null) {
      add({
        id: 'resend',
        level: 'suspected',
        text: `Claude Code had to send this request ${cmp.resend.times === 2 ? 'twice' : `${cmp.resend.times} times`}, ${secondsWords(cmp.resend.afterMs)} apart, with the same content${cmp.resend.isNewThread ? '; the last time as a new message thread' : ''}`,
        source: 'the request record',
      })
    }
    if (input.native?.causes.includes('likely_server_side') === true) {
      add({ id: 'server', level: 'suspected', text: 'Claude Code’s own guess: the server side, with nothing it changed', source: 'Claude Code' })
    }
    if (input.own.cause === 'refresh') {
      add({ id: 'refresh', level: 'suspected', text: input.own.detail, source: 'Project Sentinel' })
      // Keep warm was on and refreshing: the advice is about it, not "turn on Keep warm".
      advice = ADVICE.refresh ?? advice
    }
    if (!isNothingRead && readShare < 0.5) ruledOut.push(`The start of the prompt (${tokensWords(input.read)} tokens) was still read from the cache: what was lost came after it`)
    if (isPromptSame || causes.every(c => c.level === 'suspected')) {
      unknown.push('Why the API held no entry for this prompt: which server answered, and whether the entry was dropped early, are not reported')
    }
  }

  const confirmed = causes.filter(c => c.level === 'confirmed')
  const level: RebuildLevel = confirmed.length > 0 ? 'confirmed' : causes.length > 0 ? 'suspected' : 'unobservable'
  // Where a refresh held the cache by its own clock, what it shows leads: an expiry by the other clock is the weaker reading.
  const suspected = causes.filter(c => c.level === 'suspected')
  const rank = (c: RebuildCause): number => (isRefreshHeld && c.id === 'refresh' ? 0 : isRefreshHeld && c.id.startsWith('native:ttl_expired') ? 2 : 1)
  const ordered = [...confirmed, ...[...suspected].sort((a, b) => rank(a) - rank(b))]
  const lead = ordered[0]
  const same = isPromptSame ? 'The prompt did not change' : null
  const headline =
    lead !== undefined
      ? level === 'suspected' && same !== null
        ? `${same}. ${lead.text}`
        : lead.text
      : same !== null
        ? `${same}, and nothing on this machine explains it`
        : cmp !== null
          ? 'Nothing that changed explains losing this much'
          : 'No cause seen, and the request’s own record could not be read'
  return { level, headline, causes: ordered, ruledOut, unknown, advice, sources }
}

const capital = (s: string): string => (s === '' ? s : s.charAt(0).toUpperCase() + s.slice(1))

/** "Claude loaded 12 tools (a, b, c, …)", as the incident's timeline says it too (app/historian.ts toolsLoaded). */
const loadWords = (names: readonly string[]): string => (names.length === 1 ? `Claude loaded the tool ${names[0]}` : `Claude loaded ${names.length} tools (${names.slice(0, 3).join(', ')}${names.length > 3 ? ', …' : ''})`)
const listWords = (list: readonly string[]): string => (list.length <= 1 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`)

/** The verdict in lines, for `/cr cache` and the debug log. */
export function verdictLines(v: Pick<RebuildVerdict, 'level' | 'headline' | 'ruledOut' | 'unknown' | 'advice'> & { causes: readonly { level: RebuildCause['level']; text: string; source: string }[] }): string[] {
  const level: Record<RebuildLevel, string> = { confirmed: 'Confirmed', suspected: 'Suspected', unobservable: 'Not observable' }
  return [
    `${level[v.level]}: ${v.headline}`,
    ...v.causes.map(c => `  ${c.level === 'confirmed' ? '●' : '○'} ${c.text} (${c.source})`),
    ...v.ruledOut.map(t => `  ✓ ${t}`),
    ...v.unknown.map(t => `  ? ${t}`),
    ...(v.advice === null ? [] : [`  → ${v.advice}`]),
  ]
}
