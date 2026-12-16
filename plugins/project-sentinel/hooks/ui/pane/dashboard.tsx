/**
 * Dashboard: what is Claude doing, what is done, what needs me, how much is left, what is running. In that order:
 *
 *   1. what needs the person: a handoff, a watcher due, an incident not seen to yet;
 *   2. the mission: the run, what is happening now in the status bar's words, its milestones;
 *   3. the vital signs: context and its handoff point, the prompt cache, the plan's windows, the machine;
 *   4. what waits or runs beside it: decisions, queue, watcher, agents, budget;
 *   5. what one may want to do now, and what is switched on, each a way to the place it is set.
 *
 * Nothing is set here but by its own page: a switch lives in one place, and the Dashboard leads to it.
 */

import type { RenderElement } from 'claude-code'

import type { GlanceModel, PaneShell, TabId, Tone } from '../../../types'
import * as fmt from '../../core/format'
import { PERMISSION_CATEGORIES } from '../../core/settings'
import { alertActions, planDetail, planWords } from '../hud'
import type { Kit } from '../kit'
import { type Metric, buttons, callout, card, clip, emptyState, link, listItem, meterBar, metrics, pair, row, stateLine, twoUp, workTrack } from '../primitives'
import { G } from '../theme'

export function alertCallout(kit: Kit, alert: GlanceModel['alert']): RenderElement | null {
  if (alert === null) return null
  if (alert.kind === 'pending') {
    return callout(kit, {
      key: 'alert',
      tone: 'warn',
      title: 'Handing off soon',
      text: 'Claude is finishing the current step. Then it writes handoff notes and continues in a fresh context.',
      actions: [
        { key: 'alert-handoff', label: 'Hand off now', onPress: kit.actions.handoff, isPrimary: true },
        { key: 'alert-later', label: 'Later', onPress: kit.actions.snooze },
      ],
    })
  }
  if (alert.kind === 'awaiting' && alert.canForce !== true) {
    return callout(kit, {
      key: 'alert',
      tone: alert.tone,
      title: 'Waiting for you',
      text: alert.text,
      actions: [
        { key: 'alert-fresh', label: 'Start fresh context', onPress: kit.actions.fresh, isPrimary: true },
        { key: 'alert-later', label: 'Later', onPress: kit.actions.snooze },
      ],
    })
  }
  if (alert.kind === 'load') return callout(kit, { key: 'alert', tone: 'bad', title: 'Machine under heavy load', text: alert.text })
  // The same line as the status bar's, with the same actions.
  const title = {
    awaiting: 'Waiting for you',
    waiting: 'Handoff waiting for background work',
    stuck: 'Handoff needs a look',
    watcher: 'Watcher due',
    held: 'Your message was not sent',
    budget: 'Run budget reached',
    suggest: 'Watcher suggestion',
    loop: 'Handoff loop prevented',
    window: 'Model window changed unexpectedly',
    change: 'A change waits for your choice',
  }[alert.kind]
  return callout(kit, { key: 'alert', tone: alert.tone, title, text: alert.text, actions: alertActions(kit, alert).map(a => ({ ...a, key: `alert-${a.key}` })) })
}

/** An incident nobody has seen to yet, wherever in the run it happened: it stays here across contexts until then. */
function incidentCallout(kit: Kit, g: GlanceModel): RenderElement | null {
  const i = g.incident
  if (i === null) return null
  const more = g.incidents.open - 1
  return callout(kit, {
    key: 'incident',
    tone: i.severity === 'critical' ? 'bad' : 'warn',
    title: `${i.title} · ${fmt.when(i.at, kit.now)}`,
    text: [i.headline, more > 0 ? `${fmt.plural(more, 'more incident')} not seen to yet.` : null].filter(Boolean).join(' ') || undefined,
    actions: [
      { key: 'incident-open', label: 'See the evidence', onPress: () => kit.actions.openIncident(i.id), isPrimary: true },
      { key: 'incident-seen', label: more > 0 ? 'Mark all as seen' : 'Mark as seen', onPress: () => kit.actions.ackIncident(more > 0 ? 'all' : i.id) },
    ],
  })
}

