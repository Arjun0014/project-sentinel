/**
 * The run's journal, kept with the run (features/journal.ts groups and filters it). The Runtime reports what happened;
 * this adds where it belongs: the session, and the milestone under way.
 */

import * as Chain from '../features/chain'
import * as J from '../features/journal'
import type { Runtime } from './runtime'

/** At most this many entries are handed to the panel at once. */
const SHOWN = 40

type Entry = Pick<J.JournalEntry, 'type'> & Partial<Pick<J.JournalEntry, 'title' | 'detail' | 'outcome' | 'agent' | 'milestone' | 'files' | 'at'>>

export class Journal {
  constructor(private readonly rt: Runtime) {}

  list(): J.JournalEntry[] {
    return this.rt.run?.journal ?? []
  }

  add(e: Entry): void {
    const rt = this.rt
    if (rt.run === null) return
    const entry: J.JournalInput = {
      at: e.at ?? Date.now(),
      type: e.type,
      outcome: e.outcome ?? 'none',
      title: e.title ?? '',
      detail: e.detail ?? null,
      agent: e.agent ?? null,
      milestone: e.milestone === undefined ? (rt.progress().current?.subject ?? null) : e.milestone,
      session: Chain.currentSession(rt.run)?.index ?? 1,
      ...(e.files === undefined ? {} : { files: e.files }),
    }
    rt.run = { ...rt.run, journal: J.withEntry(this.list(), entry) }
    rt.persistRun()
    rt.publisher.mark('runtime')
  }

  view(): { entries: J.JournalEntry[]; total: number; more: number; query: J.JournalQuery; agents: string[]; milestones: string[]; session: number } {
    const rt = this.rt
    const all = this.list()
    const session = rt.run === null ? 1 : (Chain.currentSession(rt.run)?.index ?? 1)
    const query = rt.ui.runtime.query
    const found = J.selectEntries(all, query, session)
    const names = (of: (e: J.JournalEntry) => string | null): string[] => [...new Set(all.map(of).filter((x): x is string => x !== null))].slice(-12)
    return { entries: found.slice(0, SHOWN), total: all.length, more: Math.max(0, found.length - SHOWN), query, agents: names(e => e.agent), milestones: names(e => e.milestone), session }
  }
}
