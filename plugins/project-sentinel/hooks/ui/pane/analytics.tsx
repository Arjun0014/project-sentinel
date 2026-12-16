/**
 * Context → Analytics: what was recorded, for this context, this run, this project or everything on this machine.
 *
 *   the choice of scope and days      one row, above all it applies to
 *   incidents                         what went wrong, with its evidence, until the person has seen it
 *   figures, charts, causes           how the cache did, how contexts grew, what it all cost
 *   contexts, projects                the same figures as a list, newest first
 *   what is kept                      how long, an export, and a way to delete it
 *
 * What was never recorded is said to be missing, never drawn as zero. Costs are Claude Code's own estimate.
 */

import type { RenderElement } from 'claude-code'

import type { HistoryContextRow, HistoryScope, HistoryView, IncidentView, PaneShell, Tone } from '../../../types'
import * as fmt from '../../core/format'
import { barList, dayChart, growthChart } from '../charts'
import type { Kit } from '../kit'
import { buttons, callout, card, emptyState, listItem, metrics, note, opener, pair, row, segmented, spaced, stepper, switchControl, textRuns, twoUp } from '../primitives'
import { G, SVG_COLOR } from '../theme'

const SCOPES: readonly { value: HistoryScope; label: string }[] = [
  { value: 'context', label: 'This context' },
  { value: 'run', label: 'Run' },
  { value: 'project', label: 'Project' },
  { value: 'all', label: 'All time' },
]

const SCOPE_WORDS: Record<HistoryScope, string> = { context: 'this context', run: 'this run', project: 'this project', all: 'any project' }

const FILTERS: readonly { value: HistoryView['filter']; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Not seen' },
  { value: 'cache', label: 'Cache' },
  { value: 'handoff', label: 'Handoffs' },
]

/** How long retention offers to keep days and contexts. */
const KEEP_STEPS = [7, 14, 30, 60, 90, 180, 365, 400] as const

const LEVEL_WORD = { confirmed: 'Confirmed', suspected: 'Suspected', unobservable: 'Not observable from here' } as const

// ---------------------------------------------------------------------------
// Incidents

const incidentLook = (i: IncidentView): { glyph: string; tone: Tone } => (i.status !== 'open' ? { glyph: G.ok, tone: 'muted' } : i.severity === 'critical' ? { glyph: G.warn, tone: 'bad' } : { glyph: G.warn, tone: 'warn' })

/** Where it happened: the project's name only when several are in view. */
const whereOf = (i: IncidentView, isAll: boolean): string => [isAll ? i.where.projectLabel : '', i.where.run === null ? '' : `run ${i.where.run}, session ${i.where.session}`].filter(Boolean).join(' · ')

/** The evidence in full: what is confirmed, what is suspected, what was ruled out, what no one can see from here. */
function evidence(k: Kit, i: IncidentView): RenderElement {
  const { Box, Text } = k.ui
  const c = i.cache
  const v = i.verdict
  const list = (key: string, title: string, items: readonly string[], glyph: string, tone: Tone) =>
    items.length === 0 ? null : (
      <Box key={key} flexDirection="column">
        <Text dimColor bold>
          {title}
        </Text>
        {items.map((text, n) => (
          <Box key={`${key}-${n}`} flexDirection="row">
            <Box width={2} flexShrink={0}>
              <Text {...(tone === 'muted' ? { dimColor: true } : { color: tone === 'warn' ? 'warning' : 'success' })}>{glyph}</Text>
            </Box>
            <Box flexShrink={1}>
              <Text wrap="wrap">{text}</Text>
            </Box>
          </Box>
        ))}
      </Box>
    )
  return (
    <Box key={`incident-${i.id}-evidence`} flexDirection="column" marginLeft={2} rowGap={1}>
      {c === null ? null : (
        <Box key="facts" flexDirection="column">
          <Text wrap="wrap">{`Cached ${fmt.tokens(c.prefix)}, read ${fmt.tokens(c.read)}, wrote ${fmt.tokens(c.rebuilt)} again${c.usd === null ? '' : `: about ${fmt.cost(c.usd)} at Claude Code’s own price`}.`}</Text>
          <Text dimColor wrap="wrap">
            {[c.model, c.effort === null ? null : `${c.effort} effort`, c.ttl === null ? null : c.ttl === '1h' ? '1-hour cache' : '5-minute cache', `${fmt.duration(c.gapMs)} after the request before it`].filter(Boolean).join(' · ')}
          </Text>
        </Box>
      )}
      {i.detail === null ? null : <Text wrap="wrap">{i.detail}</Text>}
      {v === null
        ? null
        : [
            list('confirmed', 'Confirmed', v.causes.filter(x => x.level === 'confirmed').map(x => `${x.text} (${x.source})`), G.ok, 'good'),
            list('suspected', 'Suspected', v.causes.filter(x => x.level === 'suspected').map(x => `${x.text} (${x.source})`), G.warn, 'warn'),
            list('ruled-out', 'Ruled out', v.ruledOut, G.minus, 'muted'),
            list('unknown', 'Not observable from here', v.unknown, G.ring, 'muted'),
            v.advice === null ? null : <Text wrap="wrap">{v.advice}</Text>,
          ]}
      {i.timeline.length === 0 ? null : (
        <Box key="around" flexDirection="column">
          <Text dimColor bold>
            Around it
          </Text>
          {i.timeline.map((t, n) => (
            <Text key={`around-${n}`} dimColor wrap="wrap">
              {`${fmt.clockSeconds(t.at)}  ${t.text}`}
            </Text>
          ))}
        </Box>
      )}
    </Box>
  )
}

