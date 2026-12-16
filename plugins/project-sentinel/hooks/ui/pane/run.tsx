/**
 * Run: what the work is for, how far it is, and what is planned for it.
 *
 *   Mission      the objective, its milestones with their evidence, how the checks went
 *   Operations   decisions, queued work, watchers, the budget (ui/pane/operations.tsx)
 *   Handoffs     the latest handoff and what the fresh context picked up, what one would get now, the run's contexts
 */

import type { RenderElement } from 'claude-code'

import type { ActivityView, ChainRunView, ChainSessionView, ChainView, GlanceModel, LiveModel, OpsView, PaneShell, QuestView, Tone, ValidationView } from '../../../types'
import * as fmt from '../../core/format'
import type { Kit } from '../kit'
import { buttons, card, clip, columns, dots, emptyState, field, levelBadge, listItem, meterBar, note, spaced, twoUp, workTrack } from '../primitives'
import { G, STATE_MARK, toneProps } from '../theme'
import { handoffCard, resumeCard } from './handoff'

/** How a milestone reads in the run's list: its glyph, tone, and a word for the states a glyph alone would not say. */
const TASK_LOOK: Record<string, { glyph: string; tone: Tone; word?: string }> = {
  completed: { glyph: G.ok, tone: 'good' },
  in_progress: { glyph: G.arrow, tone: 'info' },
  verifying: { glyph: G.verify, tone: 'info', word: 'verifying' },
  waiting: { glyph: G.wait, tone: 'info', word: 'waiting' },
  blocked: { glyph: G.stop, tone: 'bad', word: 'blocked' },
  pending: { glyph: G.ring, tone: 'muted' },
}

// ---------------------------------------------------------------------------
// Run progress

export function runCard(kit: Kit, view: ActivityView, isAnimated: boolean): RenderElement {
  const { Box, Text } = kit.ui
  const m = view.mission
  const checks = view.validation
  const aside = `Session ${m.session}${m.handoffs > 0 ? ` · ${fmt.plural(m.handoffs, 'handoff')}` : ''}`
  return card(kit, {
    key: 'run',
    title: 'Run progress',
    aside,
    rows: k => {
      const strip = Math.max(4, Math.min(12, k.columns - 10 - 16))
      const plan = m.plan
      return [
        m.objective === null
          ? null
          : (
              <Box key="run-objective" flexDirection="row">
                <Box width={10} flexShrink={0}>
                  <Text dimColor>Objective</Text>
                </Box>
                <Box flexGrow={1} flexShrink={1} {...clip(k)}>
                  <Text wrap="wrap">{m.objective}</Text>
                </Box>
              </Box>
            ),
        plan === null ? (
          note(k, 'No milestones yet. They appear here when Claude keeps a task list for the work.', 'run-no-plan')
        ) : (
          <Box key="run-plan" flexDirection="column">
            {field(k, {
              key: 'run-progress',
              label: 'Progress',
              content: workTrack(k, { key: 'run-strip', done: plan.done, total: plan.total, hasCurrent: plan.tasks.some(t => t.isCurrent), max: strip, caption: `${plan.done} of ${fmt.plural(plan.total, 'milestone')}`, isAnimated }),
            })}
            <Box key="run-milestones" flexDirection="column" marginLeft={10} marginTop={1} marginBottom={1}>
              {plan.earlier > 0 ? <Text key="run-earlier" dimColor>{`${plan.earlier} earlier done`}</Text> : null}
              {plan.tasks.map((t, i) => {
                const look = TASK_LOOK[t.status] ?? TASK_LOOK.pending!
                // A finished milestone whose files changed since it was verified: amber, with what changed and what to rerun.
                const ev = t.evidence
                const isStale = ev !== null && ev.status === 'stale'
                return listItem(k, {
                  key: `milestone-${i}`,
                  glyph: isStale ? G.warn : t.isCurrent && t.status === 'in_progress' ? G.arrow : look.glyph,
                  tone: isStale ? 'warn' : t.isCurrent && t.status === 'in_progress' ? 'info' : look.tone,
                  text: t.subject,
                  right: isStale ? 'verification stale' : (look.word ?? (ev?.status === 'changing' ? 'being changed' : undefined)),
                  rightTone: isStale ? 'warn' : t.status === 'blocked' ? 'bad' : t.status === 'waiting' ? 'info' : 'muted',
                  // What it waits for, how it is being verified, or what became of its evidence.
                  detail: t.status === 'blocked' || t.status === 'waiting' || t.status === 'verifying' ? t.detail : (ev?.line ?? null),
                  isDim: (t.status === 'completed' && !isStale) || (!t.isCurrent && t.status === 'pending'),
                  isBold: t.isCurrent,
                })
              })}
              {plan.staleEarlier.map((e, i) =>
                listItem(k, { key: `milestone-stale-${i}`, glyph: G.warn, tone: 'warn', text: e.subject, right: 'verification stale', rightTone: 'warn', detail: e.line }),
              )}
              {plan.later > 0 ? <Text key="run-later" dimColor>{`${plan.later} more to come`}</Text> : null}
            </Box>
          </Box>
        ),
        // Stale verification: Claude is told to rerun the checks; or the files as they are now are accepted.
        plan !== null && (plan.staleEarlier.length > 0 || plan.tasks.some(t => t.evidence?.status === 'stale'))
          ? buttons(k, [{ key: 'evidence-accept', label: 'Accept files as they are', onPress: () => k.actions.acceptEvidence(null) }], 'run-evidence', true)
          : null,
        <Box key="run-fields" flexDirection="column">
          {field(k, {
            key: 'run-now',
            label: 'Now',
            content: (
              <Text wrap="truncate-end">
                <Text {...toneProps(STATE_MARK[m.nowState].tone)}>{`${STATE_MARK[m.nowState].glyph} `}</Text>
                <Text dimColor={m.nowState === 'idle' || m.nowState === 'ready' || m.nowState === 'thinking' ? true : undefined}>{m.now ?? 'Working'}</Text>
              </Text>
            ),
          })}
          {m.next === null ? null : field(k, { key: 'run-next', label: 'Next', content: <Text wrap="truncate-end">{m.next}</Text> })}
          {field(k, {
            key: 'run-checks',
            label: 'Checks',
            content:
              checks.length === 0 ? (
                <Text dimColor>None run yet</Text>
              ) : (
                <Text wrap="truncate-end">
                  {checks.map((c, i) => {
                    const s = CHECK_STATUS[c.status] ?? CHECK_STATUS.passed!
                    return (
                      <Text key={`run-check-${c.kind}`}>
                        {i > 0 ? '   ' : ''}
                        <Text {...toneProps(s.tone)}>{s.glyph}</Text>
                        {` ${c.label}`}
                      </Text>
                    )
                  })}
                </Text>
              ),
          })}
        </Box>,
      ]
    },
  })
}

