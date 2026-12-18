/**
 * `/control-room [sub-command]` (alias `/cr`): everything the panel does,
 * typeable — handy over Remote Control, in `-p` runs and for muscle memory.
 * With no argument it opens or closes the panel. Replies use the panel's words.
 */

import type { CommandRunResult } from 'claude-code'

import { ANSWER_STYLE_INFO, answerStyleLabel } from '../core/answers'
import * as fmt from '../core/format'
import { MODULES, moduleOf } from '../core/modules'
import { listProfiles } from '../core/profiles'
import { AGENT_CATEGORIES, AGENT_MODEL_CHOICES, ANSWER_STYLES, NOTIFY_EVENTS, type AgentCategory, type AgentModelChoice, type AnswerStyle, type Settings, defaultSettings } from '../core/settings'
import { CATEGORY_LABEL, SUGGESTED } from '../features/agentModels'
import { stretches } from '../features/scrollTrace'
import { advisorLine } from '../features/advisor'
import type { CacheView } from '../../types'
import { VERSION } from '../constants'
import * as Chain from '../features/chain'
import { anomalyText } from '../features/contextEpoch'
import type { Runtime } from './runtime'
import { recordLine } from './ledger'
import { historyCommand } from './historyCommands'
import { opsCommand } from './opsCommands'
import { runtimeCommand } from './runtimeCommands'
import { securityCommand } from './securityCommands'
import { verdictLines } from '../features/rebuild'
import { SECTIONS, placeName } from '../ui/nav'
import { SOURCE, cacheState, forkRead, forkWord, keepWarmProof, keepWarmStatus, keepWarmTimingLines, pausedWords } from '../ui/pane/cache'
import { frontierDeliveryText } from '../ui/pane/behavior'
import { hudOf, paneOf, profileOf, runLabelOf, statusOf } from './views'
import { planDetail } from '../ui/hud'

const HELP = [
  'Control Room  (/cr or /control-room)',
  '  /cr                       open or close Control Room',
  '  /cr open [section]        open it at dashboard, run, context, agents, runtime, security, extensions or settings (and a view: /cr open context analytics)',
  '  /cr status                everything at a glance',
  '  /cr profile [name]        list profiles, or switch (normal, guarded, classic, frontier, low-resource, release-qa, yours)',
  '  /cr change [later|now|cancel]   a change that would rewrite a large warm cache: what waits, and your choice',
  '  /cr autopilot on|off|70%|700k',
  '  /cr handoff               hand off now, then continue in a fresh context',
  '  /cr handoff now           hand off without waiting for background work (it keeps running for the fresh context)',
  '  /cr handoff wait [30m]    keep waiting for it · stop [id|all]: stop it, then hand off · cancel: call the handoff off',
  '  /cr fresh [now]           start the fresh context of a written handoff (notes checked; now: leave background work running)',
  '  /cr frontier|guard|qa|focus on|off',
  '  /cr resources off|low|medium|high|60/80',
  '  /cr agents                what is running · /cr agents unlimited|off|ask|<n>: what Claude may start',
  '  /cr models                the main conversation’s model (never switched) and the Agent Model Policy',
  '  /cr models on|off · <kind> agent|session|haiku|sonnet|opus|fable · type <agent-type> <model>|clear',
  '  /cr advisor [model|off]   Claude Code’s advisor: what it is set to, whether it was consulted; sets it with /advisor',
  '  /cr style standard|brief|ste|mission|quest   how Claude writes to you',
  '  /cr extensions            what Claude has access to here · hide|show|light|manual|pin|unpin|hold|unhold <name> · now|drop|undo',
  '  /cr pack [name]           capability packs, or use one · /cr pack save <name>',
  '  /cr services              the servers of this project that listen on a port · /cr tasks: what runs in the background',
  '  /cr journal               what happened in this run, newest first',
  '  /cr checkpoint [words]    record how the run stands · /cr checkpoints: the list · /cr checkpoint C-3 [continue]',
  '  /cr security [on|off]     local checks of calls, results and messages · <kind> off|monitor|warn|ask|mask|block · test <text> · rule …',
  '  /cr findings [all]        what Security found · seen [n|all] · accept <n> [rule] [reason] · /cr scan changed|setup',
  '  /cr cache                 the prompt cache: lifetime, Keep warm, recent rebuilds',
  '  /cr cache keep on|off · idle 2h · stable on|off · guard on|off',
  '  /cr diagnostics           evidence: each request\'s policies and effort, notes to Claude, Keep warm checks',
  '  /cr incidents [n|all]     costly rebuilds and failed handoffs, with the evidence · /cr ack [n|all]: seen',
  '  /cr history [context|run|project|all]   what was recorded · export [all] · forget [all] · keep <days> · on|off',
  'Operations: the run over time (Run → Operations)',
  '  /cr queue <text>          work for Claude at the next safe boundary (--turn, --milestone or --handoff first to choose)',
  '  /cr queue [list]          open the queue to add work, or list it · /cr queue now|cancel <id>',
  '  /cr watch in 2h <what>    park the run until a time, then wake Claude to check · at 14:00 · tomorrow at 9am · --warm|--fresh',
  '  /cr watch when file <path>|port <n>|task <id>|usage resets [within 3h] <what>   wake Claude when it happens',
  '  /cr watchers              the watchers · /cr watch now|pause|resume|cancel <id>',
  '  /cr decisions             what Claude left for you to decide · /cr decide <id> [answer]',
  '  /cr budget [$30|6h|handoffs 5|notify|ask|finish|off|continue]   an optional run budget',
  '  /cr resume                what a fresh context would get now (Ready to resume)',
  '  /cr evidence              what each verified milestone stood on · check · accept [n|all]',
  '  /cr module [name on|off]  the parts you can turn off: what each does, and what stops',
  '  /cr notify [on|off|test|quiet 22-7]   system notifications for what needs you while you are away · <event> on|off',
  '  /cr hud band|status|both|off',
  '  /cr companion on|off      Kit, a small companion on the status bar · /cr motion on|off',
  '  /cr reset confirm         back to Normal (custom profiles are kept)',
].join('\n')

