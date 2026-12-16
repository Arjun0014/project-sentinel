/**
 * Takes the run's checkpoints and works with them (features/checkpoints.ts): what is gathered at the moment, how the
 * workspace differs from it later, and the prompt that goes on from it. Git is only read; no file is put back.
 */

import type { CheckpointView } from '../../types'
import type { RenderSurface } from 'claude-code'
import * as fmt from '../core/format'
import { clean } from '../core/text'
import * as Chain from '../features/chain'
import * as C from '../features/checkpoints'
import { runningOf } from '../features/dependencies'
import { parseStatus } from '../features/git'
import { isDecisionOpen, isQueueOpen, isWatcherOpen } from '../features/ops'
import type { Runtime } from './runtime'

export class Checkpoints {
  /** The one being looked at, and what differs now; `differs` null while the workspace is read. */
  private open: { id: string; differs: string[] | null } | null = null

  constructor(private readonly rt: Runtime) {}

  list(): C.RunCheckpoint[] {
    return this.rt.run?.checkpoints ?? []
  }

  find(words: string): C.RunCheckpoint | null {
    const id = /^(?:c-?)?(\d+)$/i.exec(words.trim())?.[1]
    return id === undefined ? null : (this.list().find(c => c.id === `C-${id}`) ?? null)
  }

  /**
   * Records how the run stands. What only memory knows is read at once, so a boundary that follows cannot change it;
   * the commit and the notes' time are added a moment later.
   */
  async take(kind: C.CheckpointKind, why: string): Promise<C.RunCheckpoint | null> {
    const rt = this.rt
    const run = rt.run
    if (run === null) return null
    const session = Chain.currentSession(run)
    const tasks = rt.plan().tasks
    const progress = rt.progress()
    const ops = rt.ops.current()
    const input: C.CheckpointInput = {
      at: Date.now(),
      kind,
      why: clean(why, 160),
      session: session?.index ?? 1,
      sessionId: session?.id ?? rt.sessionId,
      objective: run.objective ?? null,
      done: progress.done,
      total: progress.total,
      milestones: C.milestonesKept(tasks),
      evidence: { verified: rt.evidence().snapshots.filter(s => s.status !== 'stale').length, stale: rt.staleEvidence().map(s => s.subject).slice(0, 8) },
      notes: null,
      git: null,
      open: { decisions: ops.decisions.filter(isDecisionOpen).map(d => clean(d.question, 100)).slice(0, 5), queued: ops.queue.filter(isQueueOpen).length, watchers: ops.watchers.filter(isWatcherOpen).length },
      running: rt.services
        .taskRows()
        .filter(t => t.endedAt === null)
        .slice(0, 8)
        .map(t => ({ id: t.id, description: clean(t.description, 80), isService: t.class === 'persistent' })),
      setup: { profile: rt.settings.profile, pack: rt.extensions.desired.pack, staged: [...(rt.changes.staged?.items.map(i => i.label) ?? []), ...rt.extensions.pending().map(i => `${i.label} ${i.to.toLowerCase()}`)].slice(0, 8) },
      tokens: rt.usage.tokens ?? null,
    }
    const verdict = rt.notesVerdict
    const notesPath = rt.notesPathForFresh()
    const [git, mtimeMs] = await Promise.all([this.git(), this.notesTime(notesPath)])
    if (rt.run === null || rt.run.id !== run.id) return null
    const done: C.CheckpointInput = { ...input, git, notes: mtimeMs === null ? null : { path: notesPath, state: verdict?.state ?? 'not checked', mtimeMs } }
    rt.run = { ...rt.run, checkpoints: C.addCheckpoint(rt.run.checkpoints ?? [], done) }
    rt.persistRun()
    rt.publisher.mark('chain')
    const made = rt.run.checkpoints!.at(-1)!
    rt.trace(`checkpoint: ${made.id} (${kind}) ${made.why}${git?.head == null ? '' : ` at ${git.head.slice(0, 8)}`}`)
    return made
  }

  private async git(): Promise<C.RunCheckpoint['git']> {
    const host = this.rt.host
    if (host === null) return null
    const head = await this.rt.gitHeadOf()
    if (head === null) return null
    const status = await host.gitStatus().catch(() => null)
    const state = status === null || status.exitCode !== 0 ? null : parseStatus(status.stdout)
    return { head, branch: state?.branch ?? null, dirty: state === null ? null : state.changed + state.untracked }
  }

  private async notesTime(path: string): Promise<number | null> {
    const stat = (await this.rt.host?.stat(path, false).catch(() => null)) ?? null
    return stat === null || stat.kind !== 'file' ? null : stat.mtimeMs
  }