// ---------------------------------------------------------------------------
// Quest log

function questCard(kit: Kit, quest: QuestView): RenderElement {
  const { Box, Text } = kit.ui
  const fraction = quest.levelSpan > 0 ? quest.intoLevel / quest.levelSpan : 0
  const toNext = quest.levelSpan - quest.intoLevel
  return card(kit, {
    key: 'quest',
    title: 'Quest',
    aside: quest.runXp > 0 ? `+${quest.runXp} XP this run` : undefined,
    footer: 'XP counts verified progress only: milestones done, checks turning green, finished plans and clean handoffs. Never lines written or tools used.',
    rows: k => [
      <Box key="quest-level" flexDirection="row" columnGap={2} alignItems="center">
        <Box flexShrink={0}>{levelBadge(k, { key: 'quest-badge', level: quest.level, fraction })}</Box>
        <Box flexGrow={1} flexShrink={1} {...clip(k)}>
          {meterBar(k, { key: 'quest-meter', fraction, tone: 'accent', width: Math.max(8, k.columns - 34), alt: `${quest.intoLevel} of ${quest.levelSpan} XP into level ${quest.level}` })}
        </Box>
        <Box flexShrink={0}>
          <Text dimColor>{`${toNext} XP to ${quest.level + 1}`}</Text>
        </Box>
      </Box>,
      ...quest.recent.map((r, i) => listItem(k, { key: `quest-award-${i}`, glyph: '+', tone: 'accent', text: r.text, right: `${r.xp} XP`, rightTone: 'muted' })),
      quest.recent.length === 0 ? emptyState(k, 'No XP yet. Finish a milestone or turn a check green.', 'quest-empty') : null,
      <Box key="quest-achievements" flexDirection="row" flexWrap="wrap" columnGap={2}>
        {quest.achievements.map(a => (
          <Text key={`quest-ach-${a.id}`} dimColor={a.unlockedAt === null ? true : undefined}>
            <Text color={a.unlockedAt === null ? undefined : 'claude'}>{`${a.unlockedAt === null ? G.starOpen : G.star} `}</Text>
            {a.name}
          </Text>
        ))}
      </Box>,
    ],
  })
}