/**
 * A setting changed by a command, through the Cache Change Guard: `done` when it is in force, else what it waits for and
 * the three ways on.
 */
function set(rt: Runtime, change: (draft: Settings) => Settings | void, done: () => string, what: string | null = null): { text: string } {
  const outcome = rt.request(change, what)
  return { text: outcome === 'applied' ? done() : rt.changes.words() }
}

const onOff = (word: string | undefined): boolean | null =>
  word === undefined ? null : ['on', 'true', 'yes', '1', 'enable', 'enabled'].includes(word) ? true : ['off', 'false', 'no', '0', 'disable', 'disabled'].includes(word) ? false : null

export function statusText(rt: Runtime): string {
  const hud = hudOf(rt)
  const st = statusOf(rt)
  const p = profileOf(rt)
  const totals = rt.run === null ? null : Chain.totals(rt.run, Date.now())
  const ctx = hud.ctx.pct === null ? 'waiting for the first response' : `${hud.ctx.pct}% · ${fmt.tokens(hud.ctx.tokens)} of ${fmt.tokens(hud.ctx.window)} tokens`
  const runCost = totals !== null && totals.sessions > 1 ? ` · ${fmt.cost(totals.costUsd)}${totals.isCostPartial ? '+' : ''} this run` : ''
  const lines: [string, string][] = [
    ['Context', ctx],
    ['Cost', `${fmt.cost(hud.cost.usd)} this session${runCost}`],
    ['Plan usage', planDetail(hud.plan, rt.clock())],
    ['Autopilot', rt.settings.autopilot.enabled ? `${st.autopilot.text} · ${rt.autopilot.note}` : st.autopilot.text],
    ['Frontier Max', rt.settings.frontier.enabled || paneOf(rt).frontier.delivery.state === 'stale' ? `${st.frontier.text} · ${frontierDeliveryText(paneOf(rt).frontier.delivery).text}` : st.frontier.text],
    ['Lazy-exit guard', st.guard.text],
    ['Release check', st.qa.text],
    ['Models', `${rt.sessionModel === '' ? 'Claude Code’s' : rt.sessionModel} (never switched) · agents: ${st.agentModels.text}`],
    ['Subagents', st.subagents.text],
    ['Machine load', st.load.text],
    ['Focus view', st.focus.text],
    ['Answer style', st.answers.text],
    ['Prompt cache', cacheLine(rt)],
    ...(hud.git === null ? [] : [['Git', hud.git] as [string, string]]),
  ]
  const head = `◆ Control Room · ${p.name}${p.isModified ? ' (edited)' : ''} · ${runLabelOf(rt)}`
  return [head, ...lines.map(([label, value]) => `${label.padEnd(17)}${value}`)].join('\n')
}

/** The prompt cache in one line, for /cr status. */
function cacheLine(rt: Runtime): string {
  const cache = paneOf(rt).cache
  const state = cacheState(cache, rt.clock())
  if (cache.warmth === 'none') return state.text
  return `${state.text} · ${fmt.tokens(cache.cachedTokens)} cached · Keep warm ${cache.keepWarm.isOn ? 'on' : 'off'}`
}

