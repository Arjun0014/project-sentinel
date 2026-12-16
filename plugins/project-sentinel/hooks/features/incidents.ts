/**
 * Operational incidents: the few things worth remembering after the context they happened in is gone (a costly
 * cache rebuild, a handoff that failed, a loop that was prevented). Kept per machine, newest first, bounded, with
 * the evidence as it was read at the time.
 *
 * An incident stays in view (Dashboard, status bar) until the person has seen to it. One whose cause is known and
 * was the person's own doing (a model they switched, a long break) is only noted. The same moment reported twice
 * is one incident: its id is made from the session and the time.
 *
 * Pure: app/historian.ts stores them.
 */

import type { RebuildCause, RebuildVerdict } from './rebuild'

export type IncidentKind = 'cache' | 'handoff' | 'loop' | 'window' | 'keep-warm' | 'security' | 'budget'

export type IncidentStatus = 'open' | 'noted' | 'acknowledged'

export type IncidentWhere = { project: string; projectLabel: string; runId: string | null; run: number | null; session: number; sessionId: string | null }

export type CacheFacts = {
  model: string | null
  effort: string | null
  ttl: '5m' | '1h' | null
  gapMs: number
  /** The prompt that was cached, and what the request read, wrote and had to write again of it. */
  prefix: number
  read: number
  written: number
  rebuilt: number
  /** Claude Code's own price for writing it again, when it gave one; null otherwise. */
  usd: number | null
  /** Project Sentinel's first reading of the cause, before the evidence ("unexplained"). */
  cause: string
}

export type Incident = {
  id: string
  kind: IncidentKind
  at: number
  severity: 'info' | 'warn' | 'critical'
  title: string
  status: IncidentStatus
  ackAt: number | null
  where: IncidentWhere
  verdict: RebuildVerdict | null
  /** What else happened around it, oldest first: kinds and times, never content. */
  timeline: { at: number; text: string }[]
  cache: CacheFacts | null
  /** For the other kinds: what happened, in a sentence. */
  detail: string | null
}

export const INCIDENTS_KEPT = 150
/** Only this many open at once ask for a look; older ones stay in the list. */
export const OPEN_SHOWN = 20

export const incidentId = (kind: IncidentKind, sessionId: string | null, at: number): string => `${kind}-${(sessionId ?? 'none').slice(0, 8)}-${Math.round(at).toString(36)}`

/**
 * Adds an incident, or brings the one with its id up to date: better evidence replaces what was known, and what the
 * person already saw to stays seen to.
 */
export function upsert(list: readonly Incident[], next: Incident): Incident[] {
  const was = list.find(i => i.id === next.id)
  const merged = was === undefined ? next : { ...next, status: was.status === 'acknowledged' ? ('acknowledged' as const) : next.status, ackAt: was.ackAt ?? next.ackAt, verdict: next.verdict ?? was.verdict, timeline: next.timeline.length >= was.timeline.length ? next.timeline : was.timeline }
  return [merged, ...list.filter(i => i.id !== next.id)].sort((a, b) => b.at - a.at).slice(0, INCIDENTS_KEPT)
}

/** The person has seen to it: one by its id, or every open one. */
export function acknowledge(list: readonly Incident[], id: string | 'all', at: number): Incident[] {
  return list.map(i => (i.status === 'open' && (id === 'all' || i.id === id) ? { ...i, status: 'acknowledged' as const, ackAt: at } : i))
}

export const openOf = (list: readonly Incident[]): Incident[] => list.filter(i => i.status === 'open')

/** Retention: an incident older than `keepDays` goes, except one still open. */
export function trimIncidents(list: readonly Incident[], now: number, keepDays: number): Incident[] {
  const from = now - keepDays * 86_400_000
  return list.filter(i => i.at >= from || i.status === 'open').slice(0, INCIDENTS_KEPT)
}

/**
 * Whether a rebuild asks for a look. One the person caused knowingly, or that a long break explains, is noted; one
 * with no confirmed cause, or a confirmed cause nobody chose, stays open when it was large.
 */
export function rebuildStatus(input: { cause: string; verdict: RebuildVerdict; rebuilt: number; by: string | undefined }): IncidentStatus {
  const isKnown = ['compact', 'expired', 'model', 'effort', 'policy', 'style'].includes(input.cause)
  if (input.rebuilt < 50_000) return 'noted'
  if (isKnown && input.by !== 'engine') return 'noted'
  return 'open'
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v !== '' ? v.slice(0, max) : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const strings = (v: unknown, max: number): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map(x => x.slice(0, 400)).slice(0, max) : [])

