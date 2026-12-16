/**
 * Run supervision by rules: four things a person watching over Claude's shoulder would say once.
 *
 *   the same failure again and again     one command, failing with the same words three times (four when files changed between)
 *   waiting by asking                    one command, the same answer six times in a turn with nothing changed in between
 *   a step nobody moved                  a milestone under way for 45 minutes and 60 calls with no word about it
 *   finished without a check             a milestone completed over changed code, in a run whose checks did not run since
 *
 * Each is said once for its cause in a context, with the next batch of tool results: it starts no turn, asks no model, and
 * orders no check. At most eight in a context, so a run cannot be talked into a loop. What a check proves is that it ran and
 * how it ended, nothing more, and the words say no more.
 *
 * Pure: the Runtime feeds it what already happened and passes on what it says.
 */

import { fingerprint } from '../core/hash'
import { clean } from '../core/text'

export const SIGNAL_LIMITS = { fails: 3, failsAfterChange: 4, sameRuns: 6, stalledMs: 45 * 60_000, stalledCalls: 60, perContext: 8, commands: 60 } as const

export type Signal = {
  kind: 'repeat-fail' | 'repeat-run' | 'stalled' | 'unchecked'
  /** For the person, in the run's journal. */
  title: string
  detail: string | null
  /** For Claude, with its next tool results. */
  note: string
}

type Seen = { fails: number; failMark: string; editsAtFirstFail: number; runs: number; runMark: string; editsAtFirstRun: number; turn: number }

/** The same words but for what differs at every run: times, durations, process and memory numbers, colours. */
export function sameWords(output: string): string {
  const t = output
    .slice(-6_000)
    .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?\b/g, '<t>')
    .replace(/\b\d{4}-\d\d-\d\d\b/g, '<d>')
    .replace(/\b\d+(?:\.\d+)?\s?(?:ms|s|sec|seconds|min|m|MB|KB|GB|%)(?![a-z])/gi, '<n>')
    .replace(/\b0x[0-9a-f]+\b|\b[0-9a-f]{12,}\b/gi, '<x>')
    .replace(/\bpid[ :=]+\d+/gi, 'pid <n>')
    .replace(/\s+/g, ' ')
    .trim()
  return fingerprint(t)
}

const commandKey = (command: string): string => command.trim().replace(/\s+/g, ' ').slice(0, 400)

export class SignalWatch {
  private seen = new Map<string, Seen>()
  private said = new Set<string>()
  private edits = 0
  /** Code files changed since a check last ran. */
  private unchecked = new Set<string>()
  private hasChecks = false
  private step: { key: string; subject: string; since: number; calls: number } | null = null

  /** A fresh context: what was said before is not in it, and a command's past is another context's. */
  freshContext(): void {
    this.seen.clear()
    this.said.clear()
    if (this.step !== null) this.step = { ...this.step, calls: 0 }
  }

  /** Files a call changed (code only: notes and documents need no check). */
  changed(paths: readonly string[]): void {
    if (paths.length === 0) return
    this.edits += 1
    for (const p of paths) if (this.unchecked.size < 200) this.unchecked.add(p)
  }