/** A fresh install's first look, once: what is on out of the box and where things live, then a "Got it". */
function firstRunCard(kit: Kit, f: PaneShell['firstRun']): RenderElement | null {
  if (f === null) return null
  const go = (tab: TabId, label: string, view?: string) => link(kit, { key: `first-${tab}${view === undefined ? '' : `-${view}`}`, label, onPress: () => kit.actions.setTab(tab, view) })
  return card(kit, {
    key: 'first-run',
    title: 'Sentinel is on',
    footer: 'Every default is a setting: change any of them, or pick another profile in Settings (Classic turns Autopilot and Frontier Max off).',
    rows: k => [
      row(k, {
        key: 'first-autopilot',
        label: f.autopilot === null ? 'Context Autopilot is off' : `Autopilot protects the context at ${f.autopilot}`,
        subtitle: f.autopilot === null ? undefined : 'Claude writes handoff notes, then carries on in a fresh context',
        control: go('context', 'Context', 'autopilot'),
      }),
      row(k, {
        key: 'first-frontier',
        label: f.frontier === null ? 'Frontier Max is off' : `Frontier Max: ${f.frontier}`,
        subtitle: f.frontier === null ? undefined : 'Finish the job and verify it; never changes the model or the effort',
        control: go('settings', 'Settings', 'behavior'),
      }),
      row(k, { key: 'first-guardrails', label: 'What Claude may do', subtitle: f.guardrails, control: go('security', 'Security') }),
      row(k, { key: 'first-work', label: 'Work carries on; Context starts over', subtitle: 'Milestones carry across handoffs; the context window starts fresh at each one', control: go('run', 'Run') }),
      buttons(k, [{ key: 'first-dismiss', label: 'Got it', onPress: kit.actions.dismissOnboarding, isPrimary: true }], 'first-actions'),
    ],
  })
}

/** The mission: which run, what it costs so far, what is happening now, how far it is. */
function missionCard(kit: Kit, g: GlanceModel): RenderElement {
  const { Box, Text } = kit.ui
  const s = g.session
  const run = g.cost.runUsd ?? g.cost.usd
  const line = g.headline
  const work = g.work
  return card(kit, {
    key: 'mission',
    title: s.run === null ? 'No run yet' : `Run ${s.run} · Session ${s.index}`,
    aside: run === null ? undefined : `${fmt.cost(run)}${g.cost.isRunPartial ? '+' : ''}`,
    link: { label: 'Run', onPress: () => kit.actions.setTab('run', 'mission') },
    rows: k => [
      stateLine(k, {
        key: 'now-line',
        state: line.state,
        text: line.text,
        detail: line.detail,
        isBold: !['ready', 'idle', 'thinking', 'done', 'complete'].includes(line.state),
        isDim: line.state === 'ready' || line.state === 'thinking',
      }),
      g.objective === null || g.objective === line.text ? null : (
        <Box key="mission-objective" {...clip(k)}>
          <Text dimColor wrap="truncate-end">
            {g.objective}
          </Text>
        </Box>
      ),
      work === null
        ? emptyState(k, 'Claude lists milestones when the work has several steps.', 'work-empty')
        : workTrack(k, {
            key: 'work-track',
            done: work.done,
            total: work.total,
            hasCurrent: work.current !== null,
            max: Math.max(4, Math.min(16, Math.floor((k.columns - 24) / 2))),
            caption: work.done === work.total ? 'All milestones done' : `${work.done} of ${fmt.plural(work.total, 'milestone')}`,
            isAnimated: g.isAnimated,
          }),
      // The milestone under way and the one after it, unless the line above says the same.
      work === null || work.current === null || line.text === work.current ? null : listItem(k, { key: 'work-now', glyph: G.run, tone: 'info', text: work.current }),
      g.next === null ? null : listItem(k, { key: 'work-next', glyph: G.ring, tone: 'muted', text: g.next, right: 'next', isDim: true }),
      s.handoffs === 0 && (g.git === null || k.surface !== 'terminal')
        ? null
        : pair(k, {
            key: 'mission-under',
            left: g.git !== null && k.surface === 'terminal' ? g.git : `${fmt.plural(s.handoffs, 'handoff')} so far`,
            right: g.git !== null && k.surface === 'terminal' && s.handoffs > 0 ? fmt.plural(s.handoffs, 'handoff') : undefined,
          }),
    ],
  })
}