function incidentBlock(k: Kit, i: IncidentView, isOpen: boolean, isAll: boolean): RenderElement {
  const { Box, Text } = k.ui
  const look = incidentLook(i)
  return (
    <Box key={`incident-${i.id}`} flexDirection="column">
      <Box flexDirection="row" columnGap={1}>
        <Box width={2} flexShrink={0}>
          <Text {...(look.tone === 'muted' ? { dimColor: true } : { color: look.tone === 'bad' ? 'error' : 'warning' })}>{look.glyph}</Text>
        </Box>
        <Box flexGrow={1} flexShrink={1}>
          {opener(k, { key: `incident-${i.id}-open`, label: i.title, isOpen, isDim: i.status !== 'open', onPress: () => k.actions.openIncident(isOpen ? null : i.id) })}
        </Box>
        <Box flexShrink={0}>
          <Text dimColor>{fmt.when(i.at, k.now)}</Text>
        </Box>
      </Box>
      <Box marginLeft={3} flexDirection="column">
        <Text dimColor wrap={isOpen ? 'wrap' : 'truncate-end'}>
          {spaced(k, [i.verdict === null ? null : LEVEL_WORD[i.verdict.level], i.verdict?.headline ?? i.detail, whereOf(i, isAll)]).replace(/ {3}/g, ' · ')}
        </Text>
      </Box>
      {isOpen ? evidence(k, i) : null}
      {isOpen && i.status === 'open' ? (
        <Box marginLeft={2}>{buttons(k, [{ key: `incident-${i.id}-seen`, label: 'Mark as seen', onPress: () => k.actions.ackIncident(i.id), isPrimary: true }], `incident-${i.id}-acts`)}</Box>
      ) : null}
    </Box>
  )
}

function incidentsCard(kit: Kit, hist: HistoryView): RenderElement {
  const list = hist.incidents.shown
  const selected = hist.selected
  // One opened from elsewhere may be outside the scope or the filter: it leads the list.
  const shown = selected !== null && !list.some(i => i.id === selected.id) ? [selected, ...list] : list
  return card(kit, {
    key: 'incidents',
    title: 'Incidents',
    aside: hist.incidents.total === 0 ? undefined : hist.incidents.open > 0 ? `${hist.incidents.open} not seen of ${hist.incidents.total}` : `${hist.incidents.total}, all seen`,
    footer: 'Costly cache rebuilds, failed handoffs and loops stay here across contexts and restarts, whether Analytics is on or off.',
    rows: k => [
      // A choice of kinds helps only once there are several to look through.
      hist.incidents.total < 4 && hist.filter === 'all'
        ? null
        : row(k, { key: 'incident-filter', label: 'Show', control: segmented(k, { key: 'incident-filter', value: hist.filter, options: FILTERS, onSelect: v => k.actions.historyFilter(FILTERS.find(f => f.value === v)?.value ?? 'all') }) }),
      ...shown.slice(0, 12).map(i => incidentBlock(k, i, selected?.id === i.id, hist.scope === 'all')),
      shown.length === 0 ? emptyState(k, hist.incidents.total === 0 ? `None recorded for ${SCOPE_WORDS[hist.scope]}.` : 'None of this kind.', 'incidents-none') : null,
      shown.length > 12 ? note(k, `${shown.length - 12} older ones: /cr incidents lists them.`, 'incidents-more') : null,
      hist.incidents.open > 1 ? buttons(k, [{ key: 'incidents-seen', label: 'Mark all as seen', onPress: () => k.actions.ackIncident('all') }], 'incidents-acts') : null,
    ],
  })
}

