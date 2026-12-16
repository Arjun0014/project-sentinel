/**
 * What Security found, as it is kept: what, where, when and what was done about it, with the value masked. The value itself is
 * never stored; a fingerprint of it, cut to 24 bits, tells the same one seen again and lets the person accept that one alone.
 *
 * The list is one for all projects, so a finding can be seen to after its run ended. It is bounded by number and by age; an
 * open finding of weight goes last.
 *
 * Pure: the Runtime loads, writes and shows.
 */

import type { SecurityAction, SecurityCategory, SecurityException, SecuritySeverity } from '../../../types'
import { fingerprint } from '../../core/hash'
import { MASK, maskSecrets, masked } from '../../core/mask'
import { clean } from '../../core/text'
import type { Confidence, Hit } from './engine'
import { severityRank } from './engine'

/** Where a text was when it was looked at. Only the first three could be stopped. */
export type Surface = 'command' | 'write' | 'request' | 'result' | 'prompt' | 'scan'

/** What was done: nothing but writing it down, or more. */
export type Outcome = 'recorded' | 'told' | 'allowed' | 'declined' | 'masked' | 'blocked'

export type Finding = {
  id: string
  rule: string
  name: string
  category: SecurityCategory
  severity: SecuritySeverity
  confidence: Confidence
  /** The masked value, or the words that stand for it. */
  evidence: string
  /** Tells the same value again; never enough to find it. */
  mark: string
  at: number
  lastAt: number
  n: number
  surface: Surface
  /** The tool or the scan, and the file, command or host (masked). */
  source: string
  place: string | null
  agent: string | null
  outcome: Outcome
  status: 'open' | 'noted' | 'seen' | 'accepted'
  advice: string
  where: { project: string; label: string; run: number | null; session: number }
}

export const FINDING_LIMITS = { kept: 240, days: 90, evidence: 160, place: 160 } as const

export const markOf = (hit: Pick<Hit, 'rule' | 'value'>): string => fingerprint(`${hit.rule}\n${hit.value}`).slice(0, 6)

/** The value as it may be kept and shown. */
export const evidenceOf = (hit: Hit): string => clean(hit.shown === null ? `${masked(hit.value)} (${hit.value.length} characters)` : maskSecrets(hit.shown), FINDING_LIMITS.evidence)

/** A finding inside a sentence: what it is, and the masked value that shows which one. */
export const wordsOf = (hit: Hit): string => `${hit.name} (${hit.shown === null ? `${masked(hit.value)}, ${hit.value.length} characters` : evidenceOf(hit)})`

const sameAs = (f: Finding, g: Pick<Finding, 'rule' | 'mark' | 'surface' | 'where'>): boolean => f.rule === g.rule && f.mark === g.mark && f.where.project === g.where.project && (f.surface === 'scan') === (g.surface === 'scan')

/** The list with a finding in it: one seen before in the same project counts once more, and stays seen to if it was. */
export function withFinding(list: readonly Finding[], next: Finding): Finding[] {
  const i = list.findIndex(f => sameAs(f, next))
  if (i < 0) return [...list, next]
  const was = list[i]!
  const isQuiet = was.status === 'seen' || was.status === 'accepted'
  const merged: Finding = { ...was, lastAt: next.at, n: was.n + 1, surface: next.surface, source: next.source, place: next.place, agent: next.agent, outcome: next.outcome, severity: next.severity, name: next.name, status: isQuiet ? was.status : next.status === 'open' ? 'open' : was.status }
  return [...list.slice(0, i), merged, ...list.slice(i + 1)]
}