const readingTone = (t: Tone): Tone => (t === 'warn' || t === 'bad' ? t : 'normal')

/** Context, cache, plan and machine: a meter for the one with a limit the run acts on, then the figures. */
function vitalsCard(kit: Kit, g: GlanceModel): RenderElement {
  const ctx = g.ctx
  const fraction = ctx.tokens !== null && ctx.window !== null && ctx.window > 0 ? ctx.tokens / ctx.window : 0
  const marker = ctx.threshold !== null && ctx.window !== null && ctx.window > 0 ? ctx.threshold / ctx.window : null
  const about = ctx.isProvisional ? '~' : ''
  const five = g.plan.five
  const seven = g.plan.windows.find(w => w.key === 'seven_day')
  const cache = g.cache
  const load = g.load
  const list: (Metric | null)[] = [
    { key: 'context', label: 'Context', value: ctx.pct === null ? G.none : `${about}${ctx.pct}%`, tone: readingTone(ctx.tone), sub: ctx.tokens === null ? 'no reading yet' : `${about}${fmt.tokens(ctx.tokens)}${ctx.window === null ? '' : ` of ${fmt.tokens(ctx.window)}`}` },
    {
      key: 'cache',
      label: 'Cache',
      value: cache === null || cache.warmth === 'none' ? G.none : cache.recentMiss !== null ? 'Rebuilt' : cache.warmth === 'warm' ? 'Warm' : cache.warmth === 'cold' ? 'Lapsed' : 'Unknown',
      tone: cache?.recentMiss != null ? 'warn' : 'normal',
      sub: cache === null || cache.warmth === 'none' ? 'nothing cached yet' : cache.recentMiss !== null ? `${fmt.tokens(cache.recentMiss.recached)} written again` : `${fmt.tokens(cache.cachedTokens)}${cache.warmth === 'warm' && cache.leftMs !== null && !cache.isInUse ? ` · ${fmt.countdown(cache.leftMs)} left` : ''}`,
    },
    five.kind === 'absent'
      ? null
      : {
          key: 'plan',
          label: '5-hour usage',
          value: five.kind === 'reading' ? fmt.percent(five.percent) : five.kind === 'limited' ? 'Limit' : five.kind === 'reset' ? 'Reset' : G.none,
          tone: five.kind === 'limited' ? 'bad' : five.kind === 'reading' && five.isHigh ? 'warn' : 'normal',
          sub: five.kind === 'pending' ? 'no reading yet' : five.kind === 'reset' ? 'new window' : five.leftMs === null ? '' : `resets in ${fmt.countdown(five.leftMs)}`,
        },
    // The week's window, once enough of it is used to plan around.
    seven === undefined || seven.percent === null || seven.percent < 60 ? null : { key: 'week', label: '7-day usage', value: fmt.percent(seven.percent), tone: seven.percent >= 85 ? 'warn' : 'normal', sub: seven.leftMs === null ? '' : `resets in ${fmt.countdown(seven.leftMs)}` },
    load === null || (load.cpu === null && load.ram === null)
      ? null
      : { key: 'machine', label: 'CPU · memory', value: `${fmt.percent(load.cpu)} · ${fmt.percent(load.ram)}`, tone: load.cpuTone === 'bad' || load.ramTone === 'bad' ? 'bad' : load.cpuTone === 'warn' || load.ramTone === 'warn' ? 'warn' : 'normal', sub: 'this machine' },
  ]
  return card(kit, {
    key: 'vitals',
    title: 'Vital signs',
    link: { label: 'Context', onPress: () => kit.actions.setTab('context', 'now') },
    rows: k => [
      meterBar(k, { key: 'ctx-meter', fraction, marker, tone: ctx.tone === 'muted' ? 'good' : ctx.tone, width: k.columns, alt: `Context ${ctx.pct ?? 0}% used` }),
      pair(k, {
        key: 'ctx-under',
        left: g.autopilot.isOn ? g.autopilot.text : 'Autopilot is off',
        // In tokens, unless the words on the left name them already.
        right: g.autopilot.isOn && ctx.threshold !== null && !g.autopilot.text.includes(fmt.tokens(ctx.threshold)) ? `at ${fmt.tokens(ctx.threshold)} tokens` : undefined,
      }),
      metrics(k, 'vital-figures', list),
      five.kind === 'limited' ? listItem(k, { key: 'plan-limit', glyph: G.warn, tone: 'bad', text: planWords(five, true) ?? '', detail: planDetail(g.plan, k.now) }) : null,
    ],
  })
}