// ---------------------------------------------------------------------------
// Figures

function figuresCard(kit: Kit, hist: HistoryView): RenderElement {
  const t = hist.totals!
  const checks = t.checksPassed + t.checksFailed
  return card(kit, {
    key: 'figures',
    title: 'In numbers',
    aside: hist.since === null ? undefined : `since ${fmt.when(hist.since, kit.now)}`,
    rows: k => [
      metrics(k, 'figures', [
        { key: 'cost', label: 'Cost', value: fmt.cost(t.usd), sub: 'estimated' },
        { key: 'hit', label: 'From the cache', value: hist.hitRatio === null ? G.none : `${Math.round(hist.hitRatio * 100)}%`, sub: `of ${fmt.tokens(t.read + t.written + t.uncached)} sent` },
        { key: 'rebuilds', label: 'Cache rebuilds', value: String(t.rebuilds), tone: hist.unexpected.n > 0 ? 'warn' : 'normal', sub: t.rebuilds === 0 ? 'none' : hist.unexpected.n === 0 ? 'all expected' : `${hist.unexpected.n} unexpected` },
        hist.scope === 'context' ? null : { key: 'contexts', label: 'Contexts', value: String(t.contexts), sub: fmt.plural(t.handoffs, 'handoff') },
        { key: 'requests', label: 'Requests', value: String(t.requests), sub: fmt.plural(t.turns, 'turn') },
        { key: 'milestones', label: 'Milestones', value: String(t.milestones), sub: 'completed' },
        { key: 'checks', label: 'Checks', value: checks === 0 ? G.none : `${t.checksPassed} of ${checks}`, sub: checks === 0 ? 'none run' : 'passed' },
        { key: 'agents', label: 'Agents', value: String(t.agents), tone: t.agentsFailed > 0 ? 'warn' : 'normal', sub: t.agentsFailed > 0 ? `${t.agentsFailed} failed` : 'started' },
      ]),
      t.handoffsFailed + t.compactions === 0 ? null : note(k, [t.handoffsFailed > 0 ? `${fmt.plural(t.handoffsFailed, 'handoff')} stopped` : '', t.compactions > 0 ? fmt.plural(t.compactions, 'compaction') : ''].filter(Boolean).join(' · '), 'figures-more'),
    ],
  })
}