/** Within the bounds: too old or too many go, what is open and grave last of all. */
export function trimFindings(list: readonly Finding[], now: number): Finding[] {
  const fresh = list.filter(f => now - f.lastAt < FINDING_LIMITS.days * 86_400_000)
  if (fresh.length <= FINDING_LIMITS.kept) return fresh
  const weight = (f: Finding) => (f.status === 'open' ? 10 : 0) + severityRank(f.severity)
  const keep = new Set([...fresh].sort((a, b) => weight(b) - weight(a) || b.lastAt - a.lastAt).slice(0, FINDING_LIMITS.kept))
  return fresh.filter(f => keep.has(f))
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const oneOf = <T extends string>(v: unknown, list: readonly T[], or: T): T => list.find(x => x === v) ?? or
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')
const orNull = (v: unknown, max: number): string | null => (typeof v === 'string' && v !== '' ? v.slice(0, max) : null)
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

const CATEGORIES: readonly SecurityCategory[] = ['secrets', 'personal', 'commands', 'downloads', 'tampering', 'egress', 'injection', 'code', 'custom']

/** The list as the store holds it, with what is not a finding left out. */
export function findingsOf(raw: unknown): Finding[] {
  return (Array.isArray(raw) ? raw : [])
    .filter(isRecord)
    .filter(f => typeof f.id === 'string' && typeof f.rule === 'string' && typeof f.at === 'number' && isRecord(f.where))
    .map((f): Finding => {
      const w = f.where as Record<string, unknown>
      return {
        id: str(f.id, 40),
        rule: str(f.rule, 80),
        name: str(f.name, 100),
        category: oneOf(f.category, CATEGORIES, 'custom'),
        severity: oneOf(f.severity, ['low', 'medium', 'high', 'critical'] as const, 'medium'),
        confidence: oneOf(f.confidence, ['sure', 'likely'] as const, 'likely'),
        evidence: str(f.evidence, FINDING_LIMITS.evidence),
        mark: str(f.mark, 8),
        at: num(f.at),
        lastAt: Math.max(num(f.lastAt), num(f.at)),
        n: Math.max(1, Math.floor(num(f.n))),
        surface: oneOf(f.surface, ['command', 'write', 'request', 'result', 'prompt', 'scan'] as const, 'result'),
        source: str(f.source, 60),
        place: orNull(f.place, FINDING_LIMITS.place),
        agent: orNull(f.agent, 60),
        outcome: oneOf(f.outcome, ['recorded', 'told', 'allowed', 'declined', 'masked', 'blocked'] as const, 'recorded'),
        status: oneOf(f.status, ['open', 'noted', 'seen', 'accepted'] as const, 'open'),
        advice: str(f.advice, 240),
        where: { project: str(w.project, 20), label: str(w.label, 80), run: typeof w.run === 'number' ? w.run : null, session: Math.max(1, Math.floor(num(w.session))) },
      }
    })
    .slice(-FINDING_LIMITS.kept * 2)
}

/** Whether the person accepted this: the rule in this project (or everywhere) for this value, or for any. */
export const isAccepted = (hit: Pick<Hit, 'rule' | 'value'>, exceptions: readonly SecurityException[], project: string): boolean =>
  exceptions.some(x => x.rule === hit.rule && (x.project === null || x.project === project) && (x.match === null || x.match === markOf(hit)))

/**
 * What an action comes to at a surface. A command, a write and a request can be asked about or refused before they happen;
 * what a tool gave can only be masked on its way to Claude; a scan only reports.
 */
export function actsAs(action: SecurityAction, surface: Surface): SecurityAction {
  if (action === 'off' || action === 'monitor' || surface === 'scan') return action === 'off' ? 'off' : 'monitor'
  if (surface === 'result') return action === 'warn' ? 'warn' : 'redact'
  if (surface === 'prompt') return action
  return action === 'redact' ? 'warn' : action
}

const STRICT: Record<SecurityAction, number> = { off: 0, monitor: 1, warn: 2, redact: 3, ask: 4, block: 5 }
export const stricter = (a: SecurityAction, b: SecurityAction): SecurityAction => (STRICT[b] > STRICT[a] ? b : a)

/** Open ones by weight, for the counts on the page and the status bar. */
export function countsOf(list: readonly Finding[]): Record<SecuritySeverity, number> {
  const out: Record<SecuritySeverity, number> = { critical: 0, high: 0, medium: 0, low: 0 }
  for (const f of list) if (f.status === 'open') out[f.severity]++
  return out
}

/** Text that already went through the mask: writing it back would put the mask where the value was. */
export const holdsMask = (text: string): boolean => text.includes(MASK)