/** What waits or runs beside the conversation; nothing at all when nothing does. */
function besideCard(kit: Kit, g: GlanceModel): RenderElement | null {
  const ops = g.ops
  const look = g.attention + g.failing.length
  const w = ops?.watcher ?? null
  if (ops === null && look === 0) return null
  return card(kit, {
    key: 'operations',
    title: 'Open items',
    link: { label: 'Operations', onPress: () => kit.actions.openOps() },
    rows: k => [
      look === 0
        ? null
        : row(k, {
            key: 'now-attention',
            label: g.failing.length > 0 ? `${g.failing.join(', ')} failing` : `${fmt.plural(g.attention, 'call')} need${g.attention === 1 ? 's' : ''} a look`,
            control: link(k, { key: 'now-attention', label: 'Activity', onPress: () => kit.actions.setTab('runtime', 'activity') }),
          }),
      ops === null || ops.review === 0
        ? null
        : listItem(k, { key: 'ops-review', glyph: G.warn, tone: 'warn', text: `Review ${ops.review}`, detail: ops.blocking > 0 ? `${fmt.plural(ops.blocking, 'decision')} block${ops.blocking === 1 ? 's' : ''} the run` : 'Decisions Claude left for you', isBold: true }),
      ops === null || w === null
        ? null
        : listItem(k, {
            key: 'ops-watcher',
            glyph: G.wait,
            tone: w.needs !== null ? 'warn' : 'info',
            text: w.needs !== null ? `Watcher due · ${w.label}` : w.status === 'armed' ? (w.event === null ? `Watcher · wakes in ${w.left}` : `Watcher · wakes when ${w.event}`) : `Watcher · ${w.label}`,
            right: w.status === 'armed' ? (w.event === null ? w.at : `or ${w.at}`) : undefined,
            detail: w.needs ?? (w.status === 'armed' ? [w.label, w.isHeldWarm ? 'cache held warm' : w.mode === 'fresh' ? 'wakes fresh' : '', ops.watchers > 1 ? `${ops.watchers} watchers` : ''].filter(Boolean).join(' · ') : 'Goes when this turn ends'),
          }),
      ops === null || ops.queued === 0 ? null : listItem(k, { key: 'ops-queued', glyph: G.dot, tone: 'info', text: `Queued ${ops.queued}`, detail: ops.due > 0 ? `${ops.due} due at the next boundary` : 'Work for later' }),
      ops === null || ops.agents === 0
        ? null
        : row(k, { key: 'ops-agents', label: `${fmt.plural(ops.agents, 'agent')} running`, control: link(k, { key: 'dash-agents', label: 'Agents', onPress: () => kit.actions.openAgents() }) }),
      ops === null || ops.budget === null ? null : listItem(k, { key: 'ops-budget', glyph: ops.budget.isReached ? G.warn : G.dot, tone: ops.budget.tone === 'muted' ? 'muted' : ops.budget.tone, text: ops.budget.text }),
    ],
  })
}

