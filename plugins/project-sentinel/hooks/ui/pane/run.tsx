/**
 * Run: what the work is for, how far it is, and what is planned for it.
 *
 *   Mission      the objective, its milestones with their evidence, how the checks went
 *   Operations   decisions, queued work, watchers, the budget (ui/pane/operations.tsx)
 *   Handoffs     the latest handoff and what the fresh context picked up, what one would get now, the run's contexts
 */

import type { RenderElement } from 'claude-code'

import type { ActivityView, ChainRunView, ChainSessionView, ChainView, CheckpointView, GlanceModel, LiveModel, OpsView, PaneShell, QuestView, Tone, ValidationView } from '../../../types'
import * as fmt from '../../core/format'
import type { Kit } from '../kit'
import { buttons, card, clip, columns, dots, emptyState, field, levelBadge, listItem, meterBar, note, opener, spaced, twoUp, workTrack } from '../primitives'
import { G, STATE_MARK, toneProps } from '../theme'
import { handoffCard, resumeCard } from './handoff'

/** How a milestone reads in the run's list: its glyph, tone, and a word for the states a glyph alone would not say. */
export const TASK_LOOK: Record<string, { glyph: string; tone: Tone; word?: string }> = {
  completed: { glyph: G.ok, tone: 'good' },
  in_progress: { glyph: G.arrow, tone: 'info' },
  verifying: { glyph: G.verify, tone: 'info', word: 'verifying' },
  waiting: { glyph: G.wait, tone: 'info', word: 'waiting' },
  blocked: { glyph: G.stop, tone: 'bad', word: 'blocked' },
  pending: { glyph: G.ring, tone: 'muted' },
}

type PlanTask = NonNullable<ActivityView['mission']['plan']>['tasks'][number]

/** What a milestone's line says: its mark, a word for what a mark alone would not tell, and the words under it. */
export function milestoneWords(t: PlanTask): { glyph: string; tone: Tone; word: string | undefined; wordTone: Tone; detail: string | null; isStale: boolean } {
  const look = TASK_LOOK[t.status] ?? TASK_LOOK.pending!
  const ev = t.evidence
  // A finished milestone whose files changed since it was verified: amber, with what changed and what to rerun.
  const isStale = ev !== null && ev.status === 'stale'
  const isUnderWay = t.isCurrent && t.status === 'in_progress'
  return {
    glyph: isStale ? G.warn : isUnderWay ? G.arrow : look.glyph,
    tone: isStale ? 'warn' : isUnderWay ? 'info' : look.tone,
    word: isStale ? 'verification stale' : (look.word ?? (ev?.status === 'changing' ? 'being changed' : undefined)),
    wordTone: isStale ? 'warn' : t.status === 'blocked' ? 'bad' : t.status === 'waiting' ? 'info' : 'muted',
    // What it waits for, how it is being verified, or what became of its evidence.
    detail: t.status === 'blocked' || t.status === 'waiting' || t.status === 'verifying' ? t.detail : (ev?.line ?? null),
    isStale,
  }
}

