/**
 * Run on Claude Desktop. Mission: what the run is for, over the bar of its milestones; then the milestones as a path, and how
 * its checks went. Handoffs: the run's contexts as columns, whether a fresh one could start, what the last one left and what
 * was picked up, and the checkpoints one can go on from.
 *
 * The facts, the words and the actions are the plain look's (ui/pane/run.tsx, ui/pane/handoff.tsx).
 */

import type { RenderElement } from 'claude-code'

import type { ActivityView, ChainRunView, ChainView, CheckpointView, GlanceModel, HandoffCheckView, HandoffView, LiveModel, OpsView, PaneShell, QuestView, TrackStop } from '../../../types'
import * as fmt from '../../core/format'
import type { Kit } from '../kit'
import { LOOK as CHECK_LOOK, handoffAfter, resumeCard, scoreText } from '../pane/handoff'
import { KIND_GLYPH, TASK_LOOK, checkWords, hasStale, isResumeRelevant, milestoneWords, runItem, sessionItem } from '../pane/run'
import { buttons, card, clip, columns, dots, emptyState, field, listItem, note, opener, spaced, twoUp } from '../primitives'
import { G, toneProps } from '../theme'
import { glassUi } from './elements'
import * as draw from './ink'
import { type PathStop, lead, path, ringOf, stopWords } from './lead'
import { calm, pill, span } from './parts'
import { STATE_WORD } from './dashboard'
import { arranged, bead, kept, sunk, thinBar } from './shared'

// ---------------------------------------------------------------------------
// Mission

type Plan = NonNullable<ActivityView['mission']['plan']>

const STOP: Record<string, TrackStop> = { completed: 'done', in_progress: 'now', verifying: 'verify', waiting: 'held', blocked: 'held', pending: 'open' }

/** One stop a milestone: those before the ones that are shown are done, those after them to come. */
const trackOf = (p: Plan): TrackStop[] => [...Array.from({ length: p.earlier }, () => 'done' as const), ...p.tasks.map(t => STOP[t.status] ?? 'open'), ...Array.from({ length: p.later }, () => 'open' as const)]

function missionLead(kit: Kit, view: ActivityView, isAnimated: boolean): RenderElement {
  const m = view.mission
  const look = draw.STATE_HUE[m.nowState]
  const isLive = look.isLive && isAnimated
  const plan = m.plan
  return lead(kit, {
    key: 'run',
    section: 'run',
    hue: 'coral',
    head: k => {
      const { Text } = glassUi(k)
      return [
        pill(k, STATE_WORD[m.nowState], look.hue, { isOn: true, isPulsing: isLive }),
        <Text size="footnote" dimColor>
          {spaced(k, [`Session ${m.session}`, m.handoffs > 0 ? fmt.plural(m.handoffs, 'handoff') : null])}
        </Text>,
      ]
    },
    title: m.objective ?? (plan === null ? 'No milestones yet' : 'This run'),
    text: m.now ?? 'Working',
    meta: plan === null ? 'They appear here when Claude keeps a task list for the work.' : null,
    rows: k => {
      const { Box, Text } = glassUi(k)
      return plan === null
        ? []
        : [
            <Box key="run-strip" flexDirection="column" gap="xs" paddingTop="xs">
              {span(k, draw.milestones(trackOf(plan).join(','), isLive), 8, `${plan.done} of ${plan.total} milestones done`)}
              <Box flexDirection="row" justifyContent="space-between" columnGap={2}>
                <Box flexShrink={0}>
                  <Text size="footnote" weight="medium">
                    {plan.done === plan.total ? 'All milestones done' : `${plan.done} of ${fmt.plural(plan.total, 'milestone')}`}
                  </Text>
                </Box>
                {m.next === null ? null : (
                  <Box flexShrink={1} {...clip(k)}>
                    <Text size="footnote" dimColor wrap="truncate-end">
                      {`Next: ${m.next}`}
                    </Text>
                  </Box>
                )}
              </Box>
            </Box>,
          ]
    },
  })
}