/** What one may want to do now. */
function actionsCard(kit: Kit, g: GlanceModel, pane: PaneShell): RenderElement {
  return card(kit, {
    key: 'actions',
    title: 'Do now',
    rows: k => [
      buttons(
        k,
        [
          { key: 'do-handoff', label: 'Hand off', onPress: kit.actions.handoff, isHidden: pane.settings.autopilot.enabled && !g.canHandoff },
          { key: 'do-fresh', label: 'Start fresh context', onPress: kit.actions.fresh, isPrimary: true, isHidden: !g.canFresh },
          { key: 'do-queue', label: 'Queue work', onPress: () => kit.actions.openOps('ops-queue', 'ops-queue-input') },
          { key: 'do-watch', label: 'Set a watcher', onPress: () => kit.actions.openOps('ops-watchers', 'ops-watch-label'), isHidden: !pane.settings.ops.watchers },
          { key: 'do-budget', label: 'Budget', onPress: () => kit.actions.openOps('ops-budget') },
        ],
        'do-actions',
        true,
      ),
    ],
  })
}

function permissionWords(s: PaneShell['settings']): string {
  const count = (state: string) => PERMISSION_CATEGORIES.filter(c => s.permissions[c] === state).length
  const parts = [count('ask') > 0 ? `${count('ask')} ask` : '', count('deny') > 0 ? `${count('deny')} deny` : ''].filter(Boolean)
  return parts.length === 0 ? 'Claude Code decides' : parts.join(' · ')
}

/** Every system and its state, each line leading to where it is set. */
function systemsCard(kit: Kit, pane: PaneShell): RenderElement {
  const s = pane.settings
  const st = pane.status
  const line = (k: Kit, key: string, label: string, words: string, tab: TabId, view: string) => row(k, { key: `sys-${key}`, label, control: link(k, { key: `sys-${key}`, label: words, onPress: () => kit.actions.setTab(tab, view) }) })
  return card(kit, {
    key: 'systems',
    title: 'Systems',
    rows: k => [
      line(k, 'profile', 'Profile', `${pane.profile.name}${pane.profile.isModified ? ', edited' : ''}`, 'settings', 'profiles'),
      line(k, 'autopilot', 'Autopilot', st.autopilot.text, 'context', 'autopilot'),
      line(k, 'keepwarm', 'Keep warm', s.cache.keepWarm ? 'On' : 'Off', 'context', 'cache'),
      line(k, 'frontier', 'Frontier Max', st.frontier.text, 'settings', 'behavior'),
      line(k, 'guard', 'Lazy-exit guard', st.guard.text, 'settings', 'behavior'),
      line(k, 'answers', 'Answer style', st.answers.text, 'settings', 'behavior'),
      line(k, 'agents', 'Subagents', st.subagents.text, 'agents', 'policy'),
      line(k, 'perms', 'Permissions', permissionWords(s), 'security', 'permissions'),
      line(k, 'security', 'Security checks', !s.security.enabled ? 'Off' : (pane.badges.security ?? 0) > 0 ? `${pane.badges.security} to look at` : 'On', 'security', 'overview'),
    ],
  })
}

export function dashboardPage(kit: Kit, pane: PaneShell, g: GlanceModel): RenderElement {
  const { Box } = kit.ui
  return (
    <Box flexDirection="column">
      {alertCallout(kit, g.alert)}
      {incidentCallout(kit, g)}
      {firstRunCard(kit, pane.firstRun)}
      {twoUp(
        kit,
        'dashboard',
        k => [missionCard(k, g), besideCard(k, g)],
        k => [vitalsCard(k, g), actionsCard(k, g, pane), systemsCard(k, pane)],
      )}
    </Box>
  )
}