  /** A command that ended. */
  ran(input: { command: string; isOk: boolean; output: string; isCheck: boolean; turn: number }): Signal | null {
    if (input.isCheck) {
      this.hasChecks = true
      this.unchecked.clear()
    }
    const key = commandKey(input.command)
    if (key === '') return null
    const mark = sameWords(input.output)
    const was = this.seen.get(key)
    const next: Seen = was ?? { fails: 0, failMark: '', editsAtFirstFail: this.edits, runs: 0, runMark: '', editsAtFirstRun: this.edits, turn: input.turn }
    if (input.isOk) {
      const isSame = was !== undefined && next.runMark === mark && next.editsAtFirstRun === this.edits && next.turn === input.turn
      this.keep(key, { ...next, fails: 0, failMark: '', runs: isSame ? next.runs + 1 : 1, runMark: mark, editsAtFirstRun: this.edits, turn: input.turn })
      if (isSame && next.runs + 1 >= SIGNAL_LIMITS.sameRuns) {
        const n = next.runs + 1
        return this.say(`runs:${key}`, {
          kind: 'repeat-run',
          title: `The same command ran ${n} times with the same answer`,
          detail: clean(key, 120),
          note: `You ran \`${clean(key, 160)}\` ${n} times in this turn with the same answer and nothing changed in between. If you are waiting for something, do not ask for it again and again: start it in the background, whose end is reported to you, or mark the milestone waiting with what it waits for and end the turn.`,
        })
      }
      return null
    }
    const isSame = next.failMark === mark
    const fails = isSame ? next.fails + 1 : 1
    const editsAtFirstFail = isSame ? next.editsAtFirstFail : this.edits
    this.keep(key, { ...next, fails, failMark: mark, editsAtFirstFail, runs: 0, runMark: '', turn: input.turn })
    const isChanged = editsAtFirstFail !== this.edits
    if (fails < (isChanged ? SIGNAL_LIMITS.failsAfterChange : SIGNAL_LIMITS.fails)) return null
    return this.say(`fails:${key}:${mark}`, {
      kind: 'repeat-fail',
      title: `The same command failed ${fails} times the same way`,
      detail: clean(key, 120),
      note: `\`${clean(key, 160)}\` failed ${fails} times with the same words${isChanged ? ', and the changes in between did not move it' : ' and nothing changed in between'}. Running it again will not tell you more: find out why it fails (read the whole message, look at what it needs), try another way, or tell the user what stands in the way.`,
    })
  }

  private keep(key: string, value: Seen): void {
    this.seen.delete(key)
    this.seen.set(key, value)
    if (this.seen.size > SIGNAL_LIMITS.commands) this.seen.delete(this.seen.keys().next().value as string)
  }

  /** The milestones as they stand after a change: the step under way starts anew; one completed over unchecked code is said. */
  planned(input: { current: { key: string; subject: string } | null; completed: readonly { key: string; subject: string }[]; now: number }): Signal | null {
    this.step = input.current === null ? null : { key: input.current.key, subject: input.current.subject, since: input.now, calls: 0 }
    const done = input.completed[0]
    if (done === undefined || !this.hasChecks || this.unchecked.size === 0) return null
    const n = this.unchecked.size
    const names = [...this.unchecked].slice(0, 3).map(p => p.split(/[\\/]/).pop() ?? p).join(', ')
    return this.say(`unchecked:${done.key}`, {
      kind: 'unchecked',
      title: `“${clean(done.subject, 80)}” was finished with no check since its last change`,
      detail: `${n === 1 ? '1 file' : `${n} files`} changed since a check ran: ${names}${n > 3 ? ', …' : ''}`,
      note: `You marked "${clean(done.subject, 100)}" completed, and no check ran since ${n === 1 ? 'a file' : `${n} files`} changed (${names}${n > 3 ? ', …' : ''}). If one of the project's checks covers that, run it now; if none does, go on.`,
    })
  }

  /** A call of the main conversation ended while a step is under way. */
  called(now: number): Signal | null {
    if (this.step === null) return null
    this.step.calls += 1
    const s = this.step
    if (s.calls < SIGNAL_LIMITS.stalledCalls || now - s.since < SIGNAL_LIMITS.stalledMs) return null
    return this.say(`stalled:${s.key}`, {
      kind: 'stalled',
      title: `“${clean(s.subject, 80)}” has been under way for ${Math.round((now - s.since) / 60_000)} minutes with no word about it`,
      detail: `${s.calls} calls since the milestones were last sent`,
      note: `"${clean(s.subject, 100)}" has been the milestone under way for ${Math.round((now - s.since) / 60_000)} minutes and ${s.calls} calls with no update, and the user follows the run by it. If it moved, send the milestones again with what you are doing now; if it waits for something, mark it so.`,
    })
  }

  private say(key: string, signal: Signal): Signal | null {
    if (this.said.has(key) || this.said.size >= SIGNAL_LIMITS.perContext) return null
    this.said.add(key)
    return signal
  }
}
