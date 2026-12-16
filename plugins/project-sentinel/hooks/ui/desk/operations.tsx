/**
 * Run → Operations on Claude Desktop: what needs the person, then work for later, what the run waits for, its limits and
 * what it did lately. The facts, the choices and the actions are the terminal's (ui/pane/operations.tsx); what each card is
 * for waits behind its information mark.
 */

import type { RenderElement } from 'claude-code'

import type { DecisionView, OpsView, PaneShell, QueueItemView, QueueTarget, WatchStrategy, WatcherView } from '../../../types'
import * as fmt from '../../core/format'
import { clockAhead } from '../../features/when'
import type { Kit } from '../kit'
import {
  ABOUT,
  AT_LIMIT,
  SCOUT,
  STATUS_LOOK,
  STRATEGIES,
  TARGETS,
  budgetAside,
  decisionMeta,
  isOpen,
  limitsOf,
  opsNotices,
  queueActions,
  queueDoneWords,
  reachedWords,
  watcherActions,
  watcherCaution,
  watcherDecided,
  watcherFrom,
  watcherHow,
  watcherWhen,
  watchersDoneWords,
} from '../pane/operations'
import { clip, spaced } from '../primitives'
import { toneProps } from '../theme'
import { glassUi } from './elements'
import * as draw from './ink'
import type { Icon } from './ink'
import { actions, calm, choice, iconActions, iconOf, layer, lift, notice, panel, ruled, span, split, switchRow } from './parts'

/** A quiet line of words. */
function words(kit: Kit, key: string, text: string, tone: 'muted' | 'warn' = 'muted'): RenderElement {
  const { Box, Text } = glassUi(kit)
  return (
    <Box key={key}>
      <Text size="footnote" {...toneProps(tone)} wrap="wrap">
        {text}
      </Text>
    </Box>
  )
}

/** A sunk place in a card: a form, a thing with its own controls. */
function sunk(kit: Kit, key: string, children: readonly (RenderElement | null)[]): RenderElement {
  const { Box } = glassUi(kit)
  return (
    <Box key={key} flexDirection="column">
      {layer(kit, draw.well())}
      <Box flexDirection="column" paddingX="md" paddingY="md" gap="sm">
        {lift(kit)}
        {children.filter((c): c is RenderElement => c !== null)}
      </Box>
    </Box>
  )
}

