/**
 * Run checkpoints: how the run stood at a moment worth going back to. One is taken at every handoff that went through,
 * at a clear the person made, when a milestone is verified, and when they ask for one.
 *
 * A checkpoint is a record, not a copy. It says which milestones were done and what they stood on, where the notes
 * were, the commit and how many files were uncommitted, what was open and what ran. Nothing here can put a file back:
 * a continuation from a checkpoint is a prompt that says what differs now, and asks before anything destructive.
 *
 * Kept with the run (`run.checkpoints`), so they outlive a context, a reload and a restart. Pure: the Runtime gathers.
 */

import * as fmt from '../core/format'
import { clean } from '../core/text'

export type CheckpointKind = 'handoff' | 'cleared' | 'milestone' | 'manual'

export type RunCheckpoint = {
  /** "C-3", counted within the run. */
  id: string
  at: number
  kind: CheckpointKind
  /** What it marks, in words ("“Fix the renderer” verified", "Handoff at 702k tokens"). */
  why: string
  session: number
  sessionId: string | null
  objective: string | null
  done: number
  total: number
  /** The milestones as they stood: the open ones, and the last of the done ones. */
  milestones: { subject: string; status: string }[]
  evidence: { verified: number; stale: string[] }
  notes: { path: string; state: string; mtimeMs: number | null } | null
  git: { head: string | null; branch: string | null; dirty: number | null } | null
  open: { decisions: string[]; queued: number; watchers: number }
  running: { id: string; description: string; isService: boolean }[]
  setup: { profile: string; pack: string | null; staged: string[] }
  /** The context's size then. */
  tokens: number | null
}

export type CheckpointInput = Omit<RunCheckpoint, 'id'>

export const CHECKPOINT_LIMITS = { kept: 12, keptEnded: 4, milestones: 24, doneShown: 8, words: 110 } as const

/** Milestones verified this close together are one moment. */
const SAME_MOMENT_MS = 90_000

const numberOf = (id: string): number => Number(/^C-(\d+)$/.exec(id)?.[1] ?? 0)

/** The plan cut to what a checkpoint keeps: what was still open, then the latest done. */
export function milestonesKept(tasks: readonly { subject: string; status: string }[]): { subject: string; status: string }[] {
  const short = (t: { subject: string; status: string }) => ({ subject: clean(t.subject, CHECKPOINT_LIMITS.words), status: t.status })
  const done = tasks.filter(t => t.status === 'completed').slice(-CHECKPOINT_LIMITS.doneShown)
  const open = tasks.filter(t => t.status !== 'completed').slice(0, CHECKPOINT_LIMITS.milestones - done.length)
  return [...done, ...open].map(short)
}

/** The list with one more. Milestones verified together make one; past the limit, the oldest milestone's goes before a handoff's. */
export function addCheckpoint(list: readonly RunCheckpoint[], input: CheckpointInput): RunCheckpoint[] {
  const last = list.at(-1)
  const next = Math.max(0, ...list.map(c => numberOf(c.id))) + 1
  if (last !== undefined && input.kind === 'milestone' && last.kind === 'milestone' && last.session === input.session && input.at - last.at < SAME_MOMENT_MS) {
    const why = last.why === input.why ? input.why : clean(`${last.why}; ${input.why}`, CHECKPOINT_LIMITS.words * 2)
    return [...list.slice(0, -1), { ...input, id: last.id, why }]
  }
  return cut([...list, { ...input, id: `C-${next}` }], CHECKPOINT_LIMITS.kept)
}

function cut(list: RunCheckpoint[], max: number): RunCheckpoint[] {
  const out = [...list]
  while (out.length > max) {
    // The newest is never the one to go.
    const i = out.findIndex((c, n) => c.kind === 'milestone' && n < out.length - 1)
    out.splice(i >= 0 ? i : 0, 1)
  }
  return out
}

/** What an ended run keeps of them. */
export const keptOfEnded = (list: readonly RunCheckpoint[]): RunCheckpoint[] => cut([...list], CHECKPOINT_LIMITS.keptEnded)

/** The workspace and the run as they are now, to set beside a checkpoint. */
export type CheckpointNow = {
  head: string | null
  branch: string | null
  dirty: number | null
  notesMtimeMs: number | null
  done: number
  total: number
  stale: readonly string[]
  runningIds: readonly string[]
}

const commit = (head: string | null): string => (head === null ? 'no commit' : head.slice(0, 8))

/** What differs between a checkpoint and now, each in a line; empty when nothing Project Sentinel can see moved. */
export function differences(c: RunCheckpoint, now: CheckpointNow): string[] {
  const out: string[] = []
  if (c.git !== null) {
    if (c.git.branch !== now.branch && (c.git.branch !== null || now.branch !== null)) out.push(`The branch is ${now.branch ?? 'detached'} now; it was ${c.git.branch ?? 'detached'}`)
    if (c.git.head !== now.head) out.push(`HEAD moved from ${commit(c.git.head)} to ${commit(now.head)}`)
    if (c.git.dirty !== null && now.dirty !== null && c.git.dirty !== now.dirty) out.push(`${fmt.plural(now.dirty, 'uncommitted file')} now; ${c.git.dirty} then`)
  }
  if (c.notes !== null && c.notes.mtimeMs !== null) {
    if (now.notesMtimeMs === null) out.push('The handoff notes are no longer there')
    else if (Math.abs(now.notesMtimeMs - c.notes.mtimeMs) > 2000) out.push(`The handoff notes were written again at ${fmt.clock(now.notesMtimeMs)}`)
  }
  if (now.done !== c.done || now.total !== c.total) out.push(`${now.done} of ${now.total} milestones are done now; ${c.done} of ${c.total} then`)
  const went = c.running.filter(r => !now.runningIds.includes(r.id))
  if (went.length > 0) out.push(`No longer running: ${went.map(r => r.description).join('; ')}`)
  const stale = now.stale.filter(s => !c.evidence.stale.includes(s))
  if (stale.length > 0) out.push(`Verified then, changed since: ${stale.join('; ')}`)
  return out
}

