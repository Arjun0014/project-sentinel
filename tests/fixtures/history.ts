import { type ContextEntry, type Counts, type ProjectHistory, type Stats, addStats, dayOf, emptyCounts, emptyStats, packProject, projectKey, sumStats } from '../../hooks/features/history'
import type { Incident } from '../../hooks/features/incidents'

/**
 * A synthetic record of work, as the store would hold it: five days, two runs, a saw of contexts, one unexplained
 * rebuild. Nothing in it was measured; tests and the Desktop preview draw it, and say so.
 */

const DAY = 86_400_000
const HOUR = 3_600_000

export const stats = (c: Partial<Counts>, rest: Partial<Omit<Stats, 'c'>> = {}): Stats => ({ ...emptyStats(), ...rest, c: { ...emptyCounts(), ...c } })

type Shape = { id: string; run: number; index: number; startedAt: number; hours: number; from: number; to: number; end: string | null; stats: Stats }

function context(x: Shape): ContextEntry {
  const minutes = Math.round(x.hours * 60)
  const steps = 12
  // A climb with a step in it: two thirds of the way, a large read.
  const growth = Array.from({ length: steps }, (_, i): [number, number] => [Math.round((minutes * i) / (steps - 1)), Math.round((x.from + ((x.to - x.from) * (i + (i > 7 ? 1.6 : 0))) / (steps - 1 + 1.6)) / 1000)])
  return { id: x.id, runId: `r${x.run}`, run: x.run, index: x.index, startedAt: x.startedAt, endedAt: x.end === null ? null : x.startedAt + x.hours * HOUR, start: x.index === 1 ? 'startup' : 'handoff', end: x.end, model: 'claude-opus-5-5', window: 1_000_000, baseline: x.from, peak: x.to, last: x.to, growth, stats: x.stats }
}

const work = (over: Partial<Counts>): Partial<Counts> => ({ contexts: 1, requests: 210, read: 92_000_000, written: 1_900_000, uncached: 4_000, output: 260_000, inits: 1, initTokens: 46_000, usd: 61.4, turns: 14, milestones: 3, tools: 340, toolsFailed: 22, checksPassed: 11, checksFailed: 4, agents: 2, notes: 9, noteChars: 4_200, hookCalls: 2_100, hookMs: 1_900, loadSamples: 180, cpuSum: 6_900, ramSum: 14_800, maxCpu: 96, maxRam: 93, ...over })

/** The project's record, `packed` as stored and whole. `sessionId`: the context under way. */
export function projectRecord(now: number, sessionId: string, root = '/work'): { key: string; packed: unknown; record: ProjectHistory } {
  const tallies = (big: boolean): Partial<Omit<Stats, 'c'>> => ({
    causes: { expired: { n: 2, tokens: 410_000 }, model: { n: 1, tokens: 180_000 }, ...(big ? { unexplained: { n: 1, tokens: 844_000 }, 'tool-load': { n: 2, tokens: 365_000 } } : {}) },
    models: { 'opus-5-5': { n: 205, tokens: 93_000_000 }, 'fable-5-2': { n: 12, tokens: 2_400_000 } },
    extensions: { 'mcp:context7': { n: 18, tokens: 0 }, 'mcp:claude-in-chrome': { n: 41, tokens: 0 }, 'skill:dataviz': { n: 2, tokens: 0 }, 'skill:browse': { n: 6, tokens: 0 } },
  })
  const contexts = [
    context({ id: 'c1', run: 174, index: 1, startedAt: now - 3 * DAY, hours: 5, from: 44_000, to: 702_000, end: 'handoff', stats: stats(work({ handoffs: 1, rebuilds: 3, rebuiltTokens: 590_000 }), tallies(false)) }),
    context({ id: 'c2', run: 174, index: 2, startedAt: now - 2 * DAY, hours: 3.4, from: 51_000, to: 655_000, end: 'clear', stats: stats(work({ usd: 48.2, milestones: 2, agentsFailed: 1 })) }),
    context({ id: 'c3', run: 175, index: 1, startedAt: now - 14 * HOUR, hours: 6.2, from: 46_000, to: 861_000, end: 'handoff', stats: stats(work({ handoffs: 1, rebuilds: 6, rebuiltTokens: 1_799_000, usd: 96.1 }), tallies(true)) }),
    context({ id: 'c4', run: 175, index: 2, startedAt: now - 7 * HOUR, hours: 4.1, from: 52_000, to: 707_000, end: 'handoff', stats: stats(work({ handoffs: 1, refreshes: 4, refreshHits: 4, refreshRead: 2_300_000, auxCalls: 2 })) }),
    context({ id: sessionId, run: 175, index: 3, startedAt: now - 2.5 * HOUR, hours: 2.5, from: 49_000, to: 412_000, end: null, stats: stats(work({ requests: 96, usd: 22.8, milestones: 1 })) }),
  ]
  const days: Record<string, Stats> = {}
  for (const c of contexts) days[dayOf(c.startedAt)] = addStats(days[dayOf(c.startedAt)] ?? emptyStats(), c.stats)
  const record: ProjectHistory = { v: 1, key: projectKey(root), label: 'work', since: now - 3 * DAY, updatedAt: now - 60_000, total: sumStats(contexts.map(c => c.stats)), days, contexts, batches: [] }
  return { key: record.key, packed: packProject(record), record }
}

/** The 844k rebuild as an incident, its evidence as the evidence module words it, and one failed handoff already seen. */
export function incidentList(now: number, project: string): Incident[] {
  const where = { project, projectLabel: 'work', runId: 'r175', run: 175, session: 1, sessionId: 'c3' }
  return [
    {
      id: 'cache-c3-1',
      kind: 'cache',
      at: now - 11 * HOUR,
      severity: 'critical',
      title: '844k-token cache rebuild',
      status: 'open',
      ackAt: null,
      where,
      verdict: {
        level: 'suspected',
        headline: 'The request was the same; a new sign-in minutes before it is the likeliest cause.',
        causes: [{ id: 'sign-in', level: 'suspected', text: 'Claude Code’s saved sign-in changed 9 minutes before', source: 'timing' }],
        ruledOut: ['The model, the effort, the tools and the system prompt were the same', 'The cache had 52 minutes left'],
        unknown: ['Whether the provider dropped the cache by itself'],
        advice: 'Sign in again between contexts rather than during one.',
        sources: ['the request record', 'timing'],
      },
      timeline: [
        { at: now - 11 * HOUR - 540_000, text: 'Claude Code’s saved sign-in changed' },
        { at: now - 11 * HOUR - 24_000, text: 'A background task ended (completed)' },
      ],
      cache: { model: 'claude-opus-5-5', effort: 'xhigh', ttl: '1h', gapMs: 26_000, prefix: 844_000, read: 0, written: 845_200, rebuilt: 844_000, usd: 8.44, cause: 'unexplained' },
      detail: null,
    },
    { id: 'handoff-c1-1', kind: 'handoff', at: now - 2.9 * DAY, severity: 'warn', title: 'A handoff stopped', status: 'acknowledged', ackAt: now - 2.8 * DAY, where: { ...where, runId: 'r174', run: 174, sessionId: 'c1' }, verdict: null, timeline: [], cache: null, detail: 'The notes were not written' },
  ]
}