// ---------------------------------------------------------------------------
// Validation

const CHECK_STATUS: Record<string, { glyph: string; tone: Tone }> = {
  passed: { glyph: G.ok, tone: 'good' },
  failed: { glyph: G.fail, tone: 'bad' },
  running: { glyph: G.run, tone: 'info' },
  blocked: { glyph: G.stop, tone: 'warn' },
  background: { glyph: G.ring, tone: 'muted' },
  stopped: { glyph: G.stop, tone: 'muted' },
}

function checkRow(kit: Kit, v: ValidationView): RenderElement {
  const s = CHECK_STATUS[v.status] ?? CHECK_STATUS.passed!
  const time = v.durationMs === null ? '' : fmt.duration(v.durationMs)
  const right =
    v.status === 'passed'
      ? time
      : v.status === 'failed'
        ? `failed${time === '' ? '' : ` · ${time}`}`
        : v.status === 'running'
          ? `running${time === '' ? '' : ` · ${time}`}`
          : v.status === 'background'
            ? 'in the background'
            : v.status
  const history = v.runs > 1 ? (v.isRecovered ? `passed after ${fmt.plural(v.failures, 'failure')}` : `${v.runs} runs`) : null
  const { Box, Text } = kit.ui
  const rightTone: Tone = v.status === 'failed' ? 'bad' : v.status === 'running' ? 'info' : 'muted'
  return (
    <Box key={`check-${v.kind}`} flexDirection="row" columnGap={1}>
      <Box width={2} flexShrink={0}>
        <Text {...toneProps(s.tone)}>{s.glyph}</Text>
      </Box>
      <Box flexGrow={1} flexShrink={1} flexDirection="column" {...clip(kit)}>
        <Text bold wrap="truncate-end">
          {v.label}
        </Text>
        <Text dimColor wrap="truncate-end">
          {[v.command, history].filter((x): x is string => x !== null).join(' · ')}
        </Text>
      </Box>
      {/* Every run of this check, oldest first: how the fixes went. */}
      {v.history.length > 1 ? <Box flexShrink={0}>{dots(kit, { key: `check-${v.kind}-dots`, statuses: v.history })}</Box> : null}
      <Box flexShrink={0}>
        <Text {...toneProps(rightTone)} dimColor={rightTone === 'muted' ? true : undefined}>
          {right}
        </Text>
      </Box>
    </Box>
  )
}

function validationCard(kit: Kit, view: ActivityView): RenderElement | null {
  if (view.validation.length === 0) return null
  const failing = view.validation.filter(v => v.status === 'failed').length
  return card(kit, {
    key: 'validation',
    title: 'Validation',
    aside: failing > 0 ? `${failing} failing` : view.validation.some(v => v.status === 'running') ? 'running' : 'passing',
    rows: k => view.validation.map(v => checkRow(k, v)),
  })
}

// ---------------------------------------------------------------------------
// The run's contexts

const END: Record<string, string> = {
  handoff: 'handed off',
  clear: 'cleared',
  exit: 'ended',
  resume: 'resumed elsewhere',
  logout: 'signed out',
  other: 'ended',
}

const projectOf = (root: string): string => root.split(/[\\/]/).filter(Boolean).pop() ?? root

function sessionItem(kit: Kit, s: ChainSessionView, isActive: boolean): RenderElement {
  const time = `${fmt.clock(s.startedAt)} → ${s.endedAt === null ? 'now' : fmt.clock(s.endedAt)}`
  return listItem(kit, {
    key: `session-${s.id}`,
    glyph: isActive ? G.dot : s.end === 'handoff' ? G.chevron : G.ok,
    tone: isActive ? 'info' : 'muted',
    text: spaced(kit, [`Session ${s.index}`, time, s.peakTokens > 0 && `${fmt.tokens(s.peakTokens)} peak`, !isActive && (END[s.end ?? 'other'] ?? 'ended')]),
    right: fmt.cost(s.costUsd),
    isDim: !isActive,
  })
}