  /** How the workspace and the run stand now, against a checkpoint. */
  private async differs(c: C.RunCheckpoint): Promise<string[]> {
    const rt = this.rt
    const [git, notesMtimeMs] = await Promise.all([this.git(), c.notes === null ? null : this.notesTime(c.notes.path)])
    const progress = rt.progress()
    return C.differences(c, {
      head: git?.head ?? null,
      branch: git?.branch ?? null,
      dirty: git?.dirty ?? null,
      notesMtimeMs,
      done: progress.done,
      total: progress.total,
      stale: rt.staleEvidence().map(s => s.subject),
      runningIds: [...rt.services.taskRows().filter(t => t.endedAt === null).map(t => t.id), ...runningOf(rt.run?.dependencies ?? []).map(d => d.id)],
    })
  }

  /** Opens one to look at (or closes it): what differs now is read then. */
  async look(id: string | null): Promise<void> {
    const c = id === null || this.open?.id === id ? null : this.find(id)
    this.open = c === null ? null : { id: c.id, differs: null }
    this.rt.publisher.mark('chain')
    if (c === null) return
    const differs = await this.differs(c)
    if (this.open?.id === c.id) this.open = { id: c.id, differs }
    this.rt.publisher.mark('chain')
  }

  /** The prompt that goes on from a checkpoint, put in the prompt box for the person to send; copied where there is no box. */
  async prepare(id: string, surface?: RenderSurface): Promise<string> {
    const host = this.rt.host
    const c = this.find(id)
    if (host === null || c === null) return `There is no checkpoint ${id} in this run.`
    const text = C.continuationText(c, await this.differs(c), this.rt.run?.number ?? null)
    const draft = await host.readPrompt().catch(() => ({ text: '' }))
    if (draft.text.trim() === '') {
      const filled = await host.fillPrompt(text).catch(() => ({ isFilled: false }))
      if (filled.isFilled) return `${c.id} is in the prompt box: read it, then send it. No file was changed.`
    }
    if (await host.copy(text, surface).catch(() => false)) return `${c.id}’s prompt is copied${draft.text.trim() === '' ? '' : ' (the prompt box has your draft)'}: paste it to continue from there. No file was changed.`
    return text
  }

  /** A checkpoint in words, for `/cr checkpoint C-3`. */
  async text(c: C.RunCheckpoint): Promise<string> {
    const differs = await this.differs(c)
    const mark: Record<string, string> = { completed: '✓', in_progress: '▸', verifying: '◌', waiting: '◷', blocked: '■' }
    const resume = C.resumeCommand(c)
    return [
      `${c.id} · ${fmt.when(c.at, Date.now())} · session ${c.session} · ${c.why}`,
      ...(c.objective === null ? [] : [`Objective   ${c.objective}`]),
      `Milestones  ${c.done} of ${c.total} done`,
      ...c.milestones.map(m => `  ${mark[m.status] ?? '·'} ${m.subject}`),
      ...(c.git === null ? [] : [`Git         ${c.git.branch ?? 'detached'} at ${c.git.head?.slice(0, 8) ?? '?'}${c.git.dirty === null ? '' : ` · ${fmt.plural(c.git.dirty, 'uncommitted file')}`}`]),
      ...(c.notes === null ? [] : [`Notes       ${c.notes.path}`]),
      ...(c.running.length === 0 ? [] : [`Running     ${c.running.map(r => r.description).join('; ')}`]),
      differs.length === 0 ? 'Since then  nothing Project Sentinel can see has changed' : `Since then  ${differs.join('; ')}`,
      `Continue from it: /cr checkpoint ${c.id} continue (a prompt to send; no file is changed)${resume === null ? '' : `. The conversation itself: ${resume}`}`,
    ].join('\n')
  }

  view(): CheckpointView[] {
    const open = this.open
    return [...this.list()].reverse().map(c => ({
      id: c.id,
      at: c.at,
      kind: c.kind,
      why: c.why,
      session: c.session,
      done: c.done,
      total: c.total,
      detail:
        open?.id !== c.id
          ? null
          : {
              objective: c.objective,
              milestones: c.milestones,
              git: c.git === null ? null : `${c.git.branch ?? 'detached'} at ${c.git.head?.slice(0, 8) ?? '?'}${c.git.dirty === null ? '' : ` · ${fmt.plural(c.git.dirty, 'uncommitted file')}`}`,
              notes: c.notes?.path ?? null,
              open: [...c.open.decisions.map(d => `Decision: ${d}`), ...(c.open.queued > 0 ? [fmt.plural(c.open.queued, 'queued item')] : []), ...(c.open.watchers > 0 ? [fmt.plural(c.open.watchers, 'watcher')] : [])],
              running: c.running.map(r => r.description),
              differs: open.differs,
              resume: C.resumeCommand(c),
            },
    }))
  }
}
