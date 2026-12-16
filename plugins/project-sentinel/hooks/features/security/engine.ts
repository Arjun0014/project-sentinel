/**
 * Sentinel Security's engine: text against rules, within bounds that hold for any text.
 *
 * A rule is a pattern with bounded repeats, a few literal words one of which must be there before the pattern is tried
 * (most rules are skipped for most texts at the cost of one search), and a check of what was matched (a checksum, how
 * random it is, whether it is a placeholder). A scan reads at most MAX_TEXT characters and stops early when it has taken too
 * long; it says so rather than pretending to have seen everything.
 *
 * Pure: nothing is read, kept or shown here.
 */

import type { SecurityCategory, SecuritySeverity } from '../../../types'
import { masked } from '../../core/mask'

/** What a rule says of a finding: that its form proves it (an issuer's prefix, a checksum, a parsed command), or that it looks like it. */
export type Confidence = 'sure' | 'likely'

export type Hit = {
  /** "secrets/github-token" */
  rule: string
  name: string
  category: SecurityCategory
  severity: SecuritySeverity
  confidence: Confidence
  /** What matched. It never leaves memory: a finding keeps a mask of it and a fingerprint. */
  value: string
  /** Where it stands in the text scanned; null for one found by reading a command. */
  at: { start: number; end: number } | null
  /** What to show in place of the value, when it is no secret ("curl | bash", a path, a host). */
  shown: string | null
  advice: string
}

export type TextRule = Pick<Hit, 'rule' | 'name' | 'category' | 'severity' | 'confidence' | 'advice'> & {
  /** In lower case: one of them must be in the text. None: the pattern is always tried. */
  hints: readonly string[]
  re: RegExp
  /** The part of the match that is the value. */
  group?: number
  /** Whether what was matched counts. `around`: up to 80 characters either side, in lower case. */
  isReal?: (value: string, around: () => string) => boolean
  /** The value may be shown: it is no secret (a phrase, a line of code). */
  isShown?: true
}

/** At most this much of one text is read: the start, and the end where what matters often is. */
export const MAX_TEXT = 120_000
const TAIL = 20_000
const MAX_PER_RULE = 12
const MAX_HITS = 40
/** A scan gives up after this long; the calls it looks at must not feel it. */
export const BUDGET_MS = 30

const RANK: Record<SecuritySeverity, number> = { critical: 4, high: 3, medium: 2, low: 1 }
export const severityRank = (s: SecuritySeverity): number => RANK[s]

/** A long text as the scan reads it: its start and its end. The place of a hit is still its place in the whole. */
export function windowsOf(text: string): { offset: number; text: string }[] {
  if (text.length <= MAX_TEXT) return [{ offset: 0, text }]
  return [{ offset: 0, text: text.slice(0, MAX_TEXT - TAIL) }, { offset: text.length - TAIL, text: text.slice(-TAIL) }]
}

export type Scan = { hits: Hit[]; /** Not all of it was read: too long, or it took too long. */ isPartial: boolean }

export function scanText(text: string, rules: readonly TextRule[], clock: () => number = Date.now): Scan {
  const out: Hit[] = []
  const from = clock()
  let isPartial = text.length > MAX_TEXT
  for (const w of windowsOf(text)) {
    const lower = w.text.toLowerCase()
    for (const rule of rules) {
      if (rule.hints.length > 0 && !rule.hints.some(h => lower.includes(h))) continue
      if (clock() - from > BUDGET_MS) {
        isPartial = true
        break
      }
      rule.re.lastIndex = 0
      let n = 0
      for (let m = rule.re.exec(w.text); m !== null && n < MAX_PER_RULE; m = rule.re.exec(w.text)) {
        if (m[0] === '') {
          rule.re.lastIndex++
          continue
        }
        const value = rule.group === undefined ? m[0] : (m[rule.group] ?? '')
        const start = rule.group === undefined ? m.index : m.index + Math.max(0, m[0].lastIndexOf(value))
        const around = () => lower.slice(Math.max(0, m!.index - 80), m!.index + m![0].length + 80)
        if (value === '' || (rule.isReal !== undefined && !rule.isReal(value, around))) continue
        n++
        out.push({ rule: rule.rule, name: rule.name, category: rule.category, severity: rule.severity, confidence: rule.confidence, value, at: { start: w.offset + start, end: w.offset + start + value.length }, shown: rule.isShown === true ? value : null, advice: rule.advice })
      }
    }
  }
  return { hits: withoutOverlaps(out).slice(0, MAX_HITS), isPartial }
}

/** One finding per stretch of text: the surer rule's, then the graver, then the longer. */
function withoutOverlaps(hits: readonly Hit[]): Hit[] {
  const order = [...hits].sort((a, b) => Number(b.confidence === 'sure') - Number(a.confidence === 'sure') || RANK[b.severity] - RANK[a.severity] || b.value.length - a.value.length)
  const kept: Hit[] = []
  for (const h of order) if (h.at === null || !kept.some(k => k.at !== null && k.at.start < h.at!.end && h.at!.start < k.at.end)) kept.push(h)
  return kept.sort((a, b) => (a.at?.start ?? 0) - (b.at?.start ?? 0))
}

/** The text with these hits masked, each kept recognisable by its first characters. */
export function maskHits(text: string, hits: readonly Hit[]): string {
  let out = text
  for (const h of [...hits].filter(x => x.at !== null).sort((a, b) => b.at!.start - a.at!.start)) out = out.slice(0, h.at!.start) + masked(h.value) + out.slice(h.at!.end)
  return out
}

/** The gravest first; of equals, the surer. */
export const byGravity = (a: Hit, b: Hit): number => RANK[b.severity] - RANK[a.severity] || Number(b.confidence === 'sure') - Number(a.confidence === 'sure')