/** A context or a run: how each context grew. A project or everything: what each day held. */
function shapeCard(kit: Kit, hist: HistoryView, threshold: number | null): RenderElement {
  if (hist.scope === 'context' || hist.scope === 'run') {
    const lines = [...hist.contexts].reverse().map(c => ({ id: c.id, points: c.growth, isCurrent: c.isCurrent }))
    const first = hist.contexts.at(-1)
    const last = hist.contexts[0]
    return card(kit, {
      key: 'shape',
      title: hist.scope === 'run' ? 'Contexts over time' : 'Context over time',
      rows: k => {
        const chart = growthChart(k, {
          key: 'growth',
          lines,
          threshold,
          left: first === undefined ? '' : fmt.when(first.startedAt, k.now),
          right: last === undefined || last.endedAt === null ? 'now' : fmt.when(last.endedAt, k.now),
          caption: [hist.scope === 'run' && lines.length > 1 ? `${lines.length} contexts, the time between them left out` : 'tokens in the context', threshold === null ? '' : `hands off at ${fmt.tokens(threshold)}`].filter(Boolean).join(' · '),
        })
        return [chart ?? emptyState(k, 'It shows here once a context has a few minutes behind it.', 'shape-empty')]
      },
    })
  }
  const pick = (f: (d: HistoryView['series'][number]) => number | null) => hist.series.map(d => ({ day: d.day, value: f(d) }))
  const sum = (f: (d: HistoryView['series'][number]) => number | null) => hist.series.reduce((n, d) => n + (f(d) ?? 0), 0)
  return card(kit, {
    key: 'shape',
    title: 'Day by day',
    aside: `last ${hist.days} days`,
    rows: k => [
      dayChart(k, { key: 'days-usd', title: 'Cost', total: fmt.cost(sum(d => d.usd)), series: pick(d => d.usd), words: fmt.cost, empty: 'No cost reported on these days.' }),
      dayChart(k, { key: 'days-rebuilt', title: 'Tokens written to the cache again', total: fmt.tokens(sum(d => d.rebuilt)), series: pick(d => d.rebuilt), color: SVG_COLOR.warn, tone: 'warning', words: fmt.tokens, empty: 'No rebuild on these days.' }),
      dayChart(k, { key: 'days-contexts', title: 'Contexts started', total: String(sum(d => d.contexts)), series: pick(d => d.contexts), words: n => String(Math.round(n)), empty: 'No context started on these days.' }),
    ],
  })
}

function causesCard(kit: Kit, hist: HistoryView): RenderElement | null {
  if (hist.causes.length === 0) return null
  return card(kit, {
    key: 'causes',
    title: 'Why the cache was rebuilt',
    footer: 'Amber: nobody chose it. A context’s first cache write is not a rebuild and is not counted here.',
    rows: k => [
      barList(k, {
        key: 'causes',
        bars: hist.causes.slice(0, 8).map(c => ({ key: c.key, label: c.label, value: c.tokens, words: `${fmt.tokens(c.tokens)}${c.n > 1 ? ` · ${c.n}×` : ''}`, ...(c.isExpected ? {} : { tone: 'warn' as const }) })),
      }),
      pair(k, { key: 'causes-inits', left: `Writing the cache of ${fmt.plural(hist.totals?.inits ?? 0, 'fresh context')}`, right: `${fmt.tokens(hist.totals?.initTokens ?? 0)}, expected` }),
    ],
  })
}

function observationsCard(kit: Kit, hist: HistoryView): RenderElement | null {
  const tools = hist.costlyTools.map(t => ({ id: `tool-${t.name}`, text: `Loading ${t.name} rebuilt the cache ${t.rebuilt} of ${fmt.plural(t.loads, 'time')}`, advice: 'A fresh context is told to load it early, while the cache is small.' }))
  const list = [...hist.observations, ...tools.slice(0, 4)]
  if (list.length === 0) return null
  return card(kit, { key: 'observations', title: 'Worth a look', rows: k => list.map(o => listItem(k, { key: `seen-${o.id}`, glyph: G.warn, tone: 'warn', text: o.text, detail: o.advice, isWrapped: true })) })
}

function mixCard(kit: Kit, hist: HistoryView): RenderElement | null {
  if (hist.models.length + hist.extensions.length === 0) return null
  return card(kit, {
    key: 'mix',
    title: 'Models and extensions',
    rows: k => [
      hist.models.length === 0 ? null : barList(k, { key: 'models', bars: hist.models.slice(0, 6).map(m => ({ key: m.key, label: m.key, value: m.tokens, words: `${fmt.tokens(m.tokens)} · ${fmt.plural(m.n, 'request')}` })) }),
      hist.extensions.length === 0 ? null : note(k, 'Calls to extensions', 'mix-extensions'),
      hist.extensions.length === 0 ? null : barList(k, { key: 'extensions', bars: hist.extensions.slice(0, 8).map(x => ({ key: x.key, label: x.name, value: x.n, words: String(x.n) })) }),
    ],
  })
}