function milestonesCard(kit: Kit, plan: Plan): RenderElement {
  const stops = (k: Kit): PathStop[] => [
    ...(plan.earlier > 0 ? [{ key: 'earlier', glyph: G.ok, tone: 'good' as const, isQuiet: true, isPast: true, content: stopWords(k, { text: `${plan.earlier} earlier done`, isDim: true }) }] : []),
    ...plan.staleEarlier.map((e, i) => ({ key: `stale-${i}`, glyph: G.warn, tone: 'warn' as const, isPast: true, content: stopWords(k, { text: e.subject, right: 'verification stale', rightTone: 'warn', detail: e.line }) })),
    ...plan.tasks.map((t, i) => {
      const m = milestoneWords(t)
      const isDone = t.status === 'completed'
      return {
        key: String(i),
        glyph: m.glyph,
        tone: m.tone,
        isLit: t.isCurrent && !isDone,
        isQuiet: t.status === 'pending',
        isPast: isDone,
        content: stopWords(k, { text: t.subject, right: m.word, rightTone: m.wordTone, detail: m.detail, isDim: (isDone && !m.isStale) || (!t.isCurrent && t.status === 'pending'), isBold: t.isCurrent }),
      }
    }),
    ...(plan.later > 0 ? [{ key: 'later', glyph: G.mid, tone: 'muted' as const, isQuiet: true, content: stopWords(k, { text: `${plan.later} more to come`, isDim: true }) }] : []),
  ]
  return card(kit, {
    key: 'milestones',
    title: 'Milestones',
    icon: 'flag',
    hue: 'coral',
    aside: `${plan.done} of ${plan.total}`,
    rows: k => [
      path(k, 'run-milestones', stops(k)),
      // Stale verification: Claude is told to rerun the checks; or the files as they are now are accepted.
      hasStale(plan) ? buttons(k, [{ key: 'evidence-accept', label: 'Accept files as they are', onPress: () => k.actions.acceptEvidence(null) }], 'run-evidence') : null,
    ],
  })
}

function checksCard(kit: Kit, view: ActivityView): RenderElement {
  const failing = view.validation.filter(v => v.status === 'failed').length
  const isRunning = view.validation.some(v => v.status === 'running')
  return card(kit, {
    key: 'validation',
    title: 'Checks',
    hue: failing > 0 ? 'red' : 'mint',
    icon: failing > 0 ? 'alert' : 'check',
    aside: view.validation.length === 0 ? undefined : failing > 0 ? `${failing} failing` : isRunning ? 'running' : 'passing',
    asideTone: failing > 0 ? 'bad' : isRunning ? 'info' : 'good',
    rows: k => {
      const { Box, Text } = glassUi(k)
      if (view.validation.length === 0) return [calm(k, 'run-checks-none', 'No check has run in this context yet', 'clock', 'steel')]
      return view.validation.map(v => {
        const s = checkWords(v)
        return kept(
          'row',
          <Box key={`check-${v.kind}`} flexDirection="row" alignItems="center" columnGap={1.2} paddingY="xs">
            {bead(k, s.glyph, s.tone)}
            <Box flexDirection="column" flexGrow={1} flexShrink={1} {...clip(k)}>
              <Text weight="medium" wrap="truncate-end">
                {v.label}
              </Text>
              <Text size="footnote" dimColor wrap="truncate-end">
                {s.under}
              </Text>
            </Box>
            {/* Every run of this check, oldest first: how the fixes went. */}
            {v.history.length > 1 ? <Box flexShrink={0}>{dots(k, { key: `check-${v.kind}-dots`, statuses: v.history })}</Box> : null}
            <Box flexShrink={0}>
              <Text size="footnote" tabular {...toneProps(s.rightTone)}>
                {s.right}
              </Text>
            </Box>
          </Box>,
        )
      })
    },
  })
}

