/**
 * Context: how full the conversation is, what its prompt cache did, when it hands off.
 *
 *   Now         its size and how it grew, what the plan's windows hold, what is worth a look in it
 *   Cache       how long it stays warm, Keep warm, what rebuilt it (ui/pane/cache.tsx)
 *   Autopilot   the handoff: what happens at the threshold, what holds one up, its settings
 *   Analytics   everything recorded, by context, run, project and in all (ui/pane/analytics.tsx)
 */

import type { RenderElement } from 'claude-code'

import type { AutopilotView, GlanceModel, HistoryView, LiveModel, OpsView, PaneShell } from '../../../types'
import * as fmt from '../../core/format'
import { barList, growthChart } from '../charts'
import type { Kit } from '../kit'
import { buttons, card, clip, emptyState, listItem, meterBar, metrics, note, pair, row, segmented, steps, stepper, switchControl, twoUp } from '../primitives'
import { ACCENT, G, toneProps } from '../theme'
import { planDetail, planWords } from '../hud'
import { cacheCards, coldResumeCard } from './cache'

const THEN_HINT: Record<string, string> = {
  clear: 'Clears the context, then carries on from the notes',
  compact: 'Compacts the context instead of clearing it',
  manual: 'Writes the notes, then waits for you',
}

const stepFor = (tokens: number): number => (tokens >= 1_000_000 ? 100_000 : tokens >= 200_000 ? 50_000 : 10_000)

/** WAIT_STEPS: how long a written handoff may wait for finite background work, in minutes (0: never waits). */
const WAIT_STEPS = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240] as const