const contextLine = (k: Kit, c: HistoryContextRow): RenderElement =>
  listItem(k, {
    key: `context-${c.id}`,
    glyph: c.isCurrent ? G.dot : G.ring,
    tone: c.isCurrent ? 'info' : 'muted',
    text: spaced(k, [c.run === null ? `Session ${c.index}` : `Run ${c.run}, session ${c.index}`, fmt.when(c.startedAt, k.now), c.isCurrent ? 'now' : c.endedAt === null ? null : fmt.duration(c.endedAt - c.startedAt)]),
    detail: spaced(k, [c.baseline === null ? null : `${fmt.tokens(c.baseline)} at first`, `${fmt.tokens(c.peak)} at most`, c.totals.rebuilds > 0 ? `${fmt.plural(c.totals.rebuilds, 'rebuild')} (${fmt.tokens(c.totals.rebuiltTokens)})` : null, c.totals.milestones > 0 ? fmt.plural(c.totals.milestones, 'milestone') : null]),
    right: fmt.cost(c.totals.usd),
    isDim: !c.isCurrent,
  })

function listsCard(kit: Kit, hist: HistoryView): RenderElement | null {
  if (hist.scope === 'all') {
    return card(kit, {
      key: 'projects',
      title: 'Projects',
      rows: k => hist.projects.slice(0, 12).map(p => listItem(k, { key: `project-${p.key}`, glyph: p.isHere ? G.dot : G.ring, tone: p.isHere ? 'info' : 'muted', text: spaced(k, [p.label, fmt.when(p.updatedAt, k.now)]), detail: spaced(k, [fmt.plural(p.contexts, 'context'), p.rebuiltTokens > 0 ? `${fmt.tokens(p.rebuiltTokens)} rebuilt` : null]), right: fmt.cost(p.usd), isDim: !p.isHere })),
    })
  }
  if (hist.scope === 'context' || hist.contexts.length === 0) return null
  return card(kit, { key: 'contexts', title: 'Contexts', aside: hist.contexts.length >= 24 ? 'the newest 24' : undefined, rows: k => hist.contexts.slice(0, 24).map(c => contextLine(k, c)) })
}

/** What Project Sentinel itself cost: measured, in the same record as the rest. */
function overheadCard(kit: Kit, hist: HistoryView): RenderElement {
  const t = hist.totals!
  return card(kit, {
    key: 'overhead',
    title: 'Project Sentinel itself',
    footer: 'Keep warm’s refreshes are requests it makes while you are away; the checks are the two small ones Settings → Modules can turn off.',
    rows: k => [
      metrics(k, 'overhead-figures', [
        { key: 'hooks', label: 'Per event', value: t.hookCalls === 0 ? G.none : `${(t.hookMs / t.hookCalls).toFixed(1)} ms`, sub: `${fmt.tokens(t.hookCalls)} events` },
        { key: 'calls', label: 'Model checks', value: String(t.auxCalls), sub: 'small model' },
        { key: 'refreshes', label: 'Keep warm', value: String(t.refreshes), sub: t.refreshes === 0 ? 'no refresh' : `${t.refreshHits} read the cache` },
        { key: 'notes', label: 'Notes to Claude', value: String(t.notes), sub: `${fmt.tokens(t.noteChars)} characters` },
        t.loadSamples === 0 ? null : { key: 'machine', label: 'Machine, mean', value: `${Math.round(t.cpuSum / t.loadSamples)}% CPU`, sub: `${Math.round(t.ramSum / t.loadSamples)}% memory` },
      ]),
    ],
  })
}

// ---------------------------------------------------------------------------
// What is kept