const STATUS_WORDS: Record<string, string> = { in_progress: 'in progress', verifying: 'being verified', waiting: 'waiting', blocked: 'blocked', pending: 'not started' }

/**
 * The prompt that continues from a checkpoint: what held then, what differs now, and that the files are as they are.
 * The person sends it, edits it or drops it.
 */
export function continuationText(c: RunCheckpoint, differs: readonly string[], runNumber: number | null): string {
  const done = c.milestones.filter(m => m.status === 'completed').map(m => m.subject)
  const open = c.milestones.filter(m => m.status !== 'completed').map(m => `${m.subject} (${STATUS_WORDS[m.status] ?? m.status.replace('_', ' ')})`)
  return [
    `Continue${runNumber === null ? '' : ` run ${runNumber}`} from checkpoint ${c.id}, taken ${fmt.clock(c.at)} in session ${c.session}: ${c.why}.`,
    ...(c.objective === null ? [] : [`Objective: ${c.objective}`]),
    `Done then (${c.done} of ${c.total}): ${done.length === 0 ? 'nothing yet' : done.join('; ')}.`,
    ...(open.length === 0 ? [] : [`Open then: ${open.join('; ')}.`]),
    ...(c.notes === null ? [] : [`Handoff notes: ${c.notes.path}.`]),
    ...(c.open.decisions.length === 0 ? [] : [`Decisions open then: ${c.open.decisions.join('; ')}.`]),
    differs.length === 0 ? 'Nothing Project Sentinel can see has changed in the workspace since.' : `Since then: ${differs.join('. ')}.`,
    'The files are as they are now: nothing was rolled back. Look at what differs before you build on it, and ask me before any reset, checkout or deletion.',
  ].join('\n')
}

/** How Claude Code itself opens the conversation a checkpoint was taken in. */
export const resumeCommand = (c: RunCheckpoint): string | null => (c.sessionId === null ? null : `claude --resume ${c.sessionId}`)

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const KINDS: readonly CheckpointKind[] = ['handoff', 'cleared', 'milestone', 'manual']

/** The list as the run keeps it, validated: an entry that does not read is dropped. */
export function checkpointsOf(raw: unknown): RunCheckpoint[] {
  if (!Array.isArray(raw)) return []
  const text = (v: unknown, max: number = CHECKPOINT_LIMITS.words): string | null => (typeof v === 'string' && v !== '' ? v.slice(0, max) : null)
  const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  const list = (v: unknown, max: number): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map(x => x.slice(0, CHECKPOINT_LIMITS.words)).slice(0, max) : [])
  const out: RunCheckpoint[] = []
  for (const r of raw.slice(-CHECKPOINT_LIMITS.kept)) {
    if (!isRecord(r)) continue
    const at = num(r.at)
    const kind = KINDS.find(k => k === r.kind)
    if (typeof r.id !== 'string' || numberOf(r.id) === 0 || at === null || kind === undefined) continue
    const ev = isRecord(r.evidence) ? r.evidence : {}
    const open = isRecord(r.open) ? r.open : {}
    const setup = isRecord(r.setup) ? r.setup : {}
    out.push({
      id: r.id,
      at,
      kind,
      why: text(r.why, 240) ?? 'a checkpoint',
      session: num(r.session) ?? 1,
      sessionId: text(r.sessionId, 80),
      objective: text(r.objective, 200),
      done: num(r.done) ?? 0,
      total: num(r.total) ?? 0,
      milestones: (Array.isArray(r.milestones) ? r.milestones : [])
        .filter(isRecord)
        .map(m => ({ subject: text(m.subject) ?? '', status: text(m.status, 20) ?? 'pending' }))
        .filter(m => m.subject !== '')
        .slice(0, CHECKPOINT_LIMITS.milestones),
      evidence: { verified: num(ev.verified) ?? 0, stale: list(ev.stale, 8) },
      notes: isRecord(r.notes) && typeof r.notes.path === 'string' ? { path: r.notes.path.slice(0, 400), state: text(r.notes.state, 30) ?? 'unknown', mtimeMs: num(r.notes.mtimeMs) } : null,
      git: isRecord(r.git) ? { head: text(r.git.head, 64), branch: text(r.git.branch), dirty: num(r.git.dirty) } : null,
      open: { decisions: list(open.decisions, 5), queued: num(open.queued) ?? 0, watchers: num(open.watchers) ?? 0 },
      running: (Array.isArray(r.running) ? r.running : [])
        .filter(isRecord)
        .map(x => ({ id: text(x.id, 60) ?? '', description: text(x.description) ?? '', isService: x.isService === true }))
        .filter(x => x.id !== '')
        .slice(0, 8),
      setup: { profile: text(setup.profile, 60) ?? 'normal', pack: text(setup.pack, 40), staged: list(setup.staged, 8) },
      tokens: num(r.tokens),
    })
  }
  return out
}
