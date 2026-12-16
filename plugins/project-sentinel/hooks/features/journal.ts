/**
 * The run's journal: what happened, as a person would tell it. Edits are told by the piece of work they belong to, a
 * check by how it went, a failure once nothing fixed it, and beside them the agents, background work, handoffs,
 * milestones, rebuilds and findings. Each tool call stays in the tool log.
 *
 * Entries are grouped by rules over what was seen: no model is asked. The journal is kept with the run
 * (`run.journal`), so it reads on across handoffs; it holds names and counts, never what a file or a command said.
 */

import { clean } from '../core/text'

export type JournalType = 'work' | 'check' | 'problem' | 'agent' | 'task' | 'service' | 'milestone' | 'handoff' | 'cache' | 'decision' | 'security' | 'settings'

/** How it went: `none` for something that neither went well nor badly. */
export type JournalOutcome = 'good' | 'bad' | 'warn' | 'none'

export type JournalEntry = {
  id: number
  at: number
  /** When the last of what it counts happened. */
  until: number
  type: JournalType
  outcome: JournalOutcome
  title: string
  detail: string | null
  /** How many it stands for: edits, runs of a check, the same failure again. */
  n: number
  /** The agent that did it ("Explore: find the config"); null for the main conversation. */
  agent: string | null
  /** The milestone under way then. */
  milestone: string | null
  session: number
  /** Work: the files, by the short name each is shown under. */
  files?: string[]
}

export type JournalInput = Omit<JournalEntry, 'id' | 'until' | 'n' | 'title'> & { title?: string }

export const JOURNAL_LIMITS = { kept: 90, keptEnded: 24, files: 12 } as const

/** Edits of one piece of work this far apart are still one entry. */
const WORK_GAP_MS = 15 * 60_000
/** The same check or the same trouble again this soon is the same entry, counted. */
const AGAIN_MS = 30 * 60_000

const folderOf = (file: string): string => {
  const cut = file.lastIndexOf('/')
  return cut <= 0 ? '' : file.slice(0, cut)
}

/** "Changed renderer.ts", "Changed 4 files in src/ui", "Changed 7 files". */
export function workTitle(files: readonly string[], more = 0): string {
  const n = files.length + more
  if (n === 1) return `Changed ${files[0] ?? 'a file'}`
  const folders = [...new Set(files.map(folderOf))]
  const only = folders.length === 1 && folders[0] !== '' ? ` in ${folders[0]}` : ''
  return `Changed ${n} files${only}`
}

const isSame = (a: JournalEntry, b: JournalInput): boolean => a.type === b.type && a.agent === b.agent && a.session === b.session && a.milestone === b.milestone

/**
 * The journal with one more thing that happened. Edits join the piece of work before them; the same check passing again,
 * or the same trouble, is counted on its entry; anything else is an entry of its own.
 */
export function withEntry(list: readonly JournalEntry[], e: JournalInput): JournalEntry[] {
  const id = (list.at(-1)?.id ?? 0) + 1
  if (e.type === 'work') {
    const files = e.files ?? []
    // Back to the work's last entry, past reads of its checks: a test run between two edits does not split the work.
    const i = lastIndexWhere(list, x => isSame(x, e))
    const was = list[i]
    const between = i < 0 ? [] : list.slice(i + 1)
    if (was !== undefined && e.at - was.until < WORK_GAP_MS && between.every(x => x.type === 'check' || x.type === 'agent' || x.type === 'task')) {
      const all = [...new Set([...(was.files ?? []), ...files])]
      const shown = all.slice(0, JOURNAL_LIMITS.files)
      const known = Math.max(was.n, 0)
      const fresh = files.filter(f => !(was.files ?? []).includes(f)).length
      const n = (was.files ?? []).length < JOURNAL_LIMITS.files ? all.length : known + fresh
      return replace(list, i, { ...was, until: e.at, n, files: shown, title: workTitle(shown, Math.max(0, n - shown.length)) })
    }
    const shown = files.slice(0, JOURNAL_LIMITS.files)
    return push(list, { ...e, id, until: e.at, n: files.length, files: shown, title: workTitle(shown, files.length - shown.length) })
  }
  const title = clean(e.title ?? '', 120)
  if (e.type === 'check' || e.type === 'problem') {
    const i = lastIndexWhere(list, x => isSame(x, e) && x.title === title && x.outcome === e.outcome)
    const was = list[i]
    // A check that went the other way in between is news when it comes back.
    const turned = i >= 0 && list.slice(i + 1).some(x => x.type === e.type && x.outcome !== e.outcome && (e.type !== 'check' || subject(x.title) === subject(title)))
    if (was !== undefined && !turned && e.at - was.until < AGAIN_MS) return replace(list, i, { ...was, until: e.at, n: was.n + 1, detail: e.detail === null ? was.detail : clean(e.detail, 160) })
  }
  return push(list, { ...e, id, title, detail: e.detail === null ? null : clean(e.detail, 160), until: e.at, n: 1 })
}

