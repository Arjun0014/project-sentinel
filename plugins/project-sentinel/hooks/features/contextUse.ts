/**
 * What fills the context: how much text each kind of call brought into the main conversation, which single results were
 * the largest, and which files were read whole again and again.
 *
 * The figures are estimates from the length of each result (about four characters to a token) and are called that. The
 * context's own size is the one the last request measured; nothing here feeds Autopilot. Only names and lengths are
 * kept, and only for this context.
 *
 * It recommends and never acts: no result is cut, nothing in the conversation is rewritten.
 */

import { plural } from '../core/format'
import { clean, shortPath } from '../core/text'
import { type ActivityKind, kindOf, labelOf } from './activity'

/** Characters to a token, for English and code alike: an estimate, and shown as one. */
const CHARS_PER_TOKEN = 4

export type UseKind = ActivityKind

export type SourceUse = { key: string; label: string; tool: string; n: number; chars: number; /** The largest single result. */ max: number; /** Reads without a range. */ whole: number }

export type Use = { kinds: Partial<Record<UseKind, { n: number; chars: number }>>; sources: SourceUse[]; chars: number }

export const emptyUse = (): Use => ({ kinds: {}, sources: [], chars: 0 })

/** Sources kept: the rest are in their kind's total. */
const SOURCES_KEPT = 60
/** Below this a result is too small to be worth a line of its own. */
const SOURCE_MIN_CHARS = 2_000

/** A result that came back to the main conversation. */
export function withResult(u: Use, r: { tool: string; input: Record<string, unknown>; chars: number }): Use {
  if (r.chars <= 0) return u
  const kind = kindOf(r.tool)
  const was = u.kinds[kind] ?? { n: 0, chars: 0 }
  const kinds = { ...u.kinds, [kind]: { n: was.n + 1, chars: was.chars + r.chars } }
  const path = typeof r.input.file_path === 'string' ? r.input.file_path : null
  const label = path !== null ? shortPath(path, 60) : clean(labelOf(r.tool, r.input), 80)
  const key = path !== null ? `file:${path.replace(/\\/g, '/').toLowerCase()}` : `${r.tool}:${label}`
  const i = u.sources.findIndex(s => s.key === key)
  const isWhole = r.tool === 'Read' && r.input.offset === undefined && r.input.limit === undefined && r.input.pages === undefined ? 1 : 0
  let sources = u.sources
  if (i >= 0) {
    const s = u.sources[i]!
    sources = u.sources.map((x, n) => (n === i ? { ...s, n: s.n + 1, chars: s.chars + r.chars, max: Math.max(s.max, r.chars), whole: s.whole + isWhole } : x))
  } else if (r.chars >= SOURCE_MIN_CHARS || r.tool === 'Read') {
    sources = [...u.sources, { key, label, tool: r.tool, n: 1, chars: r.chars, max: r.chars, whole: isWhole }]
    if (sources.length > SOURCES_KEPT) {
      const least = sources.reduce((a, b) => (b.chars < a.chars ? b : a))
      sources = sources.filter(x => x !== least)
    }
  }
  return { kinds, sources, chars: u.chars + r.chars }
}

export const tokensOf = (chars: number): number => Math.round(chars / CHARS_PER_TOKEN)

const KIND_WORDS: Record<UseKind, string> = { read: 'Reading files', search: 'Searches', edit: 'Edits', shell: 'Command output', web: 'Web pages', agent: 'Agents’ reports', task: 'Task lists', mcp: 'MCP servers', other: 'Other tools' }

/** Where the tool results' text came from, most first. */
export function useRows(u: Use): { key: string; label: string; n: number; tokens: number }[] {
  return (Object.entries(u.kinds) as [UseKind, { n: number; chars: number }][])
    .map(([key, v]) => ({ key, label: KIND_WORDS[key], n: v.n, tokens: tokensOf(v.chars) }))
    .filter(r => r.tokens > 0)
    .sort((a, b) => b.tokens - a.tokens)
}

/** The single sources that brought most. */
export const topSources = (u: Use, max = 5): { key: string; label: string; n: number; tokens: number }[] =>
  [...u.sources]
    .sort((a, b) => b.chars - a.chars)
    .slice(0, max)
    .filter(s => s.chars >= SOURCE_MIN_CHARS)
    .map(s => ({ key: s.key, label: s.label, n: s.n, tokens: tokensOf(s.chars) }))

/** A file read whole this often, at this size, is worth a word. */
const REPEAT = { reads: 3, chars: 24_000 }
/** One result this large is most of what a turn adds. */
const LARGE_CHARS = 60_000

