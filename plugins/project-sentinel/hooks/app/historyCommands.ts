/**
 * `/cr incidents`, `/cr ack` and `/cr history`: Analytics & History in words, for a terminal, a headless run or a
 * remote session. The same figures as Context → Analytics, from the same view.
 */

import type { HistoryScope, HistoryView, IncidentView } from '../../types'
import * as fmt from '../core/format'
import { gapWords } from '../features/incidents'
import { verdictLines } from '../features/rebuild'
import type { Runtime } from './runtime'
import { historyOf } from './views'

const SCOPE_WORDS: Record<HistoryScope, string> = { context: 'this context', run: 'this run', project: 'this project', all: 'every project' }

const STATUS_WORDS: Record<IncidentView['status'], string> = { open: 'open', noted: 'noted', acknowledged: 'seen' }

/** Where an incident happened, in a few words ("run 171, session 13"). */
export function whereWords(i: IncidentView, isElsewhere: boolean): string {
  const at = i.where.run === null ? '' : `run ${i.where.run}, session ${i.where.session}`
  return [isElsewhere ? i.where.projectLabel : '', at].filter(Boolean).join(' · ')
}

/** One incident in full: what happened, the evidence, what came beside it. */
export function incidentText(i: IncidentView, now: number): string {
  const c = i.cache
  const facts =
    c === null
      ? []
      : [
          `  Cached ${fmt.tokens(c.prefix)} · read ${fmt.tokens(c.read)} · written again ${fmt.tokens(c.rebuilt)}${c.usd === null ? '' : ` (about ${fmt.cost(c.usd)} at Claude Code’s own price)`}`,
          `  ${[c.model, c.effort === null ? null : `effort ${c.effort}`, c.ttl === null ? null : `${c.ttl === '1h' ? '1-hour' : '5-minute'} cache`, gapWords(c, fmt.duration)].filter(Boolean).join(' · ')}`,
        ]
  return [
    `${i.title} · ${fmt.when(i.at, now)} · ${whereWords(i, true)} · ${STATUS_WORDS[i.status]}`,
    ...facts,
    ...(i.detail === null ? [] : [`  ${i.detail}`]),
    ...(i.verdict === null ? [] : verdictLines(i.verdict).map(l => `  ${l}`)),
    ...(i.timeline.length === 0 ? [] : ['  Around it:', ...i.timeline.map(t => `    ${fmt.clockSeconds(t.at)}  ${t.text}`)]),
  ].join('\n')
}

function incidentsText(rt: Runtime, isAll: boolean): string {
  const now = rt.clock()
  const key = rt.historian.key()
  const list = rt.historian.incidents.filter(i => isAll || i.where.project === key).slice(0, 12)
  if (list.length === 0) return `No incidents recorded${isAll ? '' : ' in this project'}. Project Sentinel records them from 2.0 on; earlier ones are not available.`
  const lines = list.map((i, n) => `  ${String(n + 1).padStart(2)}. ${i.status === 'open' ? '▲' : ' '} ${fmt.when(i.at, now).padEnd(13)} ${i.title}${i.verdict === null ? '' : ` · ${i.verdict.headline}`}${isAll ? ` (${i.where.projectLabel})` : ''}`)
  return [`Incidents${isAll ? ' on this machine' : ''}, newest first (▲ not seen to yet)`, ...lines, 'One in full: /cr incidents <number> · seen: /cr ack [number|all] · every project: /cr incidents all'].join('\n')
}

/** A scope's figures in a few lines; what was not recorded is said to be. */
export function historyText(v: HistoryView, now: number): string {
  if (!v.isOn) return 'Analytics is off: nothing is counted (incidents are still kept). Turn it on with /cr history on.'
  const t = v.totals
  if (t === null || v.since === null) return `Nothing recorded for ${SCOPE_WORDS[v.scope]} yet. What happened before recording began is not available.`
  const prompt = t.read + t.written + t.uncached
  const lines: [string, string][] = [
    ['Recorded since', fmt.when(v.since, now)],
    ['Contexts', `${t.contexts} · ${fmt.plural(t.turns, 'turn')} · ${fmt.plural(t.handoffs, 'handoff')}${t.handoffsFailed > 0 ? ` (${t.handoffsFailed} stopped)` : ''} · ${fmt.plural(t.compactions, 'compaction')}`],
    ['Requests', `${t.requests} · ${fmt.tokens(prompt)} tokens sent, ${fmt.tokens(t.output)} answered`],
    ['Cache', `${v.hitRatio === null ? '—' : `${Math.round(v.hitRatio * 100)}% read from it`} · ${fmt.tokens(t.initTokens)} to begin ${fmt.plural(t.inits, 'context')}`],
    ['Rebuilds', t.rebuilds === 0 ? 'none' : `${t.rebuilds}, ${fmt.tokens(t.rebuiltTokens)} tokens written again · ${v.unexpected.n === 0 ? 'none unexpected' : `${v.unexpected.n} unexpected (${fmt.tokens(v.unexpected.tokens)})`}`],
    ...v.causes.slice(0, 6).map((c): [string, string] => ['', `${c.n}× ${c.label}: ${fmt.tokens(c.tokens)}`]),
    ['Keep warm', t.refreshes === 0 ? 'no refresh' : `${fmt.plural(t.refreshes, 'refresh', 'refreshes')}, ${t.refreshHits} read the cache`],
    ['Cost', `${fmt.cost(t.usd)} (Claude Code’s estimate)`],
    ['Work', `${fmt.plural(t.milestones, 'milestone')} · checks ${t.checksPassed} passed, ${t.checksFailed} failed · ${fmt.plural(t.agents, 'agent')} · ${fmt.plural(t.tools, 'tool call')}${t.toolsFailed > 0 ? ` (${t.toolsFailed} failed or refused)` : ''}`],
    ['Sentinel itself', `${fmt.plural(t.auxCalls, 'model call')} · ${fmt.plural(t.notes, 'note')} to Claude (${fmt.tokens(t.noteChars)} characters)${t.hookCalls === 0 ? '' : ` · ${(t.hookMs / t.hookCalls).toFixed(1)} ms per hook`}`],
  ]
  return [`◆ History of ${SCOPE_WORDS[v.scope]}`, ...lines.map(([a, b]) => `${a.padEnd(17)}${b}`), ...v.observations.map(o => `· ${o.text}${o.advice === null ? '' : `. ${o.advice}`}`)].join('\n')
}