function questCard(kit: Kit, quest: QuestView): RenderElement {
  const share = quest.levelSpan > 0 ? quest.intoLevel / quest.levelSpan : 0
  return card(kit, {
    key: 'quest',
    title: 'Quest',
    aside: quest.runXp > 0 ? `+${quest.runXp} XP this run` : undefined,
    footer: 'XP counts verified progress only: milestones done, checks turning green, finished plans and clean handoffs. Never lines written or tools used.',
    rows: k => {
      const { Box, Text } = glassUi(k)
      return [
        <Box key="quest-level" flexDirection="row" alignItems="center" gap="md">
          {ringOf(k, { share, value: String(quest.level), sub: 'level', hue: 'amber', to: 'coral', px: 92, alt: `Level ${quest.level}, ${Math.round(share * 100)}% of the way to the next` })}
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} gap="xs">
            <Text weight="semibold">{`${quest.levelSpan - quest.intoLevel} XP to level ${quest.level + 1}`}</Text>
            <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
              {quest.achievements.map(a => (
                <Text key={`quest-ach-${a.id}`} size="footnote" dimColor={a.unlockedAt === null ? true : undefined}>
                  <Text color={a.unlockedAt === null ? undefined : draw.flat('amber', 1)}>{`${a.unlockedAt === null ? G.starOpen : G.star} `}</Text>
                  {a.name}
                </Text>
              ))}
            </Box>
          </Box>
        </Box>,
        ...quest.recent.map((r, i) => listItem(k, { key: `quest-award-${i}`, glyph: '+', tone: 'accent', text: r.text, right: `${r.xp} XP` })),
        quest.recent.length === 0 ? emptyState(k, 'No XP yet. Finish a milestone or turn a check green.', 'quest-empty') : null,
      ]
    },
  })
}

