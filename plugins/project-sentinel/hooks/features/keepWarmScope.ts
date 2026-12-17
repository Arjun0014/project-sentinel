/**
 * How far a pause of Keep warm's own reaches.
 *
 * The Cache Guardian (app/cacheGuardian.ts) pauses Keep warm when a refresh did not hold the cache: right, in the chat it
 * happened in. It remembers that verdict for the whole install, so every later chat began paused as well, with its switch on
 * and nothing under it but "it did not keep the cache warm here" (the owner's app, 17 December 2026: one rebuild nobody could
 * explain, in one chat, after five chats in which refreshes had held up to 746k tokens for hours).
 *
 * So the chats it failed in are kept here, and a pause that was only remembered is judged by them:
 *   here       it failed in this very chat, before the plugin was loaded again: it stays paused, for the same reason.
 *   elsewhere  it failed in one other chat: this one starts afresh, and says so.
 *   repeated   it failed in two chats in a row, none between them showing that it works: then it is the method, not the chat,
 *              and it stays paused everywhere until the person turns it on again. A refresh that holds nothing costs a rebuild.
 *
 * Pure: the Runtime supplies times, the chat and the store.
 */

export type KeepWarmFailure = { at: number; sessionId: string; reason: string | null }
/** The chats Keep warm failed in, one entry each, the latest last; a chat that proves it works empties the list. */
export type KeepWarmRecord = { v: 1; failures: KeepWarmFailure[] }
export type CarriedPause = { kind: 'here' | 'elsewhere' | 'repeated'; at: number | null; reason: string | null }

/** So many chats in a row, and it is paused everywhere. */
const REPEATED = 2
/** A failure this old says nothing about a chat of today. */
const WEEK_MS = 7 * 24 * 60 * 60_000

export const NO_FAILURES: KeepWarmRecord = { v: 1, failures: [] }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export function recordOf(raw: unknown): KeepWarmRecord {
  const list = isRecord(raw) && Array.isArray(raw.failures) ? raw.failures : []
  return {
    v: 1,
    failures: list
      .filter((f): f is Record<string, unknown> => isRecord(f) && typeof f.at === 'number' && Number.isFinite(f.at) && typeof f.sessionId === 'string')
      .map(f => ({ at: f.at as number, sessionId: (f.sessionId as string).slice(0, 80), reason: typeof f.reason === 'string' ? f.reason.slice(0, 240) : null }))
      .slice(-REPEATED),
  }
}

/** The record with one more failure: a chat is in it once. */
export function withFailure(record: KeepWarmRecord, failure: KeepWarmFailure): KeepWarmRecord {
  return { v: 1, failures: [...record.failures.filter(f => f.sessionId !== failure.sessionId && failure.at - f.at <= WEEK_MS), failure].slice(-REPEATED) }
}

/** What a remembered pause means for the chat that begins. `verifiedAt`: when the install's verdict was reached, where no chat is on record (1.8). */
export function carriedFrom(record: KeepWarmRecord, input: { sessionId: string | null; now: number; verifiedAt: number | null }): CarriedPause {
  const recent = record.failures.filter(f => input.now - f.at <= WEEK_MS)
  const last = recent.at(-1)
  if (last === undefined) return { kind: 'elsewhere', at: input.verifiedAt, reason: null }
  const own = recent.find(f => f.sessionId === input.sessionId)
  if (own !== undefined) return { kind: 'here', at: own.at, reason: own.reason }
  return { kind: recent.length >= REPEATED ? 'repeated' : 'elsewhere', at: last.at, reason: last.reason }
}