/** /cr cache: what the cache holds, how long, Keep warm, and the recent rebuilds with what would have avoided them. */
export function cacheText(rt: Runtime): string {
  const cache = paneOf(rt).cache
  const now = rt.clock()
  const state = cacheState(cache, now)
  const s = rt.settings.cache
  const lifetime = cache.ttl === null ? 'not known yet' : `${cache.ttl === '1h' ? '1 hour' : '5 minutes'} (${cache.ttlSource === 'engine' ? 'as Claude Code reports it' : cache.ttlSource === 'config' ? 'as Claude Code is configured' : cache.ttlSource === 'probe' ? 'learned by Keep warm' : cache.ttlSource === 'stored' ? 'learned earlier' : cache.ttlSource === 'plan' ? "the plan's default" : 'observed'})`
  const lines: [string, string][] = [
    ['State', state.text],
    ['Lifetime', lifetime],
    ['Cached', cache.warmth === 'none' ? '—' : `${fmt.tokens(cache.cachedTokens)} tokens · ${fmt.plural(cache.requests, 'request')}${cache.hitRatio === null ? '' : ` · ${Math.round(cache.hitRatio * 100)}% read from cache`}`],
    ['Keep warm', `${s.keepWarm ? 'On' : 'Off'} · ${keepWarmStatus(cache).text} · stops after ${fmt.minutes(s.maxIdleMinutes)} idle`],
    ...[pausedWords(cache)].flatMap((p): [string, string][] => (p === null ? [] : [['', p.text]])),
    ...keepWarmTimingLines(cache.keepWarm.timing, now).map((l): [string, string] => ['', l.right === undefined ? l.left : `${l.left} · ${l.right}`]),
    ['Model switch', s.guardModelSwitch ? 'Asks first when 100k+ cached tokens would be re-sent' : 'Does not ask'],
    ['Policies', s.stablePolicies ? (cache.policies.isHolding ? 'Held stable: changes reach Claude as notes' : 'Kept stable while the cache is warm') : 'Rewritten on every change'],
  ]
  const certainty = { proven: 'proven cause', likely: 'likely cause', unknown: 'cause unknown' } as const
  const misses = cache.misses.slice(0, 5).flatMap(m => [
    `  ${fmt.clock(m.at)}  ${m.label}: ${m.detail} · ${m.isPartial ? `partial, re-sent ${fmt.tokens(m.recached)} of ${fmt.tokens(m.prefix)}, read ${fmt.tokens(m.read)}` : `full, re-sent ${fmt.tokens(m.recached)} of ${fmt.tokens(m.prefix)}`} (${certainty[m.certainty]})`,
    // The evidence, once it was gathered, says more than the first reading's advice.
    ...(m.verdict === null ? [`         ${m.advice}`] : verdictLines(m.verdict).map(l => `         ${l}`)),
  ])
  // The timeline behind the state, to the second: what a check of Keep warm reads.
  const k = cache.keepWarm
  const proof = keepWarmProof(cache)
  const timeline: [string, string][] =
    cache.warmth === 'none'
      ? []
      : [
          // The conversation's own request and the last use of the cache are two clocks: a refresh moves only the second.
          ...((cache.mainRequestAt != null && cache.mainRequestAt !== cache.lastRequestAt
            ? [
                ['Last request', `${fmt.clockSeconds(cache.mainRequestAt)}${cache.mainExpiresAt == null ? '' : ` · would expire ${fmt.clockSeconds(cache.mainExpiresAt)} without a refresh`}`],
                ['Last refresh', `${fmt.clockSeconds(cache.lastRequestAt)}${cache.expiresAt === null ? '' : ` · expires ${fmt.clockSeconds(cache.expiresAt)} (derived)`}`],
              ]
            : [['Last request', `${fmt.clockSeconds(cache.lastRequestAt)}${cache.expiresAt === null ? '' : ` · expires ${fmt.clockSeconds(cache.expiresAt)} (derived)`}`]]) as [string, string][]),
          ...(proof === null ? [] : ([['Refreshes', proof.refreshes], ['Fork', (proof.fork?.text ?? '—').replace(/^Fork: /, '')], ['Main cache', proof.main.text]] as [string, string][])),
          ...(k.isOn && k.nextAt !== null ? [['Next refresh', `${fmt.clockSeconds(k.nextAt)}${k.isProbe ? ' (learns the lifetime)' : ''}`] as [string, string]] : []),
        ]
  const refreshes = k.log.slice(0, 4).map(refreshLine)
  return [
    '◆ Prompt cache',
    ...lines.map(([label, value]) => `${label.padEnd(14)}${value}`),
    ...timeline.map(([label, value]) => `${label.padEnd(14)}${value}`),
    ...(refreshes.length === 0 ? [] : ['Keep warm refreshes (newest first)', ...refreshes]),
    ...(misses.length === 0 ? [] : ['Recent rebuilds', ...misses]),
    'Expiry, hit ratio and causes are derived from the tokens Claude Code reports. A cause is called proven only when the engine or the request shows it.',
  ].join('\n')
}