/** `/cr incidents`, `/cr ack`, `/cr history`: null for any other command. */
export async function historyCommand(rt: Runtime, words: readonly string[]): Promise<{ text: string } | null> {
  const [verb, a1, a2] = words
  const h = rt.historian
  const key = h.key()
  if (verb === 'incidents' || verb === 'incident') {
    if (a1 === undefined || a1 === 'all' || a1 === 'list') {
      if (a1 === 'all') await h.loadAll(true)
      return { text: incidentsText(rt, a1 === 'all') }
    }
    const n = Number(a1)
    const found = h.incidents.filter(i => i.where.project === key)[n - 1]
    return { text: !Number.isInteger(n) || found === undefined ? `No incident ${a1} here. /cr incidents lists them.` : incidentText(found, rt.clock()) }
  }
  if (verb === 'ack' || verb === 'acknowledge') {
    const open = h.openHere()
    if (open.length === 0) return { text: 'No incident here waits to be seen to.' }
    const target = a1 === undefined || a1 === 'all' ? open : [h.incidents.filter(i => i.where.project === key)[Number(a1) - 1]].filter(i => i !== undefined)
    if (target.length === 0) return { text: `No incident ${a1 ?? ''} here. /cr incidents lists them.` }
    for (const i of target) h.acknowledge(i.id)
    return { text: `Seen: ${target.map(i => i.title).join('; ')}. ${target.length === 1 ? 'It stays' : 'They stay'} in the list.` }
  }
  if (verb !== 'history' && verb !== 'analytics') return null
  if (a1 === 'on' || a1 === 'off') {
    rt.update(s => void (s.analytics.enabled = a1 === 'on'))
    return { text: a1 === 'on' ? 'Analytics on: counts are kept on this machine, from now.' : 'Analytics off: nothing is counted from now. What was recorded stays until you forget it; incidents are still kept.' }
  }
  if (a1 === 'keep') {
    const n = Number((a2 ?? '').replace(/d(ays?)?$/, ''))
    if (!Number.isFinite(n) || n < 7 || n > 400) return { text: 'Usage: /cr history keep <7–400> (days)' }
    rt.update(s => void (s.analytics.keepDays = Math.round(n)))
    return { text: `Daily counts and contexts are kept ${rt.settings.analytics.keepDays} days; the totals keep counting them.` }
  }
  if (a1 === 'export') {
    const done = await h.exportFile(a2 === 'all' ? 'all' : 'project')
    return { text: 'path' in done ? `Saved ${done.path} (counts and incident evidence; no prompts, replies or file contents).` : `Not saved: ${done.error}.` }
  }
  if (a1 === 'forget') {
    const isAll = a2 === 'all'
    if (!words.includes('confirm')) return { text: `This deletes ${isAll ? 'everything recorded of every project' : 'everything recorded of this project'}, incidents included, and cannot be undone. Run /cr history forget${isAll ? ' all' : ''} confirm to proceed.` }
    await h.forget(isAll ? 'all' : 'project')
    return { text: isAll ? 'Everything recorded was deleted.' : 'What was recorded of this project was deleted.' }
  }
  const scope = (['context', 'run', 'project', 'all'] as const).find(s => s === (a1 ?? 'run'))
  if (scope === undefined) return { text: 'Usage: /cr history [context|run|project|all] · export [all] · forget [all] confirm · keep <days> · on|off' }
  if (scope === 'all') await h.loadAll(true)
  const was = rt.ui.history
  rt.ui.history = { ...was, scope }
  const text = historyText(historyOf(rt), rt.clock())
  rt.ui.history = was
  return { text }
}