function keepCard(kit: Kit, hist: HistoryView): RenderElement {
  const u = kit.actions.update
  const lower = [...KEEP_STEPS].reverse().find(n => n < hist.keepDays)
  const higher = KEEP_STEPS.find(n => n > hist.keepDays)
  return card(kit, {
    key: 'kept',
    title: 'What is kept',
    footer: 'Counts, times and evidence, in Claude Code’s plugin store on this machine. Never prompts, replies, file contents or secrets.',
    rows: k => [
      row(k, { key: 'an-on', label: 'Record analytics', subtitle: hist.isOn ? 'Counted as it happens; no polling, no model calls' : 'Off: nothing is counted. Incidents are still kept', control: switchControl(k, { key: 'an-on', isOn: hist.isOn, onPress: () => u(d => void (d.analytics.enabled = !d.analytics.enabled)) }) }),
      row(k, {
        key: 'an-keep',
        label: 'Keep days and contexts for',
        subtitle: 'The totals go on counting what is dropped',
        control: stepper(k, { key: 'an-keep', display: `${hist.keepDays} days`, onDecrease: lower === undefined ? undefined : () => u(d => void (d.analytics.keepDays = lower)), onIncrease: higher === undefined ? undefined : () => u(d => void (d.analytics.keepDays = higher)) }),
      }),
      hist.exported === null ? null : note(k, hist.exported, 'an-exported'),
      hist.confirming === null
        ? buttons(
            k,
            [
              { key: 'an-export', label: hist.scope === 'all' ? 'Export everything' : 'Export this project', onPress: () => k.actions.historyExport(hist.scope === 'all' ? 'all' : 'project') },
              { key: 'an-forget', label: hist.scope === 'all' ? 'Delete everything…' : 'Delete this project’s…', onPress: () => k.actions.historyConfirm(hist.scope === 'all' ? 'all' : 'project') },
            ],
            'an-actions',
          )
        : callout(k, {
            key: 'an-forget',
            tone: 'bad',
            title: hist.confirming === 'all' ? 'Delete everything recorded, of every project?' : 'Delete everything recorded of this project?',
            text: 'Counts, contexts and incidents go for good. Your settings and runs stay.',
            actions: [
              { key: 'an-forget-no', label: 'Keep it', onPress: () => k.actions.historyConfirm(null), isPrimary: true },
              { key: 'an-forget-yes', label: 'Delete', onPress: k.actions.historyForget },
            ],
          }),
    ],
  })
}

// ---------------------------------------------------------------------------
// The page

export function analyticsPage(kit: Kit, pane: PaneShell, hist: HistoryView | undefined): RenderElement {
  const { Box } = kit.ui
  if (hist === undefined) return note(kit, 'Loading…', 'analytics-loading')
  const a = pane.settings.autopilot
  const window = hist.contexts.find(c => c.window !== null)?.window ?? null
  const threshold = !a.enabled ? null : a.thresholdMode === 'tokens' ? a.thresholdTokens : window === null ? null : (window * a.thresholdPercent) / 100
  const isWide = hist.scope === 'project' || hist.scope === 'all'
  return (
    <Box flexDirection="column">
      <Box key="analytics-filters" flexDirection="column" marginTop={1} rowGap={kit.surface === 'terminal' ? 0 : 1}>
        {row(kit, { key: 'an-scope', label: 'Look at', control: segmented(kit, { key: 'an-scope', value: hist.scope, options: SCOPES, onSelect: v => kit.actions.historyScope(SCOPES.find(s => s.value === v)?.value ?? 'run') }) })}
        {isWide
          ? row(kit, {
              key: 'an-days',
              label: 'Days',
              control: segmented(kit, { key: 'an-days', value: String(hist.days), options: [7, 30, 90].map(n => ({ value: String(n), label: String(n) })), onSelect: v => kit.actions.historyDays(v === '7' ? 7 : v === '90' ? 90 : 30) }),
            })
          : null}
      </Box>
      {hist.totals === null ? (
        <Box key="analytics-none" flexDirection="column">
          {card(kit, {
            key: 'nothing',
            title: 'Nothing recorded yet',
            rows: k => [
              textRuns(k, 'nothing-words', [{ text: hist.isOn ? `Counting begins with the next response in ${SCOPE_WORDS[hist.scope]}.` : 'Analytics is off.', tone: 'normal' }]),
              note(k, 'What happened before recording began is not available, and is never guessed.', 'nothing-note'),
            ],
          })}
          {incidentsCard(kit, hist)}
          {keepCard(kit, hist)}
        </Box>
      ) : (
        twoUp(
          kit,
          'analytics',
          k => [incidentsCard(k, hist), figuresCard(k, hist), causesCard(k, hist), overheadCard(k, hist)],
          k => [shapeCard(k, hist, threshold), observationsCard(k, hist), listsCard(k, hist), mixCard(k, hist), keepCard(k, hist)],
          // One under another: what happened, its figures and their shape, then why, then the lists.
          k => [incidentsCard(k, hist), figuresCard(k, hist), shapeCard(k, hist, threshold), observationsCard(k, hist), causesCard(k, hist), listsCard(k, hist), mixCard(k, hist), overheadCard(k, hist), keepCard(k, hist)],
        )
      )}
    </Box>
  )
}