const waitWords = (minutes: number): string => (minutes === 0 ? 'Never' : minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`)

/** The Handoff Supervisor's line: the step, how long it has stood, what holds it, and when the wait ends by itself. */
export function supervisorLine(kit: Kit, a: AutopilotView): RenderElement | null {
  const d = a.supervisor
  if (d === null || d.status === 'idle') return null
  const since = d.forMs >= 60_000 ? ` for ${fmt.minutes(Math.floor(d.forMs / 60_000))}` : ''
  const goes = d.goesOnInMs === null || a.skipWait ? '' : d.goesOnInMs > 0 ? ` · goes on in ${fmt.countdown(d.goesOnInMs)} at most, leaving it running` : ' · going on, leaving it running'
  const tone = d.status === 'stalled' || d.status === 'needs-you' ? 'warn' : d.status === 'waiting' ? 'info' : 'muted'
  const { Box } = kit.ui
  return (
    <Box key="ap-supervisor-wrap" flexDirection="column">
      {note(kit, `${d.phase}${since}${d.blocker === null ? '' : ` · ${d.blocker.text}`}${goes}`, 'ap-supervisor', tone)}
      {d.notes === null ? null : note(kit, `Notes: ${d.notes}`, 'ap-supervisor-notes', 'muted')}
      {d.next === null ? null : note(kit, `Next: ${d.next}`, 'ap-supervisor-next', 'muted')}
    </Box>
  )
}

// ---------------------------------------------------------------------------
// Now

/** The plan's windows, each as a meter with its reset; or the one line that says why there is none to show. */
export function planCard(kit: Kit, g: GlanceModel): RenderElement {
  const { Box } = kit.ui
  const five = g.plan.five
  const read = g.plan.windows.filter(w => w.percent !== null && !w.isReset)
  return card(kit, {
    key: 'plan',
    title: 'Plan usage',
    aside: planWords(five, true) ?? undefined,
    footer: 'As Claude Code reports it. Nothing is estimated.',
    rows: k => [
      ...read.map(w => {
        const percent = w.percent!
        const tone = percent >= 95 ? 'bad' : percent >= 80 ? 'warn' : 'info'
        return (
          <Box key={`plan-${w.key}`} flexDirection="column" {...(k.glass === undefined ? {} : { rowGap: 0.6 })}>
            {pair(k, { key: `plan-${w.key}-words`, left: `${w.name} ${fmt.percent(percent)}`, right: w.resetsAt === null ? undefined : `resets ${fmt.when(w.resetsAt, k.now)}${w.leftMs === null ? '' : `, in ${fmt.countdown(w.leftMs)}`}` })}
            {meterBar(k, { key: `plan-${w.key}-meter`, fraction: percent / 100, tone, width: k.columns, alt: `${w.name} plan usage ${fmt.percent(percent)}` })}
          </Box>
        )
      }),
      read.length === 0 || five.kind !== 'reading' ? note(k, planDetail(g.plan, k.now), 'plan-detail', five.kind === 'limited' ? 'bad' : 'muted') : null,
    ],
  })
}

export const setAt = (s: PaneShell['settings']['autopilot']): string => (s.thresholdMode === 'percent' ? `${s.thresholdPercent}%` : fmt.tokens(s.thresholdTokens))

/** Why the handoff comes before the point that was set, and what moves it. */
export const clampWords = (s: PaneShell['settings']['autopilot'], compactsAt: number): string =>
  `You set ${setAt(s)}, but Claude Code would compact this conversation by itself at ${fmt.tokens(compactsAt)}, so the handoff comes before that. Claude Code’s /autocompact moves its point.`

/** The state in words, the meter with its threshold, the numbers under it: the same on Now and on Autopilot. */
function sizeBlock(kit: Kit, pane: PaneShell, live: LiveModel, g: GlanceModel): RenderElement {
  const { Box, Text } = kit.ui
  const a = live.autopilot
  const s = pane.settings.autopilot
  const fraction = a.tokens !== null && a.window !== null && a.window > 0 ? a.tokens / a.window : 0
  const marker = a.threshold !== null && a.window !== null && a.window > 0 ? a.threshold / a.window : null
  const meterTone = g.ctx.tone === 'muted' ? 'good' : g.ctx.tone
  const stateTone = s.enabled ? (g.autopilot.tone === 'normal' ? 'good' : g.autopilot.tone) : 'muted'
  return (
    <Box key="state" flexDirection="column" marginTop={1}>
      <Box flexDirection="row" justifyContent="space-between" columnGap={2}>
        <Box flexShrink={1} {...clip(kit)}>
          <Text wrap="truncate-end">
            <Text {...toneProps(stateTone)}>{`${s.enabled ? G.dot : G.ring} `}</Text>
            <Text bold>{s.enabled ? a.note : 'Autopilot is off'}</Text>
          </Text>
        </Box>
        <Text bold {...toneProps(g.ctx.tone === 'warn' || g.ctx.tone === 'bad' ? g.ctx.tone : 'normal')}>
          {g.ctx.pct === null ? G.none : `${g.ctx.isProvisional ? '~' : ''}${g.ctx.pct}%`}
        </Text>
      </Box>
      {meterBar(kit, { key: 'ap-meter', fraction, marker: s.enabled ? marker : null, tone: meterTone, width: kit.columns, alt: `Context ${g.ctx.pct ?? 0}% used` })}
      {pair(kit, {
        key: 'ap-under',
        left: a.tokens === null ? 'Waiting for the first response' : `${fmt.tokens(a.tokens)}${a.window === null ? '' : ` of ${fmt.tokens(a.window)}`} tokens used`,
        right: s.enabled && a.threshold !== null ? `hands off at ${fmt.tokens(a.threshold)}` : undefined,
      })}
      {a.isClamped && a.autoCompactAt !== null ? <Text dimColor wrap="wrap">{clampWords(s, a.autoCompactAt)}</Text> : null}
      {a.lastError === null ? null : (
        <Text color="warning" wrap="wrap">
          {a.lastError}
        </Text>
      )}
    </Box>
  )
}

/** How this context grew, from its own requests; the run's earlier contexts are in Analytics. */
export function growthCard(kit: Kit, hist: HistoryView, threshold: number | null): RenderElement {
  const c = hist.now
  const points = c?.growth ?? []
  const each = points.length < 2 ? null : Math.round((points.at(-1)![1] - points[0]![1]) / Math.max(1, (c?.totals.turns ?? 0)))
  return card(kit, {
    key: 'growth',
    title: 'How it grew',
    link: { label: 'Analytics', onPress: () => kit.actions.setTab('context', 'analytics') },
    rows: k =>
      !hist.isOn
        ? [emptyState(k, 'Analytics is off, so growth is not recorded.', 'growth-off')]
        : c === null || points.length < 2
          ? [emptyState(k, 'It shows here once this context has a few minutes behind it.', 'growth-empty')]
          : [
              growthChart(k, {
                key: 'growth-now',
                lines: [{ id: c.id, points, isCurrent: true }],
                threshold,
                left: fmt.clock(c.startedAt),
                right: 'now',
                caption: threshold === null ? 'tokens in the context' : `hands off at ${fmt.tokens(threshold)}`,
              }),
              metrics(k, 'growth-figures', [
                { key: 'baseline', label: 'Began at', value: c.baseline === null ? G.none : fmt.tokens(c.baseline), sub: 'before work' },
                { key: 'peak', label: 'Largest', value: fmt.tokens(c.peak) },
                { key: 'requests', label: 'Requests', value: String(c.totals.requests), sub: fmt.plural(c.totals.turns, 'turn') },
                each === null || each <= 0 ? null : { key: 'pace', label: 'Per turn', value: `+${fmt.tokens(each * 1000)}`, sub: 'on average' },
              ]),
            ],
  })
}

/** What fills it: every request's fixed part by Claude Code's estimate, and what tool results brought by their length. */
export function fillCard(kit: Kit, hist: HistoryView): RenderElement | null {
  const { parts, results, top } = hist.fill
  if (parts === null && results.length === 0) return null
  const bars = (list: readonly { key: string; label: string; tokens: number; n?: number }[]) => list.map(x => ({ key: x.key, label: x.label, value: x.tokens, words: `${fmt.tokens(x.tokens)}${x.n === undefined || x.n < 2 ? '' : ` · ${x.n}×`}` }))
  return card(kit, {
    key: 'fill',
    title: 'What fills it',
    footer: `Estimates: the context’s own size is the one above, as the last request measured it.${parts === null || parts.deferred === 0 ? '' : ` Another ${fmt.tokens(parts.deferred)} of tool descriptions stay out until Claude loads them.`}`,
    rows: k => {
      const { Text } = k.ui
      const head = (key: string, text: string) => (
        <Text key={key} dimColor bold>
          {text}
        </Text>
      )
      return [
        parts === null ? null : head('fill-parts-head', `In every request: about ${fmt.tokens(parts.total)}`),
        parts === null ? null : barList(k, { key: 'fill-parts', bars: bars(parts.rows.slice(0, 6)), label: 22 }),
        results.length === 0 ? null : head('fill-results-head', 'Brought by tools in this context'),
        results.length === 0 ? null : barList(k, { key: 'fill-results', bars: bars(results.slice(0, 6)), label: 22 }),
        top.length === 0 ? null : head('fill-top-head', 'The largest sources'),
        ...top.slice(0, 4).map(s => listItem(k, { key: `fill-${s.key}`, glyph: G.mid, tone: 'muted', text: s.label, right: `${fmt.tokens(s.tokens)}${s.n > 1 ? ` · ${s.n}×` : ''}` })),
      ]
    },
  })
}

export function contextNowPage(kit: Kit, pane: PaneShell, live: LiveModel | undefined, g: GlanceModel | undefined, hist: HistoryView | undefined): RenderElement {
  const { Box } = kit.ui
  if (live === undefined || g === undefined || hist === undefined) return note(kit, 'Loading…', 'context-loading')
  return (
    <Box flexDirection="column">
      {sizeBlock(kit, pane, live, g)}
      {twoUp(
        kit,
        'context-now',
        k => [growthCard(k, hist, pane.settings.autopilot.enabled ? live.autopilot.threshold : null), fillCard(k, hist)],
        k => [
          hist.nowObservations.length === 0
            ? null
            : card(k, { key: 'context-notes', title: 'Worth a look', rows: r => hist.nowObservations.map(o => listItem(r, { key: `note-${o.id}`, glyph: G.warn, tone: 'warn', text: o.text, detail: o.advice, isWrapped: true })) }),
          planCard(k, g),
        ],
      )}
    </Box>
  )
}

export function contextCachePage(kit: Kit, pane: PaneShell, live: LiveModel | undefined, ops: OpsView | undefined): RenderElement {
  if (live === undefined) return note(kit, 'Loading…', 'cache-loading')
  return twoUp(
    kit,
    'context-cache',
    k => cacheCards(k, live.cache, pane.settings.cache),
    k => (ops === undefined ? [] : [coldResumeCard(k, ops.cold, live.cache, pane.settings.cache)]),
  )
}

// ---------------------------------------------------------------------------
// Autopilot

/** What Autopilot does here and where it stands, apart from how it is drawn. */
export function autopilotFacts(pane: PaneShell, a: AutopilotView) {
  const s = pane.settings.autopilot
  return {
    /** Where it hands off, as it is set or as it is held to. */
    at: a.isClamped && a.threshold !== null ? fmt.tokens(a.threshold) : setAt(s),
    thirdStep:
      s.continuation === 'compact'
        ? 'The context is compacted, and Claude carries on with your settings.'
        : s.continuation === 'manual'
          ? 'You start the fresh context when you are ready. Claude carries on from the notes.'
          : `The context is cleared${s.autoContinue ? ', and Claude carries on by itself' : ''}, with your settings.`,
    /** A handoff under way (anything past armed): its card leads with what holds it and the ways out. */
    isUnderWay: s.enabled && a.state !== 'armed' && a.state !== 'off',
    /** A written handoff that waits for work it must wait for: its ways out replace the usual actions. */
    isWaiting: s.enabled && a.state === 'waiting-background' && a.background.some(t => t.isBlocking) && !a.skipWait,
    isCancellable: s.enabled && (a.state === 'pending' || a.state === 'requested' || a.state === 'handoff' || a.state === 'waiting-background'),
  }
}

/** The ways on from where it stands: hand off, start fresh, later; or out of a wait. */
export function autopilotButtons(k: Kit, pane: PaneShell, a: AutopilotView): RenderElement | null {
  const f = autopilotFacts(pane, a)
  const act = k.actions
  return f.isWaiting
    ? buttons(
        k,
        [
          { key: 'ap-now', label: 'Hand off now', onPress: act.handoffNow, isPrimary: true },
          { key: 'ap-stop-all', label: 'Stop & hand off', onPress: () => act.stopAndHandoff() },
          { key: 'ap-wait', label: 'Keep waiting', onPress: act.keepWaiting },
          { key: 'ap-cancel', label: 'Call off', onPress: act.cancelHandoff },
        ],
        'ap-wait-actions',
      )
    : buttons(
        k,
        [
          { key: 'ap-handoff', label: 'Hand off now', onPress: act.handoff, isHidden: pane.settings.autopilot.enabled && !a.canHandoff, isPrimary: a.state === 'pending' },
          { key: 'ap-fresh', label: 'Start fresh context', onPress: act.fresh, isPrimary: true, isHidden: !a.canFresh },
          { key: 'ap-snooze', label: 'Later', onPress: act.snooze, isHidden: !a.canSnooze },
          { key: 'ap-cancel', label: 'Call off', onPress: act.cancelHandoff, isHidden: !f.isCancellable },
        ],
        'ap-actions',
      )
}

/** Said under the ways out of a wait. */
export const WAIT_NOTE = 'Hand off now leaves the work running: Claude Code keeps it across the clear and hands its result to the fresh context, which is told what still runs.'

/** A written handoff waiting for background work: each task Claude Code reports still running, what it is, and Stop. */
export const backgroundRows = (k: Kit, a: AutopilotView): RenderElement[] =>
  a.background.map(t => {
    const stop = buttons(k, [{ key: `ap-stop-${t.id}`, label: 'Stop', onPress: () => k.actions.stopTask(t.id) }], `ap-stop-wrap-${t.id}`, true)
    return row(k, {
      key: `ap-bg-${t.id}`,
      label: t.description,
      subtitle: `${t.classWords}${t.why === null ? '' : ` · ${t.why}`}`,
      ...(stop === null ? {} : { control: { element: stop, width: 8 } }),
    })
  })

/** Autopilot's settings, each a row: when it hands off, what follows, and what it waits for and writes. */
export function autopilotRows(k: Kit, pane: PaneShell, a: AutopilotView): Record<'when' | 'after' | 'last', (RenderElement | false)[]> {
  const s = pane.settings.autopilot
  const u = k.actions.update
  const threshold =
    s.thresholdMode === 'percent'
      ? stepper(k, {
          key: 'ap-threshold',
          display: `${s.thresholdPercent}%`,
          onDecrease: s.thresholdPercent - 5 >= 10 ? () => u(d => void (d.autopilot.thresholdPercent = Math.max(10, d.autopilot.thresholdPercent - 5))) : undefined,
          onIncrease: s.thresholdPercent + 5 <= 95 ? () => u(d => void (d.autopilot.thresholdPercent = Math.min(95, d.autopilot.thresholdPercent + 5))) : undefined,
        })
      : stepper(k, {
          key: 'ap-threshold',
          display: fmt.tokens(s.thresholdTokens),
          onDecrease: s.thresholdTokens > 10_000 ? () => u(d => void (d.autopilot.thresholdTokens = Math.max(10_000, d.autopilot.thresholdTokens - stepFor(d.autopilot.thresholdTokens - 1)))) : undefined,
          onIncrease: s.thresholdTokens < 10_000_000 ? () => u(d => void (d.autopilot.thresholdTokens = Math.min(10_000_000, d.autopilot.thresholdTokens + stepFor(d.autopilot.thresholdTokens)))) : undefined,
        })
  return {
    when: [
      row(k, {
        key: 'ap-enabled',
        label: 'Hand off before the context fills up',
        control: switchControl(k, { key: 'ap-enabled', isOn: s.enabled, onPress: () => u(d => void (d.autopilot.enabled = !d.autopilot.enabled)) }),
      }),
      s.enabled && row(k, { key: 'ap-threshold', label: 'Hand off at', subtitle: a.isClamped && a.threshold !== null ? `In this conversation at ${fmt.tokens(a.threshold)}, before Claude Code compacts` : s.thresholdMode === 'percent' ? 'Of the context window' : 'Tokens in the context', control: threshold }),
      s.enabled &&
        row(k, {
          key: 'ap-mode',
          label: 'Measure in',
          control: segmented(k, {
            key: 'ap-mode',
            value: s.thresholdMode,
            options: [
              { value: 'percent', label: 'Percent' },
              { value: 'tokens', label: 'Tokens' },
            ],
            onSelect: v => u(d => void (d.autopilot.thresholdMode = v === 'tokens' ? 'tokens' : 'percent')),
          }),
        }),
    ],
    after: [
      s.enabled &&
        row(k, {
          key: 'ap-cont',
          label: 'After the notes',
          subtitle: THEN_HINT[s.continuation],
          control: segmented(k, {
            key: 'ap-cont',
            value: s.continuation,
            options: [
              { value: 'clear', label: 'Start fresh' },
              { value: 'compact', label: 'Compact' },
              { value: 'manual', label: 'Wait for me' },
            ],
            onSelect: v => u(d => void (d.autopilot.continuation = v === 'compact' ? 'compact' : v === 'manual' ? 'manual' : 'clear')),
          }),
        }),
      s.enabled &&
        s.continuation === 'clear' &&
        row(k, {
          key: 'ap-auto',
          label: 'Carry on by itself',
          subtitle: 'Claude resumes the work in the fresh context',
          isGuide: true,
          control: switchControl(k, { key: 'ap-auto', isOn: s.autoContinue, onPress: () => u(d => void (d.autopilot.autoContinue = !d.autopilot.autoContinue)) }),
        }),
      s.enabled &&
        s.continuation === 'clear' &&
        row(k, {
          key: 'ap-fallback',
          label: 'If clearing fails',
          subtitle: s.fallbackToCompact ? 'Compact instead' : 'Wait for you',
          control: switchControl(k, { key: 'ap-fallback', isOn: s.fallbackToCompact, onPress: () => u(d => void (d.autopilot.fallbackToCompact = !d.autopilot.fallbackToCompact)) }),
        }),
    ],
    last: [
      s.enabled &&
        row(k, {
          key: 'ap-waitmin',
          label: 'Wait for background work',
          subtitle: s.waitMinutes === 0 ? 'Never: finite work keeps running for the fresh context' : 'Tests, builds, renders, at most this long. Servers: never',
          control: stepper(k, {
            key: 'ap-waitmin',
            display: waitWords(s.waitMinutes),
            onDecrease: s.waitMinutes > 0 ? () => u(d => void (d.autopilot.waitMinutes = [...WAIT_STEPS].reverse().find(m => m < d.autopilot.waitMinutes) ?? 0)) : undefined,
            onIncrease: s.waitMinutes < 240 ? () => u(d => void (d.autopilot.waitMinutes = WAIT_STEPS.find(m => m > d.autopilot.waitMinutes) ?? 240)) : undefined,
          }),
        }),
      s.enabled && row(k, { key: 'ap-file', label: 'Notes file', value: s.handoffFile, valueTone: 'muted' }),
    ],
  }
}

export function autopilotPage(kit: Kit, pane: PaneShell, live: LiveModel | undefined, g: GlanceModel | undefined): RenderElement {
  if (live === undefined || g === undefined) return note(kit, 'Loading…', 'autopilot-loading')
  const { Box } = kit.ui
  const a = live.autopilot
  const s = pane.settings.autopilot
  const f = autopilotFacts(pane, a)
  const howCard = (kit: Kit) =>
    card(kit, {
      key: 'ap-how',
      title: s.enabled ? (f.isWaiting ? 'Handoff · waiting for background work' : 'Handoff') : 'How it works',
      aside: s.enabled ? `at ${f.at}` : undefined,
      rows: k => [
        // The Handoff Supervisor's look while a handoff is under way: what holds it, and since when.
        supervisorLine(k, a),
        ...backgroundRows(k, a),
        // What a handoff does, in one sentence while Autopilot simply watches; the numbered steps teach it while it is off.
        f.isWaiting || f.isUnderWay
          ? null
          : s.enabled
            ? note(k, `At ${f.at} Claude finishes the step it is on and writes ${s.handoffFile}. ${f.thirdStep}`, 'ap-how-line')
            : steps(k, 'ap-steps', ['Claude finishes the step it is on. No new large tasks.', `It writes handoff notes to ${s.handoffFile}.`, f.thirdStep], ACCENT.context),
        autopilotButtons(k, pane, a),
        f.isWaiting ? note(k, WAIT_NOTE, 'ap-wait-note') : null,
      ],
    })
  const settingsCard = (kit: Kit) =>
    card(kit, {
      key: 'ap-settings',
      title: 'Autopilot',
      rows: k => {
        const rows = autopilotRows(k, pane, a)
        return [...rows.when, ...rows.after, ...rows.last]
      },
    })
  return (
    <Box flexDirection="column">
      {sizeBlock(kit, pane, live, g)}
      {twoUp(
        kit,
        'context-autopilot',
        k => [howCard(k)],
        k => [settingsCard(k)],
      )}
    </Box>
  )
}