/** One refresh, to the second: the fork's reading, the expiries, and what the conversation's next request showed. */
function refreshLine(r: CacheView['keepWarm']['log'][number]): string {
  const fork = `fork ${forkWord(r)} read ${forkRead(r)} wrote ${fmt.tokens(r.written)} uncached ${fmt.tokens(r.input)}${r.answeredAt == null ? '' : ` answered ${fmt.clockSeconds(r.answeredAt)}`}`
  const expiries = `old expiry ${fmt.clockSeconds(r.oldExpiry)}${r.newExpiry === null ? '' : ` → ${fmt.clockSeconds(r.newExpiry)}`}${r.nativeExpiry == null ? '' : ` (Claude Code's own expiry ${fmt.clockSeconds(r.nativeExpiry)})`}`
  const main = r.main === null ? '' : ` · next request ${fmt.clockSeconds(r.main.at)} (${r.main.phase.replace(/-/g, ' ')}) read ${fmt.tokens(r.main.read)}${r.main.coverage == null ? '' : ` (${r.main.coverage})`} wrote ${fmt.tokens(r.main.written)}`
  return `  ${fmt.clockSeconds(r.at)}  ${fork} · ${expiries}${main} · ${r.status.toUpperCase()}${r.note === null ? '' : ` · ${r.note}`}`
}

/**
 * The cache's clocks, side by side where they differ: the conversation's own last request and the expiry it set (what
 * Claude Code's miss causes count from), the last use of the cache (a refresh included, what the lifetime counts from), and
 * Claude Code's own reading of the expiry, with when it was read. Times only: which one the API kept, none of them can say.
 */
export function cacheClocks(cache: CacheView): string {
  const parts = [
    cache.mainRequestAt == null ? 'conversation: no request yet' : `conversation's last request ${fmt.clockSeconds(cache.mainRequestAt)}${cache.mainExpiresAt == null ? '' : `, expiry ${fmt.clockSeconds(cache.mainExpiresAt)} without a refresh`}`,
    ...(cache.lastRequestAt === null || cache.lastRequestAt === cache.mainRequestAt ? [] : [`last use ${fmt.clockSeconds(cache.lastRequestAt)} (a refresh), expiry ${fmt.clockSeconds(cache.expiresAt)}`]),
    cache.native === null ? "Claude Code's own: none" : `Claude Code's own expiry ${fmt.clockSeconds(cache.native.expiresAt)} (read ${fmt.clockSeconds(cache.native.at)})`,
  ]
  return parts.join(' · ')
}

/**
 * /cr diagnostics: the evidence behind the panel's words. Each model request of this context with
 * how the policies reached it (fingerprints only: no prompt text), the notes delivered to Claude and
 * how, and Keep warm's refreshes with the conversation's check of each.
 */
export function diagnosticsText(rt: Runtime): string {
  const f = rt.ledger.frontier(rt.settings.frontier.enabled)
  const requests = rt.ledger.records.slice(0, 12).map(r => `  ${fmt.clockSeconds(r.at)}  ${recordLine(r)}`)
  const notes = rt.notesBox.delivered.slice(0, 10).map(n => `  ${fmt.clockSeconds(n.deliveredAt)}  ${n.kind} · ${n.chars} chars · with the ${n.channel === 'tool-batch' ? 'batch of tool results' : 'prompt'} (waited ${Math.round((n.deliveredAt - n.at) / 1000)} s)`)
  const waiting = rt.notesBox.kinds()
  const cache = paneOf(rt).cache
  const first = rt.ledger.first
  const scrolled = stretches(rt.scrollTrace.places, fmt.clockSeconds)
  const caught = rt.scrollTrace.caught.flatMap(c => stretches(c, fmt.clockSeconds)).reverse()
  return [
    `◆ Diagnostics · session ${rt.sessionId ?? '?'} · Project Sentinel ${VERSION}`,
    `Frontier Max     ${rt.settings.frontier.enabled ? 'on' : 'off'} · ${f.state}${f.method === null ? '' : ` via ${f.method}`}${f.effort === null ? '' : ` · Claude Code's effort ${f.effort}`}`,
    `First request    ${first === null ? 'none yet in this context' : recordLine(first)}`,
    `Settings         ${rt.isLoaded ? 'loaded from the store' : 'NOT LOADED (defaults)'} · system prompt hook ${rt.compose.isReached ? 'reached' : rt.composeObserved ? 'NOT reached (policies ride the prompt)' : 'not yet called'}`,
    'Requests (newest first)',
    ...(requests.length === 0 ? ['  none yet in this context'] : requests),
    `Notes for Claude ${waiting.length === 0 ? 'none waiting' : `waiting: ${waiting.join(', ')}`} · never appended to the transcript`,
    ...(notes.length === 0 ? [] : notes),
    `Keep warm        ${cache.keepWarm.isOn ? 'on' : 'off'} · cache lifetime ${cache.ttl === null ? 'not known yet' : `${cache.ttl === '1h' ? '1 hour' : '5 minutes'}, ${SOURCE[cache.ttlSource ?? 'observed'] ?? 'observed'}`} · ${cache.keepWarm.nextAt === null ? keepWarmStatus(cache).text : `next refresh ${fmt.clockSeconds(cache.keepWarm.nextAt)}`}`,
    `Cache clocks     ${cacheClocks(cache)}`,
    ...(rt.keepWarm.decisions.length === 0 ? [] : ['Keep warm decided (newest first)', ...rt.keepWarm.decisions.slice(0, 8).map(d => `  ${fmt.clockSeconds(d.at)}  ${d.text}`)]),
    'Keep warm refreshes (newest first)',
    ...(cache.keepWarm.log.length === 0 ? ['  none in this context'] : cache.keepWarm.log.map(refreshLine)),
    // Claude Desktop only: what the page did, should the wheel pull it back.
    ...(caught.length === 0 ? [] : ['Panel pulled back, kept when it happened (newest first)', ...caught.map(s => `  ${s}`)]),
    ...(scrolled.length === 0 ? [] : ['Panel scrolled (newest first; the first row in view at each step)', ...scrolled.map(s => `  ${s}`)]),
  ].join('\n')
}

/** `/cr notify`: what raises a system notification, the quiet hours, and one to see what it looks like. */
async function notifyText(rt: Runtime, a1: string | undefined, a2: string | undefined): Promise<string> {
  const use = `Use /cr notify [on|off|test|quiet 22-7|quiet off], or /cr notify <${NOTIFY_EVENTS.join('|')}> on|off.`
  if (a1 === 'test') return rt.notifier.test()
  const toggle = onOff(a1)
  if (toggle !== null) {
    rt.update(s => void (s.notify.enabled = toggle))
    return toggle ? 'Notifications are on: for what needs you while you are away.' : 'Notifications are off. Messages inside the session go on.'
  }
  if (a1 === 'quiet') {
    const hours = /^(\d{1,2})(?::00)?-(\d{1,2})(?::00)?$/.exec(a2 ?? '')
    const from = Number(hours?.[1])
    const to = Number(hours?.[2])
    if (a2 !== 'off' && (hours === null || from > 23 || to > 23 || from === to)) return use
    rt.update(s => void Object.assign(s.notify, a2 === 'off' ? { quietFrom: null, quietTo: null } : { quietFrom: from, quietTo: to }))
    return a2 === 'off' ? 'No quiet hours.' : `Quiet from ${from}:00 to ${to}:00: nothing is sent then.`
  }
  const event = NOTIFY_EVENTS.find(e => e === a1)
  const isOn = onOff(a2)
  if (event !== undefined && isOn !== null) {
    rt.update(s => void (s.notify.events[event] = isOn))
    return `Notifications for ${event}: ${isOn ? 'on' : 'off'}.`
  }
  if (a1 !== undefined) return use
  const n = rt.settings.notify
  return [`◆ Notifications · ${n.enabled ? 'on' : 'off'}${n.quietFrom === null || n.quietTo === null ? '' : ` · quiet from ${n.quietFrom}:00 to ${n.quietTo}:00`}`, `For: ${NOTIFY_EVENTS.filter(e => n.events[e]).join(', ') || 'nothing'}`, ...(rt.notifier.last === null ? [] : [rt.notifier.last]), use].join('\n')
}

/** `/cr models`: what the main conversation runs on, and the Agent Model Policy (read or set). */
export function modelsCommand(rt: Runtime, words: readonly string[]): string {
  const [a1, a2, a3] = words
  const p = rt.settings.agentModels
  const policyLines = (p = rt.settings.agentModels) => [
    `Agent Model Policy ${p.enabled ? 'on' : 'off'}${p.enabled ? '' : ' (each subagent runs on its own definition’s model, or Claude’s choice)'}`,
    ...(p.enabled ? AGENT_CATEGORIES.map(c => `  ${CATEGORY_LABEL[c].padEnd(24)} ${p[c]}`) : []),
    ...(p.enabled && p.overrides.length > 0 ? [`  Per agent type: ${p.overrides.map(o => `${o.type} → ${o.model}`).join(', ')}`] : []),
  ]
  if (a1 === undefined) {
    const known = [...rt.models.known.entries()].map(([f, id]) => `${f} = ${id}`)
    const last = rt.models.decisions.at(-1)
    return [
      `Main conversation: ${rt.sessionModel === '' ? 'Claude Code’s model' : rt.sessionModel}. Control Room never switches it: a prompt cache belongs to one model.`,
      `Cache protection: ${rt.settings.cache.guardModelSwitch ? 'asks before a model switch re-sends 100k+ warm cached tokens' : 'off'}${rt.models.lastGuard === null ? '' : ` · last: ${rt.models.lastGuard.line}`}`,
      ...policyLines(),
      ...(last === undefined ? [] : [`Latest agent: ${last.agent} → ${last.model ?? 'its own model'} (${last.why})`]),
      ...(known.length === 0 ? [] : [`Seen answering this session: ${known.join(', ')}`]),
      ...(rt.models.unavailable.size === 0 ? [] : [`Refused this session: ${[...rt.models.unavailable].join(', ')}`]),
      'Set: /cr models on|off · /cr models <kind> <model> · /cr models type <agent-type> <model>|clear',
    ].join('\n')
  }
  const isChoice = (v: string | undefined): v is AgentModelChoice => v !== undefined && (AGENT_MODEL_CHOICES as readonly string[]).includes(v)
  if (a1 === 'on' || a1 === 'off') {
    rt.update(s => {
      s.agentModels.enabled = a1 === 'on'
      if (a1 === 'on' && AGENT_CATEGORIES.every(c => s.agentModels[c] === 'agent')) for (const c of AGENT_CATEGORIES) s.agentModels[c] = SUGGESTED[c]
    })
    return policyLines().join('\n')
  }
  if (a1 === 'type' || a1 === 'agent') {
    if (a2 === undefined || (a3 !== 'clear' && !isChoice(a3))) return `Usage: /cr models type <agent-type> ${AGENT_MODEL_CHOICES.join('|')}|clear`
    rt.update(s => {
      const rest = s.agentModels.overrides.filter(o => o.type.toLowerCase() !== a2)
      s.agentModels.overrides = a3 === 'clear' || !isChoice(a3) ? rest : [...rest, { type: a2, model: a3 }].slice(-12)
    })
    return a3 === 'clear' ? `Agents of type ${a2} follow the policy by kind of work again.` : `Agents of type ${a2} run on ${a3}${p.enabled ? '' : ' once the policy is on (/cr models on)'}.`
  }
  const kind = AGENT_CATEGORIES.find(c => c === a1 || CATEGORY_LABEL[c].toLowerCase().startsWith(a1))
  if (kind === undefined || !isChoice(a2)) return `Usage: /cr models <${AGENT_CATEGORIES.join('|')}> ${AGENT_MODEL_CHOICES.join('|')}`
  rt.update(s => {
    s.agentModels[kind as AgentCategory] = a2
  })
  return `${CATEGORY_LABEL[kind]} agents: ${a2}${p.enabled ? '' : ' (the policy is off: /cr models on)'}.`
}

export async function handleCommand(rt: Runtime, args: string): Promise<CommandRunResult> {
  const words = args.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const [verb, a1, a2] = words
  // The orchestration layer's (queue, watch, decisions, budget, resume; agents with no argument).
  const ops = await opsCommand(rt, args, words)
  if (ops !== null) return ops
  const history = await historyCommand(rt, words)
  if (history !== null) return history
  const runtime = await runtimeCommand(rt, args, words)
  if (runtime !== null) return runtime
  const security = await securityCommand(rt, args, words)
  if (security !== null) return security

  switch (verb) {
    case undefined: {
      const result = await rt.togglePane()
      if (result === 'closed') return { text: 'Control Room closed.' }
      if (result === 'opened') return { text: 'Control Room opened.' }
      return { text: `${statusText(rt)}\n(The panel is not shown on this surface. Every control is a sub-command: /cr help.)` }
    }
    case 'help':
    case '?':
      return { text: HELP }
    case 'status':
      return { text: statusText(rt) }
    case 'diagnostics':
    case 'diag':
      return { text: diagnosticsText(rt) }
    case 'open': {
      if (a1 === undefined) {
        await rt.openPane(true)
        return { text: 'Control Room opened.' }
      }
      const section = SECTIONS.find(s => s.id === a1 || s.label.toLowerCase().startsWith(a1))
      if (section === undefined) return { text: `No section “${a1}”. There are ${SECTIONS.map(s => s.label).join(', ')}.` }
      const view = a2 === undefined ? undefined : section.views.find(v => v.id === a2 || v.label.toLowerCase().startsWith(a2))
      if (a2 !== undefined && view === undefined) return { text: `${section.label} has no view “${a2}”. It has ${section.views.map(v => v.label).join(', ')}.` }
      const isShown = await rt.openAt(section.id, view?.id)
      return { text: isShown ? `Control Room opened at ${placeName(section.id, view?.id)}.` : `The panel is not shown on this surface; it will open at ${placeName(section.id, view?.id)}.` }
    }
    case 'close':
      await rt.closePane()
      return { text: 'Control Room closed.' }
    case 'profile':
    case 'profiles': {
      if (a1 === undefined) {
        const list = listProfiles(rt.settings).map(p => `  ${p.id.padEnd(20)} ${p.name} — ${p.tagline}`)
        return { text: `Active: ${rt.profileLabel()}\n${list.join('\n')}` }
      }
      const name = words.slice(1).join(' ')
      const outcome = rt.applyProfileById(name)
      return { text: outcome === null ? `No profile named "${name}". Try /cr profile.` : outcome === 'applied' ? `Profile ${rt.profileLabel()} applied.` : rt.changes.words() }
    }
    // The Cache Change Guard: what waits, and the person's choice.
    case 'change':
    case 'changes':
    case 'pending': {
      if (a1 === undefined) return { text: rt.changes.words() }
      if (a1 === 'later' || a1 === 'fresh') return { text: rt.changes.later() }
      if (a1 === 'now') return { text: rt.changes.now() }
      if (a1 === 'cancel' || a1 === 'drop') return { text: rt.changes.cancel() }
      return { text: 'Usage: /cr change [later|now|cancel]' }
    }
    case 'autopilot':
    case 'auto': {
      // For this session only (the saved settings are unchanged): paused, resumed, or the loop breaker's Recheck.
      if (a1 === 'pause') return { text: rt.pauseAutopilot('you paused it with /cr autopilot pause') }
      if (a1 === 'resume') return { text: rt.resumeAutopilot() }
      if (a1 === 'recheck') return { text: rt.recheckLoop() }
      const toggle = onOff(a1)
      if (toggle !== null) return set(rt, s => void (s.autopilot.enabled = toggle), () => `Autopilot ${toggle ? 'on' : 'off'}.`)
      const m = a1 === undefined ? null : /^(\d+(?:\.\d+)?)(%|k|m)?$/.exec(a1)
      if (m === null) return { text: 'Usage: /cr autopilot on|off|70%|700k|pause|resume|recheck' }
      const n = Number(m[1])
      return set(
        rt,
        s => {
          s.autopilot.enabled = true
          if (m[2] === '%') {
            s.autopilot.thresholdMode = 'percent'
            s.autopilot.thresholdPercent = n
          } else {
            s.autopilot.thresholdMode = 'tokens'
            s.autopilot.thresholdTokens = m[2] === 'k' ? n * 1000 : m[2] === 'm' ? n * 1_000_000 : n
          }
        },
        () => `Autopilot on. Hands off at ${m[2] === '%' ? `${rt.settings.autopilot.thresholdPercent}%` : fmt.tokens(rt.settings.autopilot.thresholdTokens)}.`,
      )
    }
    // Each says what really happened: a handoff begun, a fresh context started, or why not.
    case 'handoff': {
      if (a1 === undefined) return { text: await rt.requestHandoff() }
      // The ways out of a wait: never only natural language.
      if (a1 === 'now' || a1 === 'force') return { text: await rt.handoffNow() }
      if (a1 === 'wait' || a1 === 'keep') {
        const m = a2 === undefined ? null : /^(\d+(?:\.\d+)?)(m|min|h)?$/.exec(a2)
        if (a2 !== undefined && m === null) return { text: 'Usage: /cr handoff wait [30m|2h]' }
        return { text: await rt.keepWaiting(m === null ? undefined : Math.round(Number(m[1]) * (m[2] === 'h' ? 60 : 1)) * 60_000) }
      }
      if (a1 === 'cancel' || a1 === 'off') return { text: rt.cancelHandoff() }
      if (a1 === 'stop') return { text: await rt.stopAndHandOff(args.trim().split(/\s+/)[2]) }
      return { text: 'Usage: /cr handoff [now|wait [30m]|stop [task id|all]|cancel]' }
    }
    // Milestone evidence: what each verified milestone stood on; a stale one accepted as it is now.
    case 'evidence': {
      if (a1 === undefined) return { text: rt.evidenceText() }
      if (a1 === 'check') {
        await rt.checkEvidence('/cr evidence check')
        return { text: rt.evidenceText() }
      }
      if (a1 === 'accept') {
        const what = words.slice(2).join(' ')
        if (what === '' || what === 'all') return { text: await rt.acceptEvidence(null) }
        const key = rt.staleEvidenceKey(what)
        return { text: key === null ? `No stale milestone matches "${what}". /cr evidence lists them.` : await rt.acceptEvidence(key) }
      }
      return { text: 'Usage: /cr evidence [check|accept [all|<number>|<milestone>]]' }
    }
    // A context-window change held for you (a model switch that reports a far smaller window).
    case 'window': {
      if (a1 === 'accept') return { text: rt.resolveWindowHold('accept') }
      if (a1 === 'pause') return { text: rt.resolveWindowHold('pause') }
      if (a1 === 'back') return { text: await rt.revertWindowModel() }
      if (a1 !== undefined) return { text: 'Usage: /cr window [accept|back|pause]' }
      const hold = rt.windowHold
      return { text: hold === null ? 'No window change is held: Autopilot measures against the window Claude Code reports.' : `${anomalyText(hold)}. Autopilot holds its handoff until you choose: /cr window accept (use Claude Code's limit), /cr window back (switch back to ${hold.fromModel ?? 'the model before'}), or /cr window pause (pause Autopilot for this session).` }
    }
    case 'fresh':
      // now: do not wait for background work. force: also start from notes Project Sentinel could not verify, after asking you.
      if (a1 === 'now') return { text: await rt.startFreshContext({ isForced: true }) }
      if (a1 === 'force') return { text: await rt.forceFresh() }
      if (a1 !== undefined) return { text: 'Usage: /cr fresh [now|force]' }
      return { text: await rt.startFreshContext() }
    case 'frontier':
    case 'guard':
    case 'qa':
    case 'focus': {
      const toggle = onOff(a1)
      if (toggle === null) return { text: `Usage: /cr ${verb} on|off` }
      const name = { frontier: 'Frontier Max', guard: 'Lazy-exit guard', qa: 'Release check', focus: 'Focus view' }[verb]
      return set(
        rt,
        s => {
          if (verb === 'frontier') s.frontier.enabled = toggle
          if (verb === 'guard') s.guard.enabled = toggle
          if (verb === 'qa') s.qa.enabled = toggle
          if (verb === 'focus') s.focus.enabled = toggle
        },
        () => `${name} ${toggle ? 'on' : 'off'}.`,
      )
    }
    case 'resources':
    case 'res': {
      if (a1 === undefined) return { text: 'Usage: /cr resources off|low|medium|high|<cpu>/<ram>' }
      const custom = /^(\d{2,3})\/(\d{2,3})$/.exec(a1)
      if (!['off', 'low', 'medium', 'high'].includes(a1) && custom === null) return { text: 'Usage: /cr resources off|low|medium|high|<cpu>/<ram>' }
      return set(
        rt,
        s => {
          if (custom === null) s.resources.level = a1 as 'off' | 'low' | 'medium' | 'high'
          else s.resources = { ...s.resources, level: 'custom', cpu: Number(custom[1]), ram: Number(custom[2]) }
        },
        () => {
          const r = rt.settings.resources
          if (r.level === 'off') return 'Machine load limit off. Readings only.'
          const ceilings = rt.effective().resources.ceilings
          return `Machine load ${r.level.charAt(0).toUpperCase()}${r.level.slice(1)}: ceilings at CPU ${ceilings?.cpu ?? r.cpu}% · RAM ${ceilings?.ram ?? r.ram}%. Claude was told.`
        },
      )
    }
    case 'agents':
    case 'subagents': {
      if (a1 === undefined) return { text: 'Usage: /cr agents unlimited|off|ask|<n>' }
      const n = Number(a1)
      return set(
        rt,
        s => {
          if (a1 === 'unlimited' || a1 === 'unrestricted') s.subagents.mode = 'unrestricted'
          else if (a1 === 'off' || a1 === 'block' || a1 === 'none') s.subagents.mode = 'block'
          else if (a1 === 'ask') s.subagents.mode = 'ask'
          else if (Number.isInteger(n) && n > 0) {
            s.subagents.mode = 'limit'
            s.subagents.limit = n
          }
        },
        () => `Subagents: ${rt.subagentLabel()}.`,
      )
    }
    case 'router':
      return {
        text: 'The model router was removed in 1.8: Control Room no longer switches the main conversation’s model, because a prompt cache belongs to one model and a switch re-sends the whole context uncached. Subagents start fresh contexts, so their models are free: /cr models.',
      }
    case 'models':
    case 'model':
      return { text: modelsCommand(rt, words.slice(1)) }
    case 'advisor': {
      await rt.refreshAdvisor()
      if (a1 === undefined) {
        const f = rt.advisor
        const lines = [
          `Advisor: ${advisorLine(f, rt.sessionModel)}`,
          f.available === null
            ? 'Claude Code lists no /advisor in this session (the account or engine does not offer it here).'
            : f.isConfirmed
              ? `Claude Code offers: ${[...f.available, 'off'].join(', ')}. Set: /cr advisor <model>|off (runs Claude Code’s own /advisor).`
              : `Claude Code’s /advisor is here; it does not tell plugins which models this account has. Documented: ${[...f.available, 'off'].join(', ')}. Set: /cr advisor <model>|off (runs Claude Code’s own /advisor, which says if one is not available).`,
          'It is session-wide: subagents inherit it where Claude Code pairs it with their model. Changing it keeps the cached conversation.',
        ]
        return { text: lines.join('\n') }
      }
      return { text: await rt.setAdvisor(a1) }
    }
    case 'style':
    case 'answers': {
      const aliases: Record<string, AnswerStyle> = { standard: 'standard', default: 'standard', normal: 'standard', brief: 'brief', short: 'brief', ste: 'ste', plain: 'ste', simplified: 'ste', mission: 'mission', quest: 'quest', game: 'quest' }
      const style = a1 === undefined ? undefined : aliases[a1]
      if (style === undefined) {
        const list = ANSWER_STYLES.map(s => `  ${s.padEnd(10)} ${ANSWER_STYLE_INFO[s].label}: ${ANSWER_STYLE_INFO[s].hint}`)
        return { text: `Answer style: ${answerStyleLabel(rt.settings.answers.style)}\n${list.join('\n')}\nUsage: /cr style ${ANSWER_STYLES.join('|')}` }
      }
      const native = rt.nativeOutputStyle === null ? '' : ` Claude Code's own output style, ${rt.nativeOutputStyle}, is in use and takes precedence until you set it back to Default.`
      return set(rt, s => void (s.answers.style = style), () => `Answer style ${answerStyleLabel(style)}.${native}`)
    }
    case 'cache': {
      if (a1 === undefined) return { text: cacheText(rt) }
      const usage = 'Usage: /cr cache [keep on|off] [idle 45m|2h] [stable on|off] [guard on|off]'
      if (a1 === 'idle' || a1 === 'stop') {
        const m = a2 === undefined ? null : /^(\d+(?:\.\d+)?)(m|min|h)?$/.exec(a2)
        if (m === null) return { text: usage }
        const minutes = Math.round(Number(m[1]) * (m[2] === 'h' ? 60 : 1))
        rt.update(s => void (s.cache.maxIdleMinutes = minutes))
        return { text: `Keep warm stops after ${fmt.minutes(rt.settings.cache.maxIdleMinutes)} idle.` }
      }
      const toggle = onOff(a2 ?? (onOff(a1) !== null ? a1 : undefined))
      const what = onOff(a1) !== null ? 'keep' : a1
      if (toggle === null || !['keep', 'warm', 'keepwarm', 'stable', 'policies', 'guard', 'switch'].includes(what)) return { text: usage }
      const name = what === 'stable' || what === 'policies' ? 'Keep policies stable' : what === 'guard' || what === 'switch' ? 'Ask before a model switch' : 'Keep warm'
      return set(
        rt,
        s => {
          if (what === 'keep' || what === 'warm' || what === 'keepwarm') s.cache.keepWarm = toggle
          if (what === 'stable' || what === 'policies') s.cache.stablePolicies = toggle
          if (what === 'guard' || what === 'switch') s.cache.guardModelSwitch = toggle
        },
        () => `${name} ${toggle ? 'on' : 'off'}.${name === 'Keep warm' && toggle ? ` It refreshes the cache before it lapses while you are away, for up to ${fmt.minutes(rt.settings.cache.maxIdleMinutes)}, and checks that it worked.` : ''}`,
      )
    }
    case 'companion':
    case 'kit':
    case 'motion': {
      const toggle = onOff(a1)
      if (toggle === null) return { text: `Usage: /cr ${verb} on|off` }
      rt.update(s => {
        if (verb === 'motion') s.ui.reducedMotion = !toggle
        else s.ui.companion = toggle
      })
      if (verb === 'motion') return { text: toggle ? 'Animation on.' : 'Reduced motion: still drawings instead of animation.' }
      return { text: toggle ? 'Companion on: Kit lives above the status bar and shows what Claude is doing. Give it a click now and then.' : 'Companion off.' }
    }
    case 'hud': {
      const valid = ['band', 'status', 'both', 'off']
      if (a1 === undefined || !valid.includes(a1)) return { text: `Usage: /cr hud ${valid.join('|')}` }
      rt.update(s => {
        s.ui.hud = a1 as 'band' | 'status' | 'both' | 'off'
      })
      const where = { band: 'above the prompt', status: "in Claude Code's status line", both: "above the prompt and in the status line", off: 'hidden' }[a1 as 'band' | 'status' | 'both' | 'off']
      return { text: `Status bar ${where}.` }
    }
    case 'module':
    case 'modules': {
      const name = words.slice(1, onOff(words.at(-1)) === null ? undefined : -1).join(' ')
      const m = name === '' ? undefined : moduleOf(name)
      const isOn = onOff(words.at(-1))
      if (m === undefined || isOn === null) {
        return { text: [...(name !== '' && m === undefined ? [`There is no module “${name}”.`] : []), '◆ Modules: the parts you can turn off', ...MODULES.map(x => `  ${x.isOn(rt.settings) ? '●' : '○'} ${x.id.padEnd(11)}${x.label}: ${x.what}`), 'Use /cr module <name> on|off.'].join('\n') }
      }
      return set(rt, s => void m.set(s, isOn), () => `${m.label} is ${isOn ? `on. ${m.what}.` : `off. ${m.off}`}`, m.label)
    }
    case 'notify':
    case 'notifications':
      return { text: await notifyText(rt, a1, a2) }
    case 'reset': {
      if (a1 !== 'confirm') return { text: 'This resets every Control Room setting (custom profiles kept). Run /cr reset confirm to proceed.' }
      return set(rt, s => ({ ...defaultSettings(), customProfiles: s.customProfiles }), () => 'Settings reset to Normal. Your profiles are kept.', 'the reset to Normal')
    }
    default:
      void a2
      return { text: `Unknown sub-command "${verb}".\n${HELP}` }
  }
}