function runItem(kit: Kit, r: ChainRunView, now: number): RenderElement {
  return listItem(kit, {
    key: `run-${r.id}`,
    glyph: G.ring,
    tone: 'muted',
    text: spaced(kit, [projectOf(r.root), fmt.when(r.startedAt, now), r.sessions.length > 1 && `${r.sessions.length} sessions`]),
    right: `${fmt.cost(r.costUsd)}${r.isCostPartial ? '+' : ''}`,
    isDim: true,
  })
}

/** Each session's peak context as a column, the handoff point as a dashed line: context saws up and down while the work carries on. */
function runChart(kit: Kit, run: ChainRunView, threshold: number | null, window: number | null): RenderElement | null {
  const { Box, Text } = kit.ui
  if (run.sessions.length < 2) return null
  const values = run.sessions.map(s => {
    const w = s.window ?? window
    return w === null || w <= 0 ? 0 : s.peakTokens / w
  })
  const marker = threshold !== null && window !== null && window > 0 ? threshold / window : null
  return (
    <Box key="run-chart" flexDirection="column">
      {columns(kit, { key: 'run-columns', values, marker, current: run.status === 'active' ? values.length - 1 : undefined, alt: `Peak context of each of the run's ${run.sessions.length} sessions` })}
      <Text dimColor wrap="truncate-end">
        {marker === null ? 'Peak context per session' : `Peak context per session · hands off at ${Math.round(marker * 100)}%`}
      </Text>
    </Box>
  )
}

function sessionsCard(kit: Kit, current: ChainRunView | null, g: GlanceModel): RenderElement {
  return card(kit, {
    key: 'run-sessions',
    title: current === null ? 'This run' : `Run ${current.number}`,
    aside: current === null ? undefined : `${current.handoffs > 0 ? `${fmt.plural(current.handoffs, 'handoff')} · ` : ''}${fmt.cost(current.costUsd)}${current.isCostPartial ? '+' : ''}`,
    footer: 'Costs are Claude Code’s own estimate.',
    rows: k =>
      current === null
        ? [emptyState(k, 'The run starts with the first response.', 'run-empty')]
        : [
            runChart(k, current, g.autopilot.isOn ? g.ctx.threshold : null, g.ctx.window),
            ...current.sessions.map((x, i) => sessionItem(k, x, i === current.sessions.length - 1 && current.status === 'active' && x.endedAt === null)),
          ],
  })
}

// ---------------------------------------------------------------------------
// The views

export function missionPage(kit: Kit, pane: PaneShell, view: ActivityView | undefined): RenderElement {
  if (view === undefined) return note(kit, 'Loading…', 'run-loading')
  return twoUp(
    kit,
    'mission-page',
    k => [runCard(k, view, !pane.settings.ui.reducedMotion)],
    k => [validationCard(k, view), view.quest === null ? null : questCard(k, view.quest)],
  )
}

/** Whether a fresh start is in play: then what it lacks is said in amber, otherwise quietly (it is how a run begins). */
export function isResumeRelevant(live: LiveModel, ops: OpsView, isOn: boolean): boolean {
  const state = live.autopilot.state
  return (isOn && state !== 'armed' && state !== 'off') || ops.cold.isArmed || ops.watchers.some(w => (w.status === 'armed' || w.status === 'due') && w.strategy !== 'warm')
}

export function handoffsPage(kit: Kit, pane: PaneShell, live: LiveModel | undefined, ops: OpsView | undefined, chain: ChainView | undefined, g: GlanceModel | undefined): RenderElement {
  if (live === undefined || ops === undefined || g === undefined) return note(kit, 'Loading…', 'handoffs-loading')
  const isAwaiting = live.autopilot.state === 'awaiting'
  return twoUp(
    kit,
    'handoffs-page',
    k => [
      live.handoff === null
        ? card(k, { key: 'last-handoff', title: 'Last handoff', rows: r => [emptyState(r, 'No handoff in this run yet.', 'handoff-none')] })
        : handoffCard(k, live.handoff),
      resumeCard(k, ops.resume, isAwaiting, isResumeRelevant(live, ops, pane.settings.autopilot.enabled)),
    ],
    k => [
      sessionsCard(k, chain?.current ?? null, g),
      chain === undefined || chain.history.length === 0 ? null : card(k, { key: 'history', title: 'Earlier runs', rows: r => chain.history.slice(0, 6).map(x => runItem(r, x, k.now)) }),
    ],
  )
}