export function glassMission(kit: Kit, pane: PaneShell, view: ActivityView | undefined): RenderElement {
  if (view === undefined) return note(kit, 'Loading…', 'run-loading')
  const { Box } = glassUi(kit)
  const plan = view.mission.plan
  const beside = (k: Kit) => [checksCard(k, view), view.quest === null ? null : questCard(k, view.quest)]
  return (
    <Box key="mission-page" flexDirection="column" gap="sm">
      {missionLead(kit, view, !pane.settings.ui.reducedMotion)}
      {plan === null ? beside(kit).filter((c): c is RenderElement => c !== null) : twoUp(kit, 'mission-cards', k => [milestonesCard(k, plan)], beside)}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Handoffs

/** The run's contexts, each a column as tall as it got, and whether a fresh one could start now. */
function contextsLead(kit: Kit, run: ChainRunView | null, g: GlanceModel, ready: { word: string; hue: draw.Hue } | null): RenderElement {
  const threshold = g.autopilot.isOn ? g.ctx.threshold : null
  const window = g.ctx.window
  const mark = threshold !== null && window !== null && window > 0 ? threshold / window : null
  const values = (run?.sessions ?? []).map(s => {
    const w = s.window ?? window
    return w === null || w <= 0 ? 0 : s.peakTokens / w
  })
  return lead(kit, {
    key: 'run-sessions',
    section: 'run',
    hue: 'coral',
    head: k => [ready === null ? null : pill(k, ready.word, ready.hue)],
    title: run === null ? 'No run yet' : `Run ${run.number}`,
    text: run === null ? 'The run starts with the first response.' : spaced(kit, [fmt.plural(run.sessions.length, 'context'), run.handoffs > 0 ? fmt.plural(run.handoffs, 'handoff') : 'no handoff yet', `${fmt.cost(run.costUsd)}${run.isCostPartial ? '+' : ''}`]),
    meta: run === null || mark === null ? null : `Hands off at ${Math.round(mark * 100)}% of the context`,
    help: run === null ? undefined : { about: 'what a run costs', text: 'Each column is one context of the run, as full as it got; the dashed line is where it hands off. Costs are Claude Code’s own estimate.' },
    ...(values.length < 2
      ? {}
      : {
          side: {
            width: 52,
            rows: k => [columns(k, { key: 'run-columns', values, marker: mark, current: run?.status === 'active' ? values.length - 1 : undefined, alt: `Peak context of each of the run's ${values.length} sessions` })],
          },
        }),
  })
}

/** One of the two lists of a handoff, with its score. */
function scored(k: Kit, key: string, title: string, prefix: string, checks: readonly HandoffCheckView[]): RenderElement {
  const { Box, Text } = glassUi(k)
  const counted = checks.filter(c => c.state !== 'none')
  const done = counted.filter(c => c.state === 'ok').length
  return (
    <Box key={key} flexDirection="column" gap="sm" width="0%" flexGrow={1} minWidth={30}>
      <Box flexDirection="column" gap="xs">
        <Box flexDirection="row" justifyContent="space-between" alignItems="center" columnGap={2}>
          <Box flexShrink={1} {...clip(k)}>
            <Text weight="medium" wrap="truncate-end">
              {title}
            </Text>
          </Box>
          <Box flexShrink={0}>
            <Text weight="semibold" tabular {...toneProps(done === counted.length ? 'good' : 'warn')}>
              {scoreText(checks)}
            </Text>
          </Box>
        </Box>
        {thinBar(k, `${key}-bar`, counted.length === 0 ? 0 : done / counted.length, done === counted.length ? 'mint' : 'amber')}
      </Box>
      {arranged(
        k,
        key,
        checks.map(c => {
          const look = CHECK_LOOK[c.state]
          return listItem(k, { key: `${prefix}-${c.id}`, glyph: look.glyph, tone: look.tone, text: c.label, detail: c.detail, isDim: c.state === 'none' })
        }),
      )}
    </Box>
  )
}

function lastHandoffCard(kit: Kit, view: HandoffView): RenderElement {
  const next = view.toSession ?? view.fromSession + 1
  return card(kit, {
    key: 'last-handoff',
    title: 'Last handoff',
    aside: `Session ${view.fromSession}${view.toSession === null ? '' : ` ${G.chevron} ${view.toSession}`} · ${fmt.clock(view.at)}`,
    footer: 'Counted from the tool calls Control Room saw, never from what Claude said.',
    rows: k => {
      const { Box } = glassUi(k)
      const isPair = view.continuity !== null && k.columns >= 66
      const half: Kit = isPair ? { ...k, columns: Math.floor(k.columns / 2) - 2 } : k
      return [
        <Box key="handoff-lists" flexDirection="row" flexWrap="wrap" alignItems="flex-start" gap="md">
          {scored(half, 'handoff-left', 'Left for the fresh context', 'health', view.health)}
          {view.continuity === null ? null : scored(half, 'handoff-picked', `Picked up in session ${next}`, 'continuity', view.continuity)}
        </Box>,
        view.continuity !== null
          ? null
          : view.isChecking
            ? note(k, `Picked up: checked when session ${next}'s first turn ends.`, 'handoff-checking')
            : view.via === 'compact'
              ? note(k, 'The context was compacted, so the work carried on in the same session.', 'handoff-compact')
              : null,
        ...handoffAfter(k, view),
      ]
    },
  })
}

/** A checkpoint opened in place: how the run stood, what differs since, and the way on from it. */
function checkpointDetail(k: Kit, c: CheckpointView, d: NonNullable<CheckpointView['detail']>): RenderElement {
  const { Text } = glassUi(k)
  const inner: Kit = { ...k, columns: Math.max(16, k.columns - 4) }
  const said = (key: string, label: string, text: string | null) => (text === null || text === '' ? null : field(inner, { key: `${c.id}-${key}`, label, content: <Text wrap="wrap">{text}</Text> }))
  return sunk(inner, `checkpoint-${c.id}-detail`, [
    said('done', 'Done', `${c.done} of ${c.total} · session ${c.session}`),
    said('goal', 'Objective', d.objective),
    ...d.milestones.map((m, i) => {
      const t = TASK_LOOK[m.status] ?? TASK_LOOK.pending!
      return listItem(inner, { key: `${c.id}-m-${i}`, glyph: t.glyph, tone: t.tone, text: m.subject, ...(t.word === undefined ? {} : { right: t.word }), isDim: m.status === 'completed' })
    }),
    said('git', 'Git', d.git),
    said('notes', 'Notes', d.notes),
    said('open', 'Open', d.open.join('; ')),
    said('running', 'Running', d.running.join('; ')),
    ...(d.differs === null
      ? [note(inner, 'Comparing with the files as they are now…', `${c.id}-reading`)]
      : d.differs.length === 0
        ? [said('since', 'Since', 'Nothing Project Sentinel can see has changed')]
        : d.differs.map((x, i) => listItem(inner, { key: `${c.id}-since-${i}`, glyph: G.warn, tone: 'warn', text: x, isWrapped: true }))),
    buttons(
      inner,
      [
        { key: `checkpoint-go-${c.id}`, label: 'Continue from here', isPrimary: true, onPress: () => k.actions.checkpointContinue(c.id, k.surface) },
        { key: `checkpoint-resume-${c.id}`, label: 'Copy its resume command', isHidden: d.resume === null, onPress: () => k.actions.copy(d.resume ?? '', k.surface) },
      ],
      `${c.id}-actions`,
    ),
    note(inner, 'Continuing puts a prompt in the box for you to read and send. No file is put back, and nothing in Git changes.', `${c.id}-note`),
  ])
}

function checkpointsCard(kit: Kit, list: readonly CheckpointView[]): RenderElement {
  return card(kit, {
    key: 'checkpoints',
    title: 'Checkpoints',
    aside: list.length === 0 ? undefined : String(list.length),
    footer: 'How the run stood at each handoff and verified milestone: a record, not a copy of your files.',
    rows: k => {
      const { Box, Text } = glassUi(k)
      const inner: Kit = { ...k, columns: Math.max(16, k.columns - 4) }
      return [
        list.length === 0
          ? calm(k, 'checkpoints-none', 'None yet. One is taken at each handoff and verified milestone.', 'flag', 'violet')
          : path(
              k,
              'checkpoints-path',
              list.map(c => {
                const look = KIND_GLYPH[c.kind]
                const d = c.detail
                return {
                  key: c.id,
                  glyph: look.glyph,
                  tone: look.tone,
                  content: [
                    <Box key={`checkpoint-${c.id}-line`} flexDirection="row" alignItems="center" columnGap={2}>
                      <Box flexGrow={1} flexShrink={1} {...clip(k)}>
                        {opener({ ...inner, columns: inner.columns - 10 }, { key: `checkpoint-${c.id}`, label: `${c.id} · ${c.why}`, isOpen: d !== null, onPress: () => k.actions.checkpointOpen(d === null ? c.id : null) })}
                      </Box>
                      <Box flexShrink={0}>
                        <Text size="footnote" dimColor tabular>
                          {fmt.when(c.at, k.now)}
                        </Text>
                      </Box>
                    </Box>,
                    d === null ? null : checkpointDetail(inner, c, d),
                  ],
                }
              }),
            ),
        buttons(k, [{ key: 'checkpoint-take', label: 'Take one now', onPress: () => k.actions.checkpointTake() }], 'checkpoints-actions'),
      ]
    },
  })
}

export function glassHandoffs(kit: Kit, pane: PaneShell, live: LiveModel | undefined, ops: OpsView | undefined, chain: ChainView | undefined, g: GlanceModel | undefined): RenderElement {
  if (live === undefined || ops === undefined || g === undefined) return note(kit, 'Loading…', 'handoffs-loading')
  const { Box } = glassUi(kit)
  const run = chain?.current ?? null
  const isRelevant = isResumeRelevant(live, ops, pane.settings.autopilot.enabled)
  const ready = ops.resume.isHealthy ? { word: 'Ready to resume', hue: 'mint' as const } : isRelevant ? { word: 'Not ready to resume', hue: 'amber' as const } : null
  const last = (k: Kit) => (live.handoff === null ? card(k, { key: 'last-handoff', title: 'Last handoff', rows: r => [calm(r, 'handoff-none', 'No handoff in this run yet', 'handoff', 'steel')] }) : lastHandoffCard(k, live.handoff))
  const resume = (k: Kit) => resumeCard(k, ops.resume, live.autopilot.state === 'awaiting', isRelevant)
  const points = (k: Kit) => checkpointsCard(k, chain?.checkpoints ?? [])
  const sessions = (k: Kit) =>
    run === null
      ? null
      : card(k, { key: 'run-contexts', title: 'Its contexts', icon: 'context', hue: 'sky', aside: String(run.sessions.length), rows: r => run.sessions.map((x, i) => sessionItem(r, x, i === run.sessions.length - 1 && run.status === 'active' && x.endedAt === null)) })
  const earlier = (k: Kit) => (chain === undefined || chain.history.length === 0 ? null : card(k, { key: 'history', title: 'Earlier runs', rows: r => chain.history.slice(0, 6).map(x => runItem(r, x, k.now)) }))
  return (
    <Box key="handoffs-page" flexDirection="column" gap="sm">
      {contextsLead(kit, run, g, ready)}
      {twoUp(
        kit,
        'handoffs-cards',
        k => [last(k), resume(k)],
        k => [points(k), sessions(k), earlier(k)],
        k => [last(k), resume(k), points(k), sessions(k), earlier(k)],
      )}
    </Box>
  )
}