/** Whether a finished milestone's files changed since it was verified, shown here or not. */
export const hasStale = (plan: ActivityView['mission']['plan']): boolean => plan !== null && (plan.staleEarlier.length > 0 || plan.tasks.some(t => t.evidence?.status === 'stale'))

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
                const m = milestoneWords(t)
                return listItem(k, {
                  key: `milestone-${i}`,
                  glyph: m.glyph,
                  tone: m.tone,
                  text: t.subject,
                  right: m.word,
                  rightTone: m.wordTone,
                  detail: m.detail,
                  isDim: (t.status === 'completed' && !m.isStale) || (!t.isCurrent && t.status === 'pending'),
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
        hasStale(plan)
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

export const CHECK_STATUS: Record<string, { glyph: string; tone: Tone }> = {
  passed: { glyph: G.ok, tone: 'good' },
  failed: { glyph: G.fail, tone: 'bad' },
  running: { glyph: G.run, tone: 'info' },
  blocked: { glyph: G.stop, tone: 'warn' },
  background: { glyph: G.ring, tone: 'muted' },
  stopped: { glyph: G.stop, tone: 'muted' },
}

/** What a check's line says: how it went and how long it took, and the runs behind it. */
export function checkWords(v: ValidationView): { glyph: string; tone: Tone; right: string; rightTone: Tone; under: string } {
  const s = CHECK_STATUS[v.status] ?? CHECK_STATUS.passed!
  const time = v.durationMs === null ? '' : fmt.duration(v.durationMs)
  const timed = (word: string): string => `${word}${time === '' ? '' : ` · ${time}`}`
  const right = v.status === 'passed' ? time : v.status === 'failed' ? timed('failed') : v.status === 'running' ? timed('running') : v.status === 'background' ? 'in the background' : v.status
  const history = v.runs > 1 ? (v.isRecovered ? `passed after ${fmt.plural(v.failures, 'failure')}` : `${v.runs} runs`) : null
  return { ...s, right, rightTone: v.status === 'failed' ? 'bad' : v.status === 'running' ? 'info' : 'muted', under: [v.command, history].filter((x): x is string => x !== null).join(' · ') }
}

function checkRow(kit: Kit, v: ValidationView): RenderElement {
  const s = checkWords(v)
  const { Box, Text } = kit.ui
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
          {s.under}
        </Text>
      </Box>
      {/* Every run of this check, oldest first: how the fixes went. */}
      {v.history.length > 1 ? <Box flexShrink={0}>{dots(kit, { key: `check-${v.kind}-dots`, statuses: v.history })}</Box> : null}
      <Box flexShrink={0}>
        <Text {...toneProps(s.rightTone)} dimColor={s.rightTone === 'muted' ? true : undefined}>
          {s.right}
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

/** What each context of a run got to, as a share of its window: the bars of its chart. */
export const sessionShares = (run: ChainRunView, window: number | null): number[] =>
  run.sessions.map(s => {
    const w = s.window ?? window
    return w === null || w <= 0 ? 0 : s.peakTokens / w
  })

/** Whether the last context of a run is the one under way. */
export const isSessionActive = (run: ChainRunView, i: number): boolean => i === run.sessions.length - 1 && run.status === 'active' && run.sessions[i]!.endedAt === null

/**
 * What is known of one context of a run: how it ended, when and how long, how full it got, its turns and cost, and how far the
 * milestones were. Only what was recorded: a figure nobody has is left out, never drawn as zero.
 */
export function sessionFacts(s: ChainSessionView, input: { isActive: boolean; window: number | null; milestones: { done: number; total: number } | null; now: number }): { title: string; lines: string[] } {
  const w = s.window ?? input.window
  const minutes = ((s.endedAt ?? input.now) - s.startedAt) / 60_000
  const lines = [
    `${fmt.when(s.startedAt, input.now)} → ${s.endedAt === null ? 'now' : fmt.when(s.endedAt, input.now)}, ${minutes < 1 ? 'under a minute' : fmt.minutes(minutes)}`,
    s.peakTokens <= 0 ? null : `Filled to ${fmt.tokens(s.peakTokens)}${w === null || w <= 0 ? ' tokens' : ` of ${fmt.tokens(w)} tokens, ${fmt.percent((s.peakTokens / w) * 100)}`}`,
    [s.turns > 0 ? fmt.plural(s.turns, 'turn') : null, s.costUsd === null ? null : fmt.cost(s.costUsd)].filter(Boolean).join(' · '),
    input.milestones === null || input.milestones.total === 0 ? null : `${input.milestones.done} of ${fmt.plural(input.milestones.total, 'milestone')} done${input.isActive ? '' : ' by then'}`,
    s.transitions === 0 ? null : `Compacted ${s.transitions === 1 ? 'once' : `${s.transitions} times`}`,
  ]
  return { title: `Session ${s.index} · ${input.isActive ? 'under way' : (END[s.end ?? 'other'] ?? 'ended')}`, lines: lines.filter((l): l is string => l !== null && l !== '') }
}

/** How far the run's milestones were when a context ended, as its last checkpoint has it; the run's own count for the one under way. */
export function milestonesAt(chain: ChainView | undefined, session: number, work: GlanceModel['work'], isActive: boolean): { done: number; total: number } | null {
  if (isActive && work !== null) return { done: work.done, total: work.total }
  const at = (chain?.checkpoints ?? []).filter(c => c.session === session).reduce<CheckpointView | null>((last, c) => (last === null || c.at > last.at ? c : last), null)
  return at === null ? null : { done: at.done, total: at.total }
}

export function sessionItem(kit: Kit, s: ChainSessionView, isActive: boolean): RenderElement {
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

export function runItem(kit: Kit, r: ChainRunView, now: number): RenderElement {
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
  const values = sessionShares(run, window)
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

/** The run's contexts: the chart, then each in a line. `most`: only the latest so many, with a way to all of them (the Dashboard). */
export function sessionsCard(kit: Kit, current: ChainRunView | null, g: GlanceModel, most?: number): RenderElement {
  const earlier = most === undefined || current === null ? 0 : Math.max(0, current.sessions.length - most)
  return card(kit, {
    key: 'run-sessions',
    title: current === null ? 'This run' : `Run ${current.number}`,
    aside: current === null ? undefined : `${current.handoffs > 0 ? `${fmt.plural(current.handoffs, 'handoff')} · ` : ''}${fmt.cost(current.costUsd)}${current.isCostPartial ? '+' : ''}`,
    footer: 'Costs are Claude Code’s own estimate.',
    ...(most === undefined ? {} : { link: { label: 'Handoffs', onPress: () => kit.actions.setTab('run', 'handoffs') } }),
    rows: k =>
      current === null
        ? [emptyState(k, 'The run starts with the first response.', 'run-empty')]
        : [
            runChart(k, current, g.autopilot.isOn ? g.ctx.threshold : null, g.ctx.window),
            earlier === 0 ? null : note(k, `${fmt.plural(earlier, 'earlier session')} in Run ${G.chevron} Handoffs.`, 'sessions-earlier'),
            ...current.sessions.map((x, i) => (i < earlier ? null : sessionItem(k, x, isSessionActive(current, i)))),
          ],
  })
}

// ---------------------------------------------------------------------------
// Checkpoints

export const KIND_GLYPH: Record<CheckpointView['kind'], { glyph: string; tone: Tone }> = { handoff: { glyph: G.chevron, tone: 'info' }, cleared: { glyph: G.chevron, tone: 'muted' }, milestone: { glyph: G.ok, tone: 'good' }, manual: { glyph: G.dot, tone: 'accent' } }

function checkpointBlock(k: Kit, c: CheckpointView): RenderElement {
  const { Box, Text } = k.ui
  const look = KIND_GLYPH[c.kind]
  const d = c.detail
  const line = (key: string, label: string, text: string | null) => (text === null || text === '' ? null : field(k, { key: `${c.id}-${key}`, label, content: <Text wrap="wrap">{text}</Text> }))
  return (
    <Box key={`checkpoint-${c.id}`} flexDirection="column">
      <Box flexDirection="row" columnGap={1}>
        <Box width={2} flexShrink={0}>
          <Text {...toneProps(look.tone)}>{look.glyph}</Text>
        </Box>
        <Box flexGrow={1} flexShrink={1} {...clip(k)}>
          {opener(k, { key: `checkpoint-${c.id}`, label: `${c.id}  ${c.why}`, isOpen: d !== null, onPress: () => k.actions.checkpointOpen(d === null ? c.id : null) })}
        </Box>
        <Box flexShrink={0}>
          <Text dimColor>{fmt.when(c.at, k.now)}</Text>
        </Box>
      </Box>
      {d === null ? null : (
        <Box key={`checkpoint-${c.id}-detail`} flexDirection="column" marginLeft={3} rowGap={0}>
          {line('done', 'Done', `${c.done} of ${c.total} · session ${c.session}`)}
          {line('goal', 'Objective', d.objective)}
          {d.milestones.map((m, i) => {
            const t = TASK_LOOK[m.status] ?? TASK_LOOK.pending!
            return listItem(k, { key: `${c.id}-m-${i}`, glyph: t.glyph, tone: t.tone, text: m.subject, ...(t.word === undefined ? {} : { right: t.word }), isDim: m.status === 'completed' })
          })}
          {line('git', 'Git', d.git)}
          {line('notes', 'Notes', d.notes)}
          {line('open', 'Open', d.open.join('; '))}
          {line('running', 'Running', d.running.join('; '))}
          {d.differs === null
            ? note(k, 'Comparing with the files as they are now…', `${c.id}-reading`)
            : d.differs.length === 0
              ? line('since', 'Since', 'Nothing Project Sentinel can see has changed')
              : d.differs.map((x, i) => listItem(k, { key: `${c.id}-since-${i}`, glyph: G.warn, tone: 'warn', text: x, isWrapped: true }))}
          {buttons(
            k,
            [
              { key: `checkpoint-go-${c.id}`, label: 'Continue from here', isPrimary: true, onPress: () => k.actions.checkpointContinue(c.id, k.surface) },
              { key: `checkpoint-resume-${c.id}`, label: 'Copy its resume command', isHidden: d.resume === null, onPress: () => k.actions.copy(d.resume ?? '', k.surface) },
            ],
            `${c.id}-actions`,
          )}
          {note(k, 'Continuing puts a prompt in the box for you to read and send. No file is put back, and nothing in Git changes.', `${c.id}-note`)}
        </Box>
      )}
    </Box>
  )
}

function checkpointsCard(kit: Kit, list: readonly CheckpointView[]): RenderElement {
  return card(kit, {
    key: 'checkpoints',
    title: 'Checkpoints',
    aside: list.length === 0 ? undefined : String(list.length),
    footer: 'How the run stood at each handoff and verified milestone: a record, not a copy of your files.',
    rows: k => [
      ...(list.length === 0 ? [emptyState(k, 'None yet. One is taken at each handoff and verified milestone.', 'checkpoints-none')] : list.map(c => checkpointBlock(k, c))),
      buttons(k, [{ key: 'checkpoint-take', label: 'Take one now', onPress: () => k.actions.checkpointTake() }], 'checkpoints-actions'),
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
      checkpointsCard(k, chain?.checkpoints ?? []),
      sessionsCard(k, chain?.current ?? null, g),
      chain === undefined || chain.history.length === 0 ? null : card(k, { key: 'history', title: 'Earlier runs', rows: r => chain.history.slice(0, 6).map(x => runItem(r, x, k.now)) }),
    ],
  )
}