/** "Tests passed" and "Tests failed" are about the same thing. */
const subject = (title: string): string => title.replace(/ (passed|failed|pass again|ran in the background|was stopped).*$/, '')

function lastIndexWhere<T>(list: readonly T[], test: (x: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i--) if (test(list[i]!)) return i
  return -1
}

const replace = (list: readonly JournalEntry[], i: number, e: JournalEntry): JournalEntry[] => list.map((x, n) => (n === i ? e : x))

const push = (list: readonly JournalEntry[], e: JournalEntry): JournalEntry[] => [...list, e].slice(-JOURNAL_LIMITS.kept)

/** What an ended run keeps: the last of it, the edits told by their title alone. */
export const keptOfEnded = (list: readonly JournalEntry[]): JournalEntry[] => list.slice(-JOURNAL_LIMITS.keptEnded).map(({ files: _f, ...e }) => e)

// ---------------------------------------------------------------------------
// Looking through it

/** The types as the filter offers them. */
export const JOURNAL_FILTERS = [
  { id: 'all', label: 'Everything', types: null },
  { id: 'work', label: 'Work', types: ['work', 'milestone'] },
  { id: 'checks', label: 'Checks', types: ['check'] },
  { id: 'problems', label: 'Problems', types: null },
  { id: 'agents', label: 'Agents and jobs', types: ['agent', 'task', 'service'] },
  { id: 'run', label: 'The run', types: ['handoff', 'milestone', 'cache', 'decision', 'settings', 'security'] },
] as const satisfies readonly { id: string; label: string; types: readonly JournalType[] | null }[]

export type JournalFilterId = (typeof JOURNAL_FILTERS)[number]['id']

export type JournalQuery = { filter: JournalFilterId; scope: 'context' | 'run'; agent: string | null; milestone: string | null }

/** Newest first. `agent`: one agent by its name, or 'main'. */
export function selectEntries(list: readonly JournalEntry[], q: JournalQuery, session: number): JournalEntry[] {
  const types: readonly JournalType[] | null = JOURNAL_FILTERS.find(f => f.id === q.filter)?.types ?? null
  return list
    .filter(e => q.scope === 'run' || e.session === session)
    .filter(e => (q.filter === 'problems' ? e.outcome === 'bad' || e.outcome === 'warn' : types === null || types.includes(e.type)))
    .filter(e => q.agent === null || (q.agent === 'main' ? e.agent === null : e.agent === q.agent))
    .filter(e => q.milestone === null || e.milestone === q.milestone)
    .reverse()
}

const TYPES: readonly JournalType[] = ['work', 'check', 'problem', 'agent', 'task', 'service', 'milestone', 'handoff', 'cache', 'decision', 'security', 'settings']
const OUTCOMES: readonly JournalOutcome[] = ['good', 'bad', 'warn', 'none']

/** The journal as the run keeps it, validated. */
export function journalOf(raw: unknown): JournalEntry[] {
  if (!Array.isArray(raw)) return []
  const out: JournalEntry[] = []
  for (const r of raw.slice(-JOURNAL_LIMITS.kept)) {
    if (typeof r !== 'object' || r === null) continue
    const x = r as Record<string, unknown>
    const type = TYPES.find(t => t === x.type)
    if (type === undefined || typeof x.at !== 'number' || typeof x.title !== 'string') continue
    out.push({
      id: typeof x.id === 'number' ? x.id : out.length + 1,
      at: x.at,
      until: typeof x.until === 'number' ? x.until : x.at,
      type,
      outcome: OUTCOMES.find(o => o === x.outcome) ?? 'none',
      title: x.title.slice(0, 120),
      detail: typeof x.detail === 'string' ? x.detail.slice(0, 160) : null,
      n: typeof x.n === 'number' && x.n > 0 ? Math.floor(x.n) : 1,
      agent: typeof x.agent === 'string' ? x.agent.slice(0, 100) : null,
      milestone: typeof x.milestone === 'string' ? x.milestone.slice(0, 120) : null,
      session: typeof x.session === 'number' ? x.session : 1,
      ...(Array.isArray(x.files) ? { files: x.files.filter((f): f is string => typeof f === 'string').slice(0, JOURNAL_LIMITS.files) } : {}),
    })
  }
  return out
}