const about = (chars: number): string => {
  const t = tokensOf(chars)
  return `about ${t >= 1000 ? `${Math.round(t / 1000)}k` : t} tokens`
}

/** What in it is worth a look, with what would avoid it. Said to the person; nothing is cut. */
export function useObservations(u: Use): { id: string; text: string; advice: string | null }[] {
  const out: { id: string; text: string; advice: string | null }[] = []
  const repeated = u.sources.filter(s => s.tool === 'Read' && s.whole >= REPEAT.reads && s.chars >= REPEAT.chars).sort((a, b) => b.chars - a.chars)
  const most = repeated[0]
  if (most !== undefined)
    out.push({
      id: 'repeat-read',
      text: `${most.label} was read whole ${most.whole} times (${about(most.chars)} in all)${repeated.length === 1 ? '' : `, and ${plural(repeated.length - 1, 'other file')} like it`}`,
      advice: 'Ask for the part that is needed, or for a search: the first read is still in the context.',
    })
  const large = u.sources.filter(s => s.max >= LARGE_CHARS && s !== most).sort((a, b) => b.max - a.max)[0]
  if (large !== undefined)
    out.push({
      id: 'large-result',
      text: `One ${large.tool === 'Read' ? 'read' : 'result'} of ${large.label} brought ${about(large.max)}`,
      advice: large.tool === 'Read' ? 'A range of lines, or an agent that reports what it found, keeps the rest out.' : 'Send long output to a file and look at the part that matters.',
    })
  return out
}

// ---------------------------------------------------------------------------
// What every request carries: Claude Code's own estimate

/** The breakdown of `$.session.usage({ breakdown: 'summary' })`, in the parts read here. */
type Breakdown = {
  categories?: readonly { id?: string; name: string; tokens: number; kind?: string; isDeferred?: boolean }[]
  memoryFiles?: readonly { path: string; tokens: number }[]
  mcpTools?: readonly { serverName: string; tokens: number; isLoaded: boolean }[]
}

export type Fill = { at: number; rows: { key: string; label: string; tokens: number }[]; /** All of it but the conversation. */ total: number; /** Schemas left out until Claude loads them. */ deferred: number; /** The heaviest single part, in words. */ heaviest: string | null }

const CONVERSATION = /^(messages|free_space|autocompact_buffer|compact_buffer)$/

/** Claude Code's estimate of what a request carries besides the conversation; null where it gives none. */
export function fillOf(raw: unknown, at: number): Fill | null {
  const b = raw as Breakdown | undefined
  if (b === undefined || b === null || !Array.isArray(b.categories)) return null
  const used = b.categories.filter(c => (c.kind ?? 'used') === 'used' && c.isDeferred !== true && !CONVERSATION.test(c.id ?? '') && c.name !== 'Messages' && Number.isFinite(c.tokens) && c.tokens > 0)
  const deferred = b.categories.filter(c => c.kind === 'deferred' || c.isDeferred === true).reduce((n, c) => n + (Number.isFinite(c.tokens) ? c.tokens : 0), 0)
  const rows = used.map(c => ({ key: c.id ?? c.name, label: clean(c.name, 40), tokens: Math.round(c.tokens) })).sort((a, b2) => b2.tokens - a.tokens)
  const servers = new Map<string, number>()
  for (const t of b.mcpTools ?? []) if (t.isLoaded) servers.set(t.serverName, (servers.get(t.serverName) ?? 0) + t.tokens)
  const single = [
    ...(b.memoryFiles ?? []).map(m => ({ label: shortPath(m.path, 50), tokens: m.tokens })),
    ...[...servers].map(([name, tokens]) => ({ label: `the ${clean(name, 40)} server’s tools`, tokens })),
  ].sort((a, b2) => b2.tokens - a.tokens)[0]
  return { at, rows, total: rows.reduce((n, r) => n + r.tokens, 0), deferred, heaviest: single === undefined || single.tokens < 4_000 ? null : `${single.label}, about ${Math.round(single.tokens / 1000)}k` }
}

/** From here, what every request carries before any work is worth a word. */
const HEAVY_START = 40_000

export function fillObservation(f: Fill | null): { id: string; text: string; advice: string | null } | null {
  if (f === null || f.total < HEAVY_START) return null
  return { id: 'startup-parts', text: `Instructions, tools and skills take about ${Math.round(f.total / 1000)}k tokens of every request, by Claude Code’s estimate`, advice: f.heaviest === null ? 'Extensions shows what is offered in every conversation.' : `The largest single part is ${f.heaviest}.` }
}