/** One thing of a list: its sign, its words and the line under them, when, and its small controls. */
function item(kit: Kit, input: { key: string; icon: Icon; hue: draw.Hue; text: string; detail: string; right?: string; controls: RenderElement | null; below?: RenderElement | null }): RenderElement {
  const { Box, Text } = glassUi(kit)
  return (
    <Box key={input.key} flexDirection="column" gap="xs" paddingY="xs">
      <Box flexDirection="row" alignItems="center" columnGap={1}>
        {iconOf(kit, input.icon, input.hue)}
        <Box flexDirection="column" flexGrow={1} flexShrink={1} {...clip(kit)}>
          <Text maxLines={2}>{input.text}</Text>
          <Text size="footnote" dimColor maxLines={2}>
            {input.detail}
          </Text>
        </Box>
        {input.right === undefined ? null : (
          <Box flexShrink={0}>
            <Text size="footnote" weight="medium" tabular>
              {input.right}
            </Text>
          </Box>
        )}
        {input.controls}
      </Box>
      {input.below ?? null}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Decisions

function decision(k: Kit, d: DecisionView): RenderElement {
  const { Box, Text, Input } = glassUi(k)
  const isAnswered = d.status !== 'open'
  const hue: draw.Hue = isAnswered ? 'mint' : d.isBlocking ? 'red' : 'amber'
  return sunk(k, `dec-${d.id}`, [
    <Box flexDirection="row" alignItems="flex-start" columnGap={1}>
      {iconOf(k, isAnswered ? 'check' : 'decision', hue, 20)}
      <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
        <Text weight="semibold" wrap="wrap">
          {d.question}
        </Text>
        <Text size="footnote" dimColor wrap="wrap">
          {spaced(k, [...decisionMeta(d), isAnswered ? 'answered' : null])}
        </Text>
      </Box>
    </Box>,
    d.context === null ? null : (
      <Text dimColor wrap="wrap">
        {d.context}
      </Text>
    ),
    isAnswered ? <Text wrap="wrap">{`Your answer: ${d.answer ?? ''}`}</Text> : null,
    isAnswered && d.route !== null ? words(k, `dec-${d.id}-route`, d.route) : null,
    isAnswered
      ? actions(k, `dec-${d.id}-acts`, [{ key: `dec-${d.id}-now`, label: d.status === 'unsure' ? 'Send again' : 'Send now', icon: 'send', onPress: () => k.actions.answerNow(d.id), isHidden: d.status === 'sending' || d.isBlocking }])
      : actions(k, `dec-${d.id}-opts`, [
          ...d.options.map((o, i) => ({ key: `dec-${d.id}-opt-${i}`, label: o, onPress: () => k.actions.answer(d.id, o), kind: 'chosen' as const, hue: 'sky' as const })),
          { key: `dec-${d.id}-withdraw`, label: 'Not needed', onPress: () => k.actions.withdraw(d.id) },
        ]),
    !isAnswered && d.allowText && Input !== undefined ? (
      <Input key={`dec-${d.id}-text`} value="" rows={2} placeholder={d.options.length === 0 ? 'Your answer' : 'Or say something else'} submitLabel="Answer" onSubmit={text => k.actions.answer(d.id, text)} />
    ) : null,
  ])
}

function reviewCard(kit: Kit, pane: PaneShell, ops: OpsView): RenderElement {
  const open = ops.decisions.filter(d => d.status === 'open')
  const rest = ops.decisions.filter(d => d.status !== 'open')
  return panel(kit, {
    key: 'ops-review',
    title: 'Decisions',
    icon: 'decision',
    hue: open.length > 0 ? 'amber' : 'sky',
    aside: open.length === 0 ? undefined : `${open.length} for you`,
    asideTone: 'warn',
    help: { about: 'decisions', text: ABOUT.review },
    rows: k => [
      ...open.map(d => decision(k, d)),
      ...rest.map(d => decision(k, d)),
      open.length + rest.length === 0 ? calm(k, 'ops-review-none', 'No decisions waiting') : null,
      switchRow(k, {
        key: 'ops-decisions',
        label: 'Let Claude leave decisions here',
        isOn: pane.settings.ops.decisions,
        hue: 'sky',
        help: { about: 'leaving decisions here', text: pane.settings.ops.decisions ? 'Offered to Claude as a tool, for choices that are yours.' : 'Off: Claude asks you directly instead.' },
        onPress: () => k.actions.update(d => void (d.ops.decisions = !d.ops.decisions)),
      }),
    ],
  })
}

// ---------------------------------------------------------------------------
// Mission queue

const QUEUE_ICON: Record<string, Icon> = { up: 'up', down: 'down', edit: 'edit', now: 'send', delete: 'trash' }
const QUEUE_WORD: Record<string, string> = { up: 'Move up', down: 'Move down' }

function queued(k: Kit, ops: OpsView, q: QueueItemView, index: number, total: number): RenderElement {
  const { Input } = glassUi(k)
  const isEditing = ops.ui.editing === q.id
  const isGoing = q.status === 'due' || q.status === 'sending'
  return item(k, {
    key: `q-${q.id}`,
    icon: q.status === 'unsure' ? 'alert' : isGoing ? 'send' : 'queue',
    hue: q.status === 'unsure' ? 'amber' : isGoing ? 'sky' : 'coral',
    text: q.text.split('\n')[0] ?? q.text,
    detail: spaced(k, [q.id, q.when]),
    controls: isEditing
      ? null
      : iconActions(
          k,
          `q-${q.id}-buttons`,
          queueActions(k, q, index, total).map(a => {
            const what = a.key.slice(`q-${q.id}-`.length)
            return { ...a, label: QUEUE_WORD[what] ?? a.label, icon: QUEUE_ICON[what] ?? 'edit' }
          }),
        ),
    below:
      isEditing && Input !== undefined
        ? sunk(k, `q-${q.id}-edit`, [
            <Input key={`q-${q.id}-text`} value={q.text} rows={2} submitLabel="Save" onSubmit={text => k.actions.queueEdit(q.id, text)} />,
            choice(k, { key: `q-${q.id}-target`, label: 'Deliver', value: q.target, options: TARGETS, onSelect: v => k.actions.queueRetarget(q.id, v as QueueTarget) }),
            actions(k, `q-${q.id}-edit-acts`, [{ key: `q-${q.id}-done`, label: 'Done', icon: 'check', onPress: () => k.actions.editQueue(null) }]),
          ])
        : null,
  })
}

function queueCard(kit: Kit, ops: OpsView): RenderElement {
  const { Input } = glassUi(kit)
  const target = TARGETS.find(t => t.value === ops.ui.queueTarget) ?? TARGETS[0]!
  return panel(kit, {
    key: 'ops-queue',
    title: 'Mission queue',
    icon: 'queue',
    hue: 'coral',
    aside: ops.queue.length === 0 ? undefined : `${ops.queue.length} waiting`,
    help: { about: 'the mission queue', text: ABOUT.queue },
    rows: k => [
      Input === undefined ? null : <Input key="ops-queue-input" value="" rows={2} placeholder="What should Claude do next?" submitLabel="Add to queue" onSubmit={text => k.actions.queueAdd(text)} />,
      choice(k, {
        key: 'ops-queue-target',
        label: 'Deliver',
        value: ops.ui.queueTarget,
        options: TARGETS,
        help: { about: 'when it is delivered', text: `${target.label}: ${target.hint}.` },
        onSelect: v => k.actions.setQueueTarget(v as QueueTarget),
      }),
      ops.ui.error === null ? null : words(k, 'ops-queue-error', ops.ui.error, 'warn'),
      ops.queue.length === 0
        ? null
        : ruled(
            k,
            'ops-queue-list',
            ops.queue.map((q, i) => queued(k, ops, q, i, ops.queue.length)),
          ),
      ops.queueDone.length === 0 ? null : words(k, 'ops-queue-done', queueDoneWords(ops)),
    ],
  })
}

// ---------------------------------------------------------------------------
// Watchers

const WATCH_ICON: Record<string, Icon> = { wake: 'bolt', reschedule: 'edit', pause: 'pause', notes: 'history', delete: 'trash' }

function watcher(k: Kit, ops: OpsView, w: WatcherView): RenderElement {
  const { Input } = glassUi(k)
  const look = STATUS_LOOK[w.status] ?? STATUS_LOOK.armed!
  const isEditing = ops.ui.rescheduling === w.id
  const decided = watcherDecided(w)
  const caution = watcherCaution(w, ops)
  const hasDetails = isOpen(ops, w.id)
  return item(k, {
    key: `w-${w.id}`,
    icon: w.status === 'paused' ? 'pause' : 'clock',
    hue: draw.TONE_HUE[look.tone],
    text: w.label,
    detail: spaced(k, watcherHow(w)),
    right: spaced(k, watcherWhen(w, k.now)),
    controls: isEditing
      ? null
      : iconActions(k, `w-${w.id}-buttons`, [
          ...watcherActions(k, ops, w).map(a => {
            const what = a.key.slice(`w-${w.id}-`.length)
            return { ...a, icon: what === 'pause' && w.status === 'paused' ? ('run' as const) : (WATCH_ICON[what] ?? 'edit') }
          }),
          { key: `ops-more-${w.id}`, label: hasDetails ? 'Less' : 'Details', icon: 'eye' as const, onPress: () => k.actions.toggleOpsRow(w.id) },
        ]),
    below:
      isEditing && Input !== undefined
        ? sunk(k, `w-${w.id}-edit`, [
            <Input key={`w-${w.id}-when`} value="" placeholder="in 2h or at 14:00" submitLabel="Reschedule" onSubmit={when => k.actions.watchReschedule(w.id, when)} />,
            choice(k, { key: `w-${w.id}-strategy`, label: 'Resume', value: w.strategy, options: STRATEGIES, onSelect: v => k.actions.watchStrategy(w.id, v as WatchStrategy) }),
            actions(k, `w-${w.id}-edit-acts`, [{ key: `w-${w.id}-edit-done`, label: 'Done', icon: 'check', onPress: () => k.actions.editWatch(null) }]),
          ])
        : hasDetails
          ? sunk(k, `w-${w.id}-details`, [
              decided === null ? null : words(k, `w-${w.id}-decided`, decided),
              words(k, `w-${w.id}-from`, spaced(k, watcherFrom(w))),
              caution === null ? null : words(k, `w-${w.id}-caution`, caution, 'warn'),
            ])
          : null,
  })
}

/** The form: what the run waits for, then when it wakes (a press on a time arms it), then how. */
function watchForm(k: Kit, ops: OpsView): RenderElement | null {
  const { Box, Input, Text } = glassUi(k)
  const strategy = STRATEGIES.find(s => s.value === ops.ui.watchStrategy) ?? STRATEGIES[0]!
  if (Input === undefined) return null
  return sunk(k, 'ops-watch-form', [
    <Input key="ops-watch-label" value={ops.ui.watchLabel} rows={2} placeholder="What should the run wait for?" onInput={v => k.actions.watchLabel(v)} onSubmit={v => k.actions.watchLabel(v)} />,
    <Box flexDirection="row" flexWrap="wrap" alignItems="center" gap="xs">
      <Text dimColor>Wake</Text>
      {actions(
        k,
        'ops-watch-quick',
        [30, 60, 120, 240].map(m => ({ key: `ops-watch-in-${m}`, label: `In ${m < 60 ? `${m}m` : `${m / 60}h`}`, onPress: () => k.actions.watchAdd(`in ${m}m`) })),
      )}
    </Box>,
    <Input key="ops-watch-when" value="" placeholder="at 14:00, when port 3000" submitLabel="Set watcher" onSubmit={v => k.actions.watchAdd(v)} />,
    ops.ui.choices === null
      ? null
      : actions(
          k,
          'ops-watch-choices',
          ops.ui.choices.map((c, i) => ({ key: `ops-watch-pick-${i}`, label: c.label, onPress: () => k.actions.watchPick(c.at), kind: 'chosen' as const, hue: 'sky' as const })),
        ),
    ops.ui.error === null ? null : words(k, 'ops-watch-error', ops.ui.error, 'warn'),
    choice(k, {
      key: 'ops-watch-strategy',
      label: 'Resume',
      value: ops.ui.watchStrategy,
      options: STRATEGIES,
      help: { about: 'how it resumes', text: `${strategy.label}: ${strategy.hint}.` },
      onSelect: v => k.actions.setWatchStrategy(v as WatchStrategy),
    }),
  ])
}

function watchersCard(kit: Kit, pane: PaneShell, ops: OpsView): RenderElement {
  const isOn = pane.settings.ops.watchers
  const scout = pane.settings.ops.scout
  const armed = ops.watchers.filter(w => w.needs === null)
  return panel(kit, {
    key: 'ops-watchers',
    title: 'Watchers',
    icon: 'clock',
    hue: 'sky',
    aside: ops.watchers.length === 0 ? (isOn ? 'None armed' : 'Off') : `${ops.watchers.length} armed`,
    help: { about: 'watchers', text: ABOUT.watchers },
    rows: k => [
      armed.length + ops.externalWakes.length === 0
        ? null
        : ruled(k, 'ops-watch-list', [
            ...armed.map(w => watcher(k, ops, w)),
            ...ops.externalWakes.map((e, i) =>
              item(k, {
                key: `wake-ext-${i}`,
                icon: 'clock',
                hue: 'steel',
                text: e.isRecurring ? `Claude Code wake-up · ${e.schedule}` : 'Claude Code wake-up',
                detail: 'Claude Code’s own; it ends with the session',
                right: e.at === null ? undefined : clockAhead(e.at, k.now),
                controls: null,
              }),
            ),
          ]),
      isOn ? watchForm(k, ops) : null,
      switchRow(k, {
        key: 'ops-watchers-on',
        label: 'Let watchers park the run',
        isOn,
        hue: 'sky',
        help: { about: 'parking the run', text: isOn ? 'On: the run is parked until a time, then woken.' : 'Off: nothing parks or wakes the run.' },
        onPress: () => k.actions.update(d => void (d.ops.watchers = !d.ops.watchers)),
      }),
      isOn
        ? choice(k, {
            key: 'ops-scout',
            label: 'Suggestions',
            value: scout,
            options: SCOUT,
            help: { about: 'suggestions', text: scout === 'auto' ? 'Arms one for an explicit wait; suggests the rest.' : scout === 'suggest' ? 'Suggests one when Claude waits for a future result.' : 'Never suggests one.' },
            onSelect: v => k.actions.update(d => void (d.ops.scout = v === 'auto' ? 'auto' : v === 'off' ? 'off' : 'suggest')),
          })
        : null,
      ops.watchersDone.length === 0 ? null : words(k, 'ops-watch-done', watchersDoneWords(ops)),
    ],
  })
}

// ---------------------------------------------------------------------------
// Run budget

function budgetForm(k: Kit, ops: OpsView): RenderElement | null {
  const { Box, Input, Text } = glassUi(k)
  const b = ops.budget
  if (Input === undefined) return null
  return sunk(k, 'budget-form', [
    <Input key="budget-cost-input" label="Cost, in dollars" value={b.cost.limit === null ? '' : String(b.cost.limit)} placeholder="30" submitLabel="Set" onSubmit={v => k.actions.budgetCost(v)} />,
    <Input key="budget-time-input" label="Time since the run began" value="" placeholder="6h" submitLabel="Set" onSubmit={v => k.actions.budgetTime(v)} />,
    <Box flexDirection="row" alignItems="center" columnGap={1}>
      <Box flexGrow={1}>
        <Text dimColor>Handoffs at most</Text>
      </Box>
      {iconActions(k, 'budget-handoffs-less', [{ key: 'budget-handoffs-dec', label: 'One fewer', icon: 'minus', onPress: () => k.actions.budgetHandoffs(-1) }])}
      <Text weight="semibold" tabular>
        {b.handoffs.limit === null ? 'Off' : String(b.handoffs.limit)}
      </Text>
      {iconActions(k, 'budget-handoffs-more', [{ key: 'budget-handoffs-inc', label: 'One more', icon: 'plus', onPress: () => k.actions.budgetHandoffs(1) }])}
    </Box>,
    choice(k, { key: 'budget-at-limit', label: 'At a limit', value: b.atLimit, options: AT_LIMIT, onSelect: v => k.actions.budgetAtLimit(v === 'notify' ? 'notify' : v === 'finish' ? 'finish' : 'ask') }),
  ])
}

function budgetCard(kit: Kit, ops: OpsView): RenderElement {
  const { Box, Text } = glassUi(kit)
  const b = ops.budget
  const isEditing = ops.ui.budgetOpen || b.isSet
  const reached = reachedWords(ops)
  return panel(kit, {
    key: 'ops-budget',
    title: 'Run budget',
    icon: 'gauge',
    hue: b.state === 'reached' ? 'red' : b.state === 'near' ? 'amber' : 'purple',
    aside: b.isSet ? budgetAside(ops) : isEditing ? undefined : 'No limits',
    asideTone: b.state === 'reached' ? 'bad' : b.state === 'near' ? 'warn' : 'muted',
    help: { about: 'the run budget', text: ABOUT.budget },
    rows: k =>
      !isEditing
        ? [actions(k, 'budget-off', [{ key: 'budget-set', label: 'Set a budget', icon: 'plus', onPress: () => k.actions.budgetOpen(true) }])]
        : [
            ...limitsOf(ops).map(l => (
              <Box key={`budget-${l.key}`} flexDirection="column" gap="xs">
                <Box flexDirection="row" justifyContent="space-between" columnGap={2}>
                  <Text>{l.label}</Text>
                  <Text tabular {...toneProps(l.tone === 'normal' ? 'muted' : l.tone)}>{`${l.used} of ${l.of}`}</Text>
                </Box>
                {span(k, draw.bar(l.fraction, 0, l.tone === 'bad' ? 'red' : l.tone === 'warn' ? 'amber' : 'purple', 12), 12, `${l.label} ${l.used} of ${l.of}`)}
              </Box>
            )),
            reached === null ? null : words(k, 'budget-reached', reached, 'warn'),
            budgetForm(k, ops),
            ops.ui.error === null || !ops.ui.budgetOpen ? null : words(k, 'budget-error', ops.ui.error, 'warn'),
            actions(k, 'budget-actions', [
              { key: 'budget-approve', label: 'Continue anyway', icon: 'run', onPress: () => k.actions.budgetApprove(), kind: 'primary', isHidden: b.state !== 'reached' },
              { key: 'budget-clear', label: b.isSet ? 'Remove the budget' : 'Not now', onPress: () => k.actions.budgetClear() },
            ]),
          ],
  })
}

/** What the layer did lately, a line each. */
function logCard(kit: Kit, ops: OpsView): RenderElement | null {
  if (ops.log.length === 0) return null
  const { Box, Text } = glassUi(kit)
  return panel(kit, {
    key: 'ops-log',
    title: 'Recent operations',
    icon: 'history',
    hue: 'steel',
    rows: () => [
      <Box key="ops-log-lines" flexDirection="column" gap="xs">
        {ops.log.slice(0, 5).map((e, i) => (
          <Box key={`ops-log-${i}`} flexDirection="row" columnGap={2}>
            <Box flexShrink={0}>
              <Text size="footnote" dimColor tabular>
                {fmt.clock(e.at)}
              </Text>
            </Box>
            <Box flexShrink={1} minWidth={0}>
              <Text size="footnote" wrap="wrap">
                {e.text}
              </Text>
            </Box>
          </Box>
        ))}
      </Box>,
    ],
  })
}

export function glassOperations(kit: Kit, pane: PaneShell, ops: OpsView): RenderElement {
  const { Box } = glassUi(kit)
  // Something to decide comes before the rest, across the page; with nothing to decide the card waits among the others.
  const isDeciding = ops.decisions.some(d => d.status === 'open')
  return (
    <Box key="ops-page" flexDirection="column" gap="sm">
      {opsNotices(kit, ops).map(i => notice(kit, i))}
      {isDeciding ? reviewCard(kit, pane, ops) : null}
      {split(
        kit,
        'ops-cards',
        k => [queueCard(k, ops), isDeciding ? null : reviewCard(k, pane, ops), logCard(k, ops)],
        k => [watchersCard(k, pane, ops), budgetCard(k, ops)],
        k => [queueCard(k, ops), watchersCard(k, pane, ops), isDeciding ? null : reviewCard(k, pane, ops), budgetCard(k, ops), logCard(k, ops)],
      )}
    </Box>
  )
}