const KINDS: readonly IncidentKind[] = ['cache', 'handoff', 'loop', 'window', 'keep-warm', 'security', 'budget']

function verdictOf(raw: unknown): RebuildVerdict | null {
  if (!isRecord(raw) || (raw.level !== 'confirmed' && raw.level !== 'suspected' && raw.level !== 'unobservable')) return null
  return {
    level: raw.level,
    headline: str(raw.headline, 400) ?? '',
    causes: Array.isArray(raw.causes)
      ? raw.causes
          .filter(isRecord)
          .map((c): RebuildCause => ({
            id: str(c.id, 60) ?? 'other',
            level: c.level === 'confirmed' ? 'confirmed' : 'suspected',
            text: str(c.text, 400) ?? '',
            source: c.source === 'Claude Code' || c.source === 'the request record' || c.source === 'timing' ? c.source : 'Project Sentinel',
          }))
          .filter(c => c.text !== '')
          .slice(0, 8)
      : [],
    ruledOut: strings(raw.ruledOut, 8),
    unknown: strings(raw.unknown, 6),
    advice: str(raw.advice, 400),
    sources: strings(raw.sources, 6),
  }
}

/** One stored incident, or null when it does not read as one. */
export function incidentOf(raw: unknown): Incident | null {
  if (!isRecord(raw)) return null
  const kind = KINDS.find(k => k === raw.kind)
  const at = num(raw.at)
  const id = str(raw.id, 80)
  if (kind === undefined || at === null || id === null) return null
  const w = isRecord(raw.where) ? raw.where : {}
  const c = isRecord(raw.cache) ? raw.cache : null
  return {
    id,
    kind,
    at,
    severity: raw.severity === 'critical' || raw.severity === 'info' ? raw.severity : 'warn',
    title: str(raw.title, 160) ?? 'Incident',
    status: raw.status === 'open' || raw.status === 'acknowledged' ? raw.status : 'noted',
    ackAt: num(raw.ackAt),
    where: { project: str(w.project, 20) ?? '', projectLabel: str(w.projectLabel, 60) ?? 'project', runId: str(w.runId, 60), run: num(w.run), session: num(w.session) ?? 1, sessionId: str(w.sessionId, 80) },
    verdict: verdictOf(raw.verdict),
    timeline: Array.isArray(raw.timeline)
      ? raw.timeline
          .filter(isRecord)
          .map(t => ({ at: num(t.at) ?? 0, text: str(t.text, 200) ?? '' }))
          .filter(t => t.at > 0 && t.text !== '')
          .slice(0, 12)
      : [],
    cache:
      c === null
        ? null
        : {
            model: str(c.model, 80),
            effort: str(c.effort, 20),
            ttl: c.ttl === '5m' || c.ttl === '1h' ? c.ttl : null,
            gapMs: num(c.gapMs) ?? 0,
            prefix: num(c.prefix) ?? 0,
            read: num(c.read) ?? 0,
            written: num(c.written) ?? 0,
            rebuilt: num(c.rebuilt) ?? 0,
            usd: num(c.usd),
            cause: str(c.cause, 40) ?? 'unexplained',
          },
    detail: str(raw.detail, 400),
  }
}

export const incidentsOf = (raw: unknown): Incident[] => (Array.isArray(raw) ? raw.map(incidentOf).filter((i): i is Incident => i !== null).slice(0, INCIDENTS_KEPT) : [])

// ---------------------------------------------------------------------------
// The trail

/** A moment worth setting beside an incident: what kind of thing happened and when. Never what was said or read. */
export type TrailEvent = { at: number; text: string }

const TRAIL_KEPT = 80

/** Adds a moment; the same words again within a few seconds are one. */
export function withTrail(trail: readonly TrailEvent[], next: TrailEvent): TrailEvent[] {
  const last = trail.at(-1)
  if (last !== undefined && last.text === next.text && next.at - last.at < 5_000) return [...trail]
  return [...trail, next].slice(-TRAIL_KEPT)
}

/** The moments around an incident: two minutes before it to a few seconds after, the closest first to be kept, oldest first. */
export function trailAround(trail: readonly TrailEvent[], at: number, input: { beforeMs?: number; afterMs?: number; max?: number } = {}): TrailEvent[] {
  const from = at - (input.beforeMs ?? 120_000)
  const to = at + (input.afterMs ?? 15_000)
  return trail
    .filter(t => t.at >= from && t.at <= to)
    .sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))
    .slice(0, input.max ?? 10)
    .sort((a, b) => a.at - b.at)
}
